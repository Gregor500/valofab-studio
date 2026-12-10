import assert from 'node:assert/strict';
import { writeFile, mkdir } from 'node:fs/promises';
import { browserHarness } from '../browser-helpers.mjs';
import { createProject, emptyJointProcess } from '../../src/project/index.js';
import { starterJoint } from '../../src/profile/index.js';

const harness = await browserHarness(), page = await harness.browser.newPage({ viewport: { width: 1440, height: 1000 } });
const checks = [], errors = [];
page.on('pageerror', error => errors.push(error.message));
page.on('dialog', dialog => dialog.accept());
const saved = () => page.waitForFunction(() => document.querySelector('.save-status')?.textContent === 'Saved on this device');
const raw = key => page.evaluate(async key => {
  const db = await new Promise((resolve, reject) => { const r = indexedDB.open('valofab-studio-projects-v1'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
  try { return await new Promise((resolve, reject) => { const r = db.transaction('jobs').objectStore('jobs').get(key); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); }); }
  finally { db.close(); }
}, key);
try {
  await page.goto(harness.url); await saved();
  await page.evaluate(() => {
    const store = window.__VALOFAB__.store, replace = store.replaceDurably.bind(store);
    store.transact('Outgoing change', p => { p.name = 'Unsaved outgoing'; });
    window.beforeReplace = store.portable;
    store.replaceDurably = (value, persist, options) => replace(value, async candidate => {
      if (candidate.project.id !== window.beforeReplace.project.id) { window.incomingWaiting = true; await new Promise(resolve => { window.releaseIncoming = resolve; }); }
      await persist(candidate);
    }, options);
  });
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await page.locator('dialog').getByRole('button', { name: /Box Start/ }).click();
  await page.waitForFunction(() => window.incomingWaiting);
  assert.equal(await page.evaluate(() => window.__VALOFAB__.store.portable === window.beforeReplace), true);
  assert.equal((await raw('current')).portable.project.name, 'Unsaved outgoing');
  checks.push('New retains the active owner while outgoing data is durable and incoming save waits');
  await page.evaluate(() => window.releaseIncoming());
  await page.waitForFunction(() => window.__VALOFAB__.store.snapshot.name === 'Untitled box'); await saved();
  assert.equal((await raw('current')).portable.project.name, 'Untitled box');
  assert.equal((await raw('previous')).portable.project.name, 'Unsaved outgoing');
  checks.push('New activates only after the actual IndexedDB candidate commit and preserves outgoing previous');

  await page.getByRole('button', { name: 'Saved versions and originals', exact: true }).click();
  await page.getByLabel('Version name', { exact: true }).fill('Before size edit');
  await page.getByRole('button', { name: 'Save version', exact: true }).click();
  await page.waitForFunction(() => window.__VALOFAB__.store.versions.length === 1); await saved();
  assert.equal((await raw('current')).portable.revisions[0].name, 'Before size edit');
  const selected = await page.evaluate(() => window.__VALOFAB__.store.versions[0].id);
  const downloadEvent = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download version', exact: true }).click();
  const downloaded = await downloadEvent, stream = await downloaded.createReadStream(), chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  assert.equal(JSON.parse(Buffer.concat(chunks).toString()).project.editors.box.boxWidth, 500);
  checks.push('Saved-version UI writes durable metadata and downloads the chosen snapshot');
  await page.getByRole('button', { name: 'Delete version Before size edit', exact: true }).click();
  await page.waitForFunction(() => !window.__VALOFAB__.store.versions.length); await saved();
  assert.equal((await raw('current')).portable.revisions.length, 0);
  checks.push('Version deletion becomes visible only after its metadata is durable');
  await page.locator('dialog').getByRole('button', { name: 'Close dialog', exact: true }).click();

  await page.evaluate(({ joint, process }) => {
    const store = window.__VALOFAB__.store;
    store.updateEditor('Set process', e => { e.joint = joint; e.jointProcess = process; });
    window.processBefore = JSON.stringify(store.snapshot.editors.box.jointProcess);
    window.processRevision = store.revision;
  }, { joint: starterJoint('P00'), process: emptyJointProcess('P00') });
  await saved();
  await page.locator('[data-profile-id="P00"]').getByRole('button').first().click();
  assert.equal(await page.evaluate(() => JSON.stringify(window.__VALOFAB__.store.snapshot.editors.box.jointProcess) === window.processBefore && window.__VALOFAB__.store.revision === window.processRevision), true);
  checks.push('Reselecting the same profile preserves its measured process and produces no history revision');

  const incoming = createProject({ mode: 'box', name: 'Rejected incoming' });
  await page.evaluate(() => {
    const store = window.__VALOFAB__.store;
    store.transact('Unsaved before Open', p => { p.name = 'Owner before failed Open'; });
    window.beforeFailedOpen = store.portable;
    // Fail the real atomic candidate write, leaving outgoing persistence available.
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function(value, key) {
      if (this.name === 'jobs' && key === 'current' && value?.portable?.project?.name === 'Rejected incoming') throw new DOMException('Injected candidate quota failure', 'QuotaExceededError');
      return put.call(this, value, key);
    };
    // This witness no longer delays replacement after the first successful New test.
    const proto = Object.getPrototypeOf(store);
    store.replaceDurably = proto.replaceDurably.bind(store);
  });
  await page.locator('input[accept=".json,.lightbox.json"]').setInputFiles({ name: 'incoming.lightbox.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(incoming)) });
  await page.locator('dialog').getByRole('button', { name: 'Open job', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('dialog')?.textContent.includes('Injected candidate quota failure'));
  assert.equal(await page.evaluate(() => window.__VALOFAB__.store.portable === window.beforeFailedOpen && window.__VALOFAB__.store.undoLabel === 'Unsaved before Open'), true);
  assert.equal((await raw('current')).portable.project.name, 'Owner before failed Open');
  checks.push('An actual failed incoming IndexedDB Open leaves job, history and outgoing save intact');
  await page.locator('dialog').getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.getByRole('button', { name: 'Reload saved copy', exact: true }).click();
  await page.waitForFunction(() => window.__VALOFAB__?.store.snapshot.name === 'Owner before failed Open'); await saved();
  assert.equal(await page.evaluate(() => window.__VALOFAB__.store.snapshot.name), 'Owner before failed Open');
  checks.push('Reload saved copy recovers a usable writer after the failed operation');
  await page.addInitScript(() => {
    const get = IDBObjectStore.prototype.get;
    let intercepted = false;
    IDBObjectStore.prototype.get = function(key) {
      const request = get.call(this, key);
      if (!intercepted && this.name === 'jobs' && key === 'current') {
        intercepted = true;
        request.addEventListener('success', event => {
          event.stopImmediatePropagation();
          window.releaseStartupRead = () => request.onsuccess.call(request, event);
        }, { once: true });
      }
      return request;
    };
  });
  await page.reload();
  await page.waitForFunction(() => window.releaseStartupRead && window.__VALOFAB__);
  const initial = await page.evaluate(() => JSON.stringify(window.__VALOFAB__.store.portable));
  await page.locator('[data-profile-id="P00"]').getByRole('button').first().click();
  assert.equal(await page.evaluate(() => JSON.stringify(window.__VALOFAB__.store.portable)), initial);
  await page.evaluate(() => window.releaseStartupRead()); await saved();
  assert.equal(await page.evaluate(() => window.__VALOFAB__.store.snapshot.name), 'Owner before failed Open');
  checks.push('A delayed initial storage read rejects profile edits before hydration can replace the owner');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('combobox', { name: 'Front material', exact: true }).selectOption('Custom');
  const material = page.getByRole('textbox', { name: 'Material name', exact: true });
  await material.fill('Existing'); await material.press('Enter');
  await material.fill('bad\u0001label'); await material.press('Enter');
  assert.equal(await page.evaluate(() => {
    const p = window.__VALOFAB__.store.snapshot;
    return p.editors[p.activeMode].customGlassType;
  }), 'Existing');
  assert.equal(await material.getAttribute('aria-invalid'), 'true');
  assert.equal(await page.locator('.draft-banner').count(), 1);
  await material.press('Escape');
  assert.equal(await material.inputValue(), 'Existing');
  assert.equal(await page.locator('.draft-banner').count(), 0);
  checks.push('A rejected material label retains its visible invalid draft until explicit discard');
  assert.deepEqual(errors, []);
  await mkdir('tests/results', { recursive: true });
  const report = { passed: checks.length, checks, errors, selectedVersionId: selected };
  await writeFile('tests/results/critical-project-browser.json', JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} catch (error) {
  console.error(await page.locator('body').innerText()); throw error;
} finally { await harness.close(); }

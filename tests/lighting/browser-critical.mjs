import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { browserHarness } from '../browser-helpers.mjs';

await mkdir('tests/results', { recursive: true });
const harness = await browserHarness(), page = await harness.browser.newPage({ viewport: { width: 1600, height: 1200 } }), checks = [], errors = [];
page.on('pageerror', error => errors.push(error.message));
const state = () => page.evaluate(() => structuredClone(window.__VALOFAB__.store.snapshot));
const check = (name, value) => { assert.ok(value, name); checks.push(name); };
let dialog;
const field = async (label, value) => { const input = dialog.getByRole('textbox', { name: label, exact: true }); await input.fill(String(value)); await input.press('Enter'); };
try {
  await page.goto(harness.url);
  await page.waitForFunction(() => window.__VALOFAB__ && document.querySelector('.save-status')?.textContent === 'Saved on this device');
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await page.locator('.new-job-choices button').filter({ hasText: 'Box' }).click(); await page.locator('.new-job-choices').waitFor({state:'hidden'});
  await page.getByRole('button', { name: 'Lighting', exact: true }).click();
  dialog = page.locator('dialog');
  const pristine = (await state()).editors.box.lighting;
  await dialog.getByRole('button', { name: 'Physical LED modules', exact: true }).click();
  await dialog.getByText('LED modules on', { exact: true }).click();
  check('pristine physical LED enable selects the original adaptive default', (await state()).editors.box.lighting.metric?.version === 3);
  check('fresh jobs do not offer historical algorithms as creation tools', await dialog.getByRole('combobox', { name: 'Layout method', exact: true }).locator('option').count() === 1);

  await page.evaluate(intent => window.__VALOFAB__.store.transact('Load declared Classic regression fixture', project => {
    project.editors.box.lighting = { ...intent, enabled: true, angle: 0, factor: 1.4, qx: 1.2, qy: 1.3, densityMode: 'manual', manualSpacing: { alongMm: 90, crossMm: 100 } };
  }), pristine);
  await dialog.getByRole('button', { name: 'Reset pitches to Auto', exact: true }).click();
  const reset = (await state()).editors.box.lighting;
  check('Reset pitches restores Auto and clears all three advanced multipliers', reset.densityMode === 'auto' && reset.manualSpacing === null && reset.factor === 1 && reset.qx === 1 && reset.qy === 1);
  await dialog.getByText('Advanced placement & installation', { exact: true }).click();
  await dialog.getByText('Power-source envelope & caps', { exact: true }).click();
  for (const [label, value] of [['Source X', 10], ['Source Y', 20], ['Source width', 30], ['Source height', 40]]) await field(label, value);
  const externalEnvelope = { x: 515, y: 20, width: 40, height: 20 };
  await page.evaluate(envelope => window.__VALOFAB__.store.transact('External source update', project => { project.editors.box.lighting.source.envelope = envelope; }), externalEnvelope);
  check('source envelope drafts cannot overwrite a newer committed source', await dialog.getByRole('button', { name: 'Apply supplied source envelope', exact: true }).isDisabled());
  await dialog.getByRole('button', { name: 'Source changed elsewhere · discard draft', exact: true }).click();
  assert.deepEqual((await state()).editors.box.lighting.source.envelope, externalEnvelope);
  await page.waitForFunction(() => document.querySelector('input[aria-label="Source X"]')?.value === '515');
  check('discarding the source draft displays the current source facts', await dialog.getByRole('textbox', { name: 'Source X', exact: true }).inputValue() === '515');

  await dialog.getByRole('button', { name: 'Check / calculate current intent', exact: true }).click();
  await dialog.getByRole('button', { name: 'Apply layout', exact: true }).waitFor({ timeout: 30000 });
  check('Classic remains a proposal until explicit Apply', (await state()).editors.box.lighting.modules.length === 0);
  await dialog.getByText('Stock reference & print', { exact: true }).click();
  for (const [label, extension] of [['Download 1:1 stock SVG', 'svg'], ['Download tiled print', 'html']]) {
    const waiting = page.waitForEvent('download');
    await dialog.getByRole('button', { name: label, exact: true }).click();
    let bytes = '';
    for await (const chunk of await (await waiting).createReadStream()) bytes += chunk.toString();
    assert.match(bytes, /<polyline[^>]+marker-end="url\(#led-arrow\)"/);
    assert.match(bytes, /ENTRY PROPOSAL/);
    assert.match(bytes, /stroke="#7c3aed"/);
    assert.match(bytes, /100 mm/);
    assert.match(bytes, /NONCUT/);
    await writeFile('tests/results/critical-stock-reference.' + extension, bytes);
  }
  check('unapplied stock SVG and tiled print retain actual strands, entries and source envelope', (await state()).editors.box.lighting.modules.length === 0);
  await dialog.getByRole('button', { name: 'Apply layout', exact: true }).click();
  await page.waitForFunction(() => window.__VALOFAB__.store.snapshot.editors.box.lighting.modules.length > 0);
  const saved = (await state()).editors.box.lighting;
  check('Classic Apply persists promoted finished-member identities and entry anchors', saved.members.length > 0 && saved.entries.length > 0 && saved.entries.every(entry => !entry.memberId.startsWith('candidate:') && saved.members.some(member => member.id === entry.memberId && member.lineageRoot === entry.lineageRoot)));

  await dialog.getByText('Power & wiring', { exact: true }).click();
  await dialog.getByRole('button', { name: 'Refresh manufacturing geometry', exact: true }).click();
  await page.waitForFunction(() => !Array.from(document.querySelectorAll('dialog button')).some(button => button.textContent.trim() === 'Cancel calculation'));
  const first = saved.modules[0];
  const point = await dialog.locator('svg[aria-label="Lighting · inner face"]').evaluate((svg, p) => { const q = new DOMPoint(p.x, p.y).matrixTransform(svg.getScreenCTM()); return { x: q.x, y: q.y }; }, first);
  await page.mouse.click(point.x, point.y);
  await field('X', -40);
  check('Classic numeric editing refuses an outside full body without changing saved pose', (await state()).editors.box.lighting.modules[0].x === first.x && await dialog.getByRole('textbox', { name: 'X', exact: true }).getAttribute('aria-invalid') === 'true');
  await dialog.getByRole('textbox', { name: 'X', exact: true }).press('Escape');
  await page.evaluate(id => window.__VALOFAB__.store.transact('Lock retained strand fixture', project => { project.editors.box.lighting.strands = [{ id: 'locked-regression', moduleIds: [id], waypoints: [], locked: true }]; }), first.id);
  const protectedBefore = (await state()).editors.box.lighting;
  await dialog.getByRole('button', { name: 'Delete selected light', exact: true }).click();
  assert.deepEqual((await state()).editors.box.lighting, protectedBefore);
  checks.push('UI deletion preserves a locked strand and its module exactly');
  check('critical lighting browser workflows have no page errors', errors.length === 0);
  const report = { passed: checks.length, checks, errors };
  await writeFile('tests/results/critical-lighting-browser-results.json', JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} catch (error) {
  console.error('UI', await page.locator('body').innerText());
  console.error('Errors', errors);
  throw error;
} finally { await harness.close(); }

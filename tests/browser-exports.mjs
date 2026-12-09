import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { browserHarness } from './browser-helpers.mjs';
import { createProject } from '../src/project/index.js';
import { parseDxf } from '../src/geometry/index.js';
import { writeDxf } from '../src/export/dxf.js';
import { buildUntrustedNativeEntities } from '../src/geometry/native/dxfWriter.js';
import { hashBytes } from '../src/geometry/digest.js';

const directory = resolve('tests/results/browser');
await mkdir(directory, { recursive: true });
const harness = await browserHarness();
const results = [];
const check = (name, value) => { assert.ok(value, name); results.push({ name, passed: true }); };
const readZip = bytes => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), files = new Map();
  let at = 0;
  while (view.getUint32(at, true) === 0x04034b50) {
    const size = view.getUint32(at + 18, true), length = view.getUint16(at + 26, true), extra = view.getUint16(at + 28, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 30, at + 30 + length));
    const start = at + 30 + length + extra;
    assert.ok(!files.has(name)); files.set(name, bytes.subarray(start, start + size)); at = start + size;
  }
  return files;
};
async function prepareAndDownload(page, prefix) {
  await page.getByRole('button', { name: 'Review & export', exact: true }).click();
  await page.getByRole('button', { name: 'Prepare exact drawings', exact: true }).click();
  const direct = page.getByRole('button', { name: /Download .*_glass\.dxf$/ });
  await Promise.race([
    direct.waitFor({ timeout: 95000 }),
    page.locator('.modal .notice.error').waitFor({ state:'visible', timeout:95000 }).then(async()=>{throw Error(await page.locator('.modal .notice.error').innerText());}),
  ]);
  const [single] = await Promise.all([page.waitForEvent('download'), direct.click()]);
  const directPath = `${directory}/${prefix}-glass.dxf`; await single.saveAs(directPath);
  const [archive] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download DXFs + documents', exact: true }).click()]);
  const zipPath = `${directory}/${prefix}.zip`; await archive.saveAs(zipPath);
  const files = readZip(await readFile(zipPath));
  const glassName = [...files.keys()].find(name => name.endsWith('_glass.dxf'));
  check(prefix + ' direct and ZIP glass are byte-identical', Buffer.compare(await readFile(directPath), files.get(glassName)) === 0);
  const manifest = JSON.parse(new TextDecoder().decode(files.get('manifest.json')));
  for (const item of manifest.files) {
    assert.equal(hashBytes(files.get(item.name)), item.sha256, item.name);
    assert.equal(files.get(item.name).length, item.bytes, item.name);
  }
  check(prefix + ' manifest matches all delivered bytes', true);
  return files;
}
try {
  const context = await harness.browser.newContext({ acceptDownloads: true, viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(harness.url); await page.waitForFunction(() => window.__VALOFAB__);
  const project = createProject({ mode: 'box', name: 'Browser Box' });
  await page.evaluate(project => window.__VALOFAB__.store.replace(project), project);
  const files = await prepareAndDownload(page, 'ordinary-box');
  check('ordinary Box actual roster has no unauthored supports', ![...files.keys()].some(name=>name.endsWith('_supports.dxf')));
  await page.getByRole('button', { name: 'Close dialog', exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  check('390px workspace has no horizontal page overflow', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  check('ordinary browser has no uncaught application errors', !errors.length);

  const w = Math.SQRT1_2;
  const native = { kind: 'native-curves-v1', coordinates: 'editor-y-down-mm', closed: true, spans: [{ id: 'nurbs:0', sourceHandle: null,
    sourceType: 'SPLINE', sourceNormal: [0, 0, 1], interval: [0, 4], reversed: false, fidelity: 'source-exact', operations: [],
    curve: { kind: 'spline', degree: 2, flags: 5, fit: [], startTangent: null, endTangent: null, tolerances: [null, null, null],
      controls: [{ x: 50, y: 0 }, { x: 50, y: 50 }, { x: 0, y: 50 }, { x: -50, y: 50 }, { x: -50, y: 0 }, { x: -50, y: -50 }, { x: 0, y: -50 }, { x: 50, y: -50 }, { x: 50, y: 0 }],
      weights: [1, w, 1, w, 1, w, 1, w, 1], knots: [0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 4], domain: [0, 4] } }] };
  const dxf = writeDxf([buildUntrustedNativeEntities(native, 'Art')]);
  const parsed = parseDxf(new TextDecoder().decode(dxf));
  const curved = createProject({ mode: 'letter', name: 'Offline NURBS' });
  Object.assign(curved.editors.letter, { borders: parsed.borders, isImported: true, glassRouterBitDiameter: 0 });
  Object.assign(curved.editors.letter.profiles.P6, { glassOffset: 0, chamferLength: 0 });
  const offline = await context.newPage(), offlineErrors = [], requests = [];
  offline.on('pageerror', error => offlineErrors.push(error.message));
  offline.on('request', request => { if (/^https?:/.test(request.url())) requests.push(request.url()); });
  await offline.goto('file://' + resolve('dist/Valofab_Studio.html')); await offline.waitForFunction(() => window.__VALOFAB__);
  await offline.evaluate(project => window.__VALOFAB__.store.replace(project), curved);
  const curvedFiles = await prepareAndDownload(offline, 'offline-nurbs');
  check('offline native offset retains SPLINE entities', new TextDecoder().decode(curvedFiles.get([...curvedFiles.keys()].find(name=>name.endsWith('_backing.dxf')))).includes('\nSPLINE\n'));
  check('self-contained offline build made no network request', requests.length === 0);
  check('offline native build has no uncaught errors', offlineErrors.length === 0);
  await context.close();
  await writeFile('tests/results/browser-exports.json', JSON.stringify({ passed: results.length, results }, null, 2));
  console.log(JSON.stringify({ passed: results.length, results }, null, 2));
} finally { await harness.close(); }

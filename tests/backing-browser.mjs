import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { browserHarness } from './browser-helpers.mjs';
import { dragFrameLines, editFrameEndpointWithAttachments } from '../src/geometry/frame.js';

const h = await browserHarness(), page = await h.browser.newPage({ viewport: { width: 1440, height: 1000 } }), errors = [], checks = [];
page.on('pageerror', e => errors.push(e.message));
const initial = [
  { start: { x: 100, y: 100 }, end: { x: 400, y: 100 }, trimRole: 'through' },
  { start: { x: 200, y: 100 }, end: { x: 200, y: 220 }, trimRole: 'trimmed' },
  { start: { x: 400, y: 100 }, end: { x: 400, y: 220 }, trimRole: 'trimmed' },
  { start: { x: 250, y: 160 }, end: { x: 300, y: 220 }, trimRole: 'through' },
];
let dialog, svg;
const recorded = () => page.evaluate(() => structuredClone(window.__VALOFAB__.store.snapshot.editors.box.manualRearFrameLines));
const staged = () => svg.locator('[data-frame-member]').evaluateAll(nodes => nodes.map(n => {
  const [ax, ay, bx, by] = n.querySelector('path').getAttribute('d').slice(1).split(/[ML,]/).map(Number);
  return { start: { x: ax, y: ay }, end: { x: bx, y: by } };
}));
const eq = (a, b) => {
  assert.equal(a.length, b.length);
  for (let i = 0; i < a.length; i++) for (const end of ['start', 'end']) for (const axis of ['x', 'y']) assert.ok(Math.abs(a[i][end][axis] - b[i][end][axis]) < 1e-3, `member ${i} ${end}.${axis}: ${a[i][end][axis]} != ${b[i][end][axis]}`);
};
const screen = p => svg.evaluate((node, point) => { const q = new DOMPoint(point.x, point.y).matrixTransform(node.getScreenCTM()); return { x: q.x, y: q.y }; }, p);
const localUndo = async () => { await dialog.getByRole('button', { name: 'Undo backing edit', exact: true }).click(); eq(await staged(), initial); };
async function gesture(from, to, { alt = false, releaseAlt = false, finish = true } = {}) {
  if (alt) await page.keyboard.down('Alt');
  const a = await screen(from), b = await screen(to);
  await page.mouse.move(a.x, a.y); await page.mouse.down();
  if (releaseAlt) await page.keyboard.up('Alt');
  await page.mouse.move(b.x, b.y, { steps: 4 });
  if (finish) await page.mouse.up();
  if (alt && !releaseAlt) await page.keyboard.up('Alt');
}
try {
  await page.goto(h.url);
  await page.waitForFunction(() => window.__VALOFAB__);
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await page.locator('.new-job-choices button').filter({ hasText: 'Box' }).click(); await page.locator('.new-job-choices').waitFor({state:'hidden'});
  await page.evaluate(lines => window.__VALOFAB__.store.updateEditor('Frame regression fixture', e => { e.manualRearFrameLines = lines; }), initial);
  await page.getByRole('button', { name: 'Backing & supports', exact: true }).click();
  dialog = page.locator('dialog'); svg = dialog.locator('svg[aria-label="Backing · inner face"]');
  await svg.waitFor();
  const originalHistory = await page.evaluate(() => window.__VALOFAB__.store.history.length);
  await gesture({ x: 275, y: 100 }, { x: 275, y: 130 });
  eq(await staged(), dragFrameLines(initial, 0, undefined, { x: 275, y: 100 }, { x: 275, y: 130 }));
  assert.deepEqual(await recorded(), initial); await localUndo();
  checks.push('member gesture moves connected endpoints from pointer-down geometry and creates one local Undo');
  await gesture({ x: 400, y: 100 }, { x: 400, y: 70 });
  eq(await staged(), dragFrameLines(initial, 2, 'start', { x: 400, y: 100 }, { x: 400, y: 70 }));
  await localUndo(); checks.push('shared endpoint drag follows original constrained endpoint and attached-member semantics');
  // The endpoint at x=100 belongs only to member 0, so its Alt-down behavior is unambiguous.
  await gesture({ x: 100, y: 100 }, { x: 60, y: 100 }, { alt: true, releaseAlt: true });
  eq(await staged(), dragFrameLines(initial, 0, 'start', { x: 100, y: 100 }, { x: 60, y: 100 }, true));
  await localUndo(); checks.push('Alt detachment is captured at pointer-down even when Alt is released during the gesture');
  await gesture({ x: 275, y: 100 }, { x: 275, y: 160 }, { finish: false });
  const farther = await screen({ x: 275, y: 180 }); await page.mouse.move(farther.x, farther.y, { steps: 3 }); await page.mouse.up();
  eq(await staged(), dragFrameLines(initial, 0, undefined, { x: 275, y: 100 }, { x: 275, y: 180 }));
  await localUndo(); checks.push('crossing an unrelated endpoint does not acquire a new attachment midway');
  await gesture({ x: 275, y: 100 }, { x: 275, y: 130 }, { finish: false });
  await page.keyboard.press('Escape'); await page.mouse.up(); eq(await staged(), initial);
  assert.equal(await dialog.getByRole('button', { name: 'Undo backing edit', exact: true }).isEnabled(), false);
  checks.push('Escape discards the whole connected gesture and adds no local history');
  const start = await screen({ x: 275, y: 100 }); await page.mouse.click(start.x, start.y);
  const field = dialog.getByRole('textbox', { name: 'start X', exact: true }); await field.fill('80'); await field.press('Enter');
  eq(await staged(), editFrameEndpointWithAttachments(initial, 0, 'start', { x: 80, y: 100 }));
  await localUndo(); checks.push('numeric endpoint changes use the same connected-geometry solver');
  await gesture({ x: 275, y: 100 }, { x: 275, y: 130 });
  const expected = await staged();
  await dialog.getByRole('button', { name: 'Apply backing edits', exact: true }).click();
  await dialog.waitFor({ state: 'hidden', timeout: 30000 });
  eq(await recorded(), expected);
  assert.equal(await page.evaluate(() => window.__VALOFAB__.store.history.length), originalHistory + 1);
  await page.evaluate(() => window.__VALOFAB__.store.undo()); assert.deepEqual(await recorded(), initial);
  checks.push('Apply commits the complete connected frame as one global transaction and one Undo restores it');
  assert.deepEqual(errors, []); checks.push('frame editing has no browser errors');
  await mkdir('test-results', { recursive: true });
  const result = { passed: checks.length, checks, errors }; await writeFile('test-results/backing-browser-results.json', JSON.stringify(result, null, 2)); console.log(JSON.stringify(result, null, 2));
} catch (error) { console.error(await page.locator('body').innerText()); throw error; }
finally { await h.close(); }

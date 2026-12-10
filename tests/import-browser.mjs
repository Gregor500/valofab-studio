import { browserHarness } from "./browser-helpers.mjs";
import assert from "node:assert/strict";
import { writeFile, mkdir } from "node:fs/promises";
await mkdir("test-results", { recursive: true });
const h = await browserHarness(),
  results = [];
let page;
const drawing = (width = 80) =>
  `0\nSECTION\n2\nHEADER\n9\n$INSUNITS\n70\n4\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n0\nLWPOLYLINE\n5\nA1\n90\n4\n70\n1\n10\n0\n20\n0\n10\n${width}\n20\n0\n10\n${width}\n20\n40\n10\n0\n20\n40\n0\nENDSEC\n0\nEOF\n`;
async function test(name, fn) {
  try {
    await fn();
    results.push({ name, pass: true });
    console.log("PASS", name);
  } catch (e) {
    results.push({ name, pass: false, error: e.message });
    throw e;
  }
}
try {
  page = await h.browser.newPage({ viewport: { width: 1280, height: 1000 } });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(h.url);
  await page.waitForFunction(() => window.__VALOFAB__ && document.querySelector('.save-status')?.textContent === 'Saved on this device');
  const source = () => page.evaluate(() => window.__VALOFAB__.store.getSnapshot().editors.letter.borders);
  const upload = (name, width) =>
    page.locator('input[type="file"][accept=".dxf"]').setInputFiles({ name, mimeType: "application/dxf", buffer: Buffer.from(drawing(width)) });
  const before = await source();
  await test("DXF inspection and decode use workers and one accepted import is undoable", async () => {
    await upload("worker-source.dxf", 80);
    await page.getByRole("button", { name: "Import supported geometry", exact: true }).waitFor();
    await page.waitForFunction(() => !Array.from(document.querySelectorAll("button")).find((b) => b.textContent === "Import supported geometry")?.disabled);
    await page.getByRole("button", { name: "Import supported geometry", exact: true }).click();
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    const imported = await source();
    assert.equal(imported.length, 1);
    assert.equal(imported[0].native.kind, "native-curves-v1");
    await page.getByRole("button", { name: /^Undo Import drawing/ }).click();
    assert.deepEqual(await source(), before);
  });
  await test('Unitless DXF reaches units review and applies the explicitly chosen scale', async () => {
    const text = drawing(8).replace('$INSUNITS\n70\n4', '$INSUNITS\n70\n0');
    await page.locator('input[type="file"][accept=".dxf"]').setInputFiles({name:'unitless.dxf',mimeType:'application/dxf',buffer:Buffer.from(text)});
    await page.getByRole('combobox', {name:'Drawing units',exact:true}).selectOption('in');
    await page.getByRole('button', {name:'Import supported geometry',exact:true}).click();
    await page.getByRole('dialog').waitFor({state:'hidden'});
    const width = await page.evaluate(() => window.__VALOFAB__.getModel().bounds.width);
    assert.ok(Math.abs(width - 203.2) < 1e-8);
    await page.getByRole('button', {name:/^Undo Import drawing/}).click();
    assert.deepEqual(await source(), before);
  });
  await page.evaluate(() => {
    const Native = window.Worker;
    window.Worker = class extends Native {
      set onmessage(handler) {
        super.onmessage = (event) => setTimeout(() => handler(event), 400);
      }
    };
  });
  await test("Cancelling inspection ignores its deliberately delayed reply", async () => {
    await upload("cancelled.dxf", 100);
    await page.getByRole("dialog").getByRole("button", { name: "Cancel", exact: true }).click();
    await page.waitForTimeout(600);
    assert.deepEqual(await source(), before);
    assert.equal(await page.getByRole("dialog").count(), 0);
  });
  await test("A newer file owns the pending import and supersedes the older worker", async () => {
    await upload("superseded.dxf", 100);
    await upload("replacement.dxf", 120);
    await page.getByRole("dialog").getByRole("heading", { name: "replacement.dxf", exact: true }).waitFor();
    await page.waitForFunction(() => !Array.from(document.querySelectorAll("button")).find((b) => b.textContent === "Import supported geometry")?.disabled);
    await page.getByRole("button", { name: "Import supported geometry", exact: true }).click();
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    const model = await page.evaluate(() => window.__VALOFAB__.getModel());
    assert.equal(model.bounds.width, 120);
    await page.getByRole("button", { name: /^Undo Import drawing/ }).click();
    assert.deepEqual(await source(), before);
  });
  await test("A concurrent project revision cancels parse before atomic source replacement", async () => {
    await upload("stale.dxf", 180);
    await page.waitForFunction(() => !Array.from(document.querySelectorAll("button")).find((b) => b.textContent === "Import supported geometry")?.disabled);
    await page.getByRole("button", { name: "Import supported geometry", exact: true }).click();
    await page.evaluate(() =>
      window.__VALOFAB__.store.transact("Concurrent edit", (p) => {
        p.editors.box.boxWidth = 650;
      }),
    );
    await page.waitForTimeout(700);
    assert.deepEqual(await source(), before);
    assert.equal(await page.evaluate(() => window.__VALOFAB__.store.snapshot.editors.box.boxWidth), 650);
    assert.equal(await page.getByRole("dialog").count(), 0);
  });
  await test("Import workflows have no uncaught browser errors", async () => assert.deepEqual(errors, []));
} catch (e) {
  console.error(e);
  if (page && !page.isClosed()) await page.screenshot({ path: "test-results/import-browser-failure.png", fullPage: true }).catch(() => {});
  process.exitCode = 1;
} finally {
  await writeFile("test-results/import-browser-results.json", JSON.stringify(results, null, 2));
  await h.close();
}

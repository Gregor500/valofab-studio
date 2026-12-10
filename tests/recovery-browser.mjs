import { browserHarness } from "./browser-helpers.mjs";
import { createProject, serializePortable, ProjectStore, createSourceProvenance } from "../src/project/index.js";
import { starterJoint } from "../src/profile/index.js";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
await mkdir("test-results", { recursive: true });
const h = await browserHarness(),
  results = [],
  errors = [];
let page;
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
async function newPage() {
  const p = await h.browser.newPage({ viewport: { width: 1280, height: 1000 } });
  p.setDefaultTimeout(5000);
  p.on("pageerror", (e) => errors.push(e.message));
  return p;
}
async function openPortable(p, portable) {
  await p
    .locator('input[type="file"][accept*=".json"]')
    .setInputFiles({ name: "retained.lightbox.json", mimeType: "application/json", buffer: Buffer.from(serializePortable(portable)) });
  await p.getByRole("button", { name: "Open job", exact: true }).click();
}
async function download(p, button) {
  const [d] = await Promise.all([p.waitForEvent("download"), button.click()]);
  return readFile(await d.path());
}
const activeJoint = (d) => d.project.editors[d.project.activeMode].joint;
const original = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode("original DXF\r\n0\r\nEOF\r\n")]);
const base = createProject();
const fixtureStore = new ProjectStore(base);
fixtureStore.importSource(createSourceProvenance({ borders: base.editors.letter.borders, units: { basis: 'declared', unit: 'mm', headerCode: 4, scaleToMm: 1 }, diagnostics: [], omissions: {} }, original, { displayName: 'exact-original.dxf' }));
await fixtureStore.checkpoint("Retained version", async () => {});
const valid = serializePortable(fixtureStore.portable);
const malformed = " {invalid JSON retained exactly\r\nwith whitespace  ";
try {
  page = await newPage();
  await page.goto(h.url);
  await page.waitForFunction(() => window.__VALOFAB__ && document.querySelector('.save-status')?.textContent === 'Saved on this device');
  await test("Future joint is retained read only and remains downloadable", async () => {
    const p = createProject({ mode: "box" });
    p.editors.box.joint = { recipe: "P6_SLOT_STRIP", revision: 42, T_f: 999, futureData: { identity: "opaque", values: [7, 8] } };
    await openPortable(page, p);
    await page.getByRole("heading", { name: "Construction retained read only" }).waitFor();
    assert.equal(await page.locator(".section-editor").count(), 0);
    assert.equal(await page.getByRole("button", { name: "Box dimensions", exact: true }).isDisabled(), true);
    assert.equal(await page.getByRole("button", { name: "Settings", exact: true }).isDisabled(), true);
    assert.equal(await page.locator(".output-card:not(:disabled)").count(), 0);
    assert.deepEqual(
      activeJoint(JSON.parse(await download(page, page.getByRole("button", { name: "Download preserved job", exact: true })))),
      p.editors.box.joint,
    );
    await page.getByRole("button", { name: "Review & export", exact: true }).click();
    assert.equal(await page.getByRole("dialog").getByRole("heading", { name: "Construction retained read only" }).count(), 1);
    await page.getByRole("dialog").getByRole("button", { name: "Close dialog", exact: true }).click();
  });
  await test("Explicit replacement of a future joint uses current defaults and Undo preserves future payload", async () => {
    await page.locator('[data-profile-id="P6_SLOT_STRIP"] .profile-card-select').click();
    assert.deepEqual(
      activeJoint(JSON.parse(await download(page, page.getByRole("button", { name: "Download job", exact: true })))),
      starterJoint("P6_SLOT_STRIP"),
    );
    await page.getByRole("button", { name: /^Undo / }).click();
    assert.equal(activeJoint(JSON.parse(await download(page, page.getByRole("button", { name: "Download job", exact: true })))).revision, 42);
  });
  const freshPage = await newPage();
  page = freshPage;
  await page.goto(h.url + "/recovery.html");
  await test("Standalone recovery mounts without an editor and creates no default database", async () => {
    await page.getByLabel("Saved workspace").selectOption("classic");
    await page.getByText("No retained jobs were found in this workspace.").waitFor();
    assert.deepEqual(await page.evaluate(async () => (await indexedDB.databases()).map(x => x.name)), ["valofab-studio-projects-v1"]);
    assert.equal(await page.evaluate(() => typeof window.__VALOFAB__), "undefined");
  });
  await page.evaluate(
    async ({ valid, malformed }) => {
      for (const [name, values] of [
        ["lightbox-local-projects-v2", [malformed, valid, valid]],
        ["lightbox-local-projects", [valid, valid, valid]],
      ]) {
        const db = await new Promise((resolve, reject) => {
          const r = indexedDB.open(name, 1);
          r.onupgradeneeded = () => r.result.createObjectStore("jobs");
          r.onsuccess = () => resolve(r.result);
          r.onerror = () => reject(r.error);
        });
        await new Promise((resolve, reject) => {
          const tx = db.transaction("jobs", "readwrite");
          ["current", "previous", "legacyBackup"].forEach((key, i) => tx.objectStore("jobs").put({ revision: i + 1, text: values[i] }, key));
          tx.oncomplete = resolve;
          tx.onerror = () => reject(tx.error);
        });
        db.close();
      }
    },
    { valid, malformed },
  );
  await page.getByLabel("Saved workspace").selectOption("classic");
  await page.getByText("6 retained records.").waitFor();
  await test("Classic recovery reads the bounded six snapshots and returns exact malformed text", async () => {
    assert.equal(await page.locator("#records > section").count(), 6);
    const bytes = await download(page, page.locator("#records > section").first().getByRole("button", { name: "Download retained job" }));
    assert.equal(bytes.toString("utf8"), malformed);
    await page.locator("#records > section").first().getByRole("button", { name: "Inspect versions & originals" }).click();
    await page.waitForFunction(() => document.querySelector("#status").dataset.error === "true");
    assert.equal(await page.locator("#records > section").count(), 6);
  });
  await test("Recovery materializes only retained original bytes and saved-version snapshots", async () => {
    const card = page.locator("#records > section").nth(1);
    await card.getByRole("button", { name: "Inspect versions & originals" }).click();
    await card.getByRole("button", { name: "Download original", exact: true }).waitFor();
    assert.deepEqual(new Uint8Array(await download(page, card.getByRole("button", { name: "Download original", exact: true }))), original);
    const version = JSON.parse(await download(page, card.getByRole("button", { name: "Download version", exact: true })));
    assert.deepEqual(version.project, fixtureStore.versions[0].snapshot.project);
    assert.deepEqual(version.sourceContext, fixtureStore.versions[0].snapshot.sourceContext);
    assert.equal(version.revisions.length, 0);
  });
  await test("Raw download preempts pending metadata and does not change retained records", async () => {
    await page.evaluate(()=>{
      window.__testRecoverySource=window.__VALOFAB_RECOVERY_WORKER_SOURCE__;
      window.__VALOFAB_RECOVERY_WORKER_SOURCE__+='\nconst originalRecoveryHandler=self.onmessage;self.onmessage=event=>setTimeout(()=>originalRecoveryHandler(event),250);';
    });
    const card = page.locator("#records > section").nth(2);
    await card.getByRole("button", { name: "Inspect versions & originals" }).click();
    assert.equal(await page.getByRole("button", { name: "Cancel inspection" }).isDisabled(), false);
    const raw = await download(page, card.getByRole("button", { name: "Download retained job" }));
    assert.equal(raw.toString("utf8"), valid);
    assert.equal(await page.getByRole("button", { name: "Cancel inspection" }).isDisabled(), true);
    await page.waitForTimeout(300);
    assert.equal(await card.locator(".artifact").count(), 0);
    await page.evaluate(()=>{window.__VALOFAB_RECOVERY_WORKER_SOURCE__=window.__testRecoverySource;delete window.__testRecoverySource;});
    const kept = await page.evaluate(async () => {
      const db = await new Promise((resolve, reject) => {
        const r = indexedDB.open("lightbox-local-projects-v2");
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      });
      const result = await new Promise((resolve) => {
        const r = db.transaction("jobs", "readonly").objectStore("jobs").get("current");
        r.onsuccess = () => resolve(r.result.text);
      });
      db.close();
      return result;
    });
    assert.equal(kept, malformed);
  });
  await test("No uncaught errors occur in retained-joint and recovery workflows", async () => assert.deepEqual(errors, []));
} catch (e) {
  console.error(e);
  if (page && !page.isClosed()) await page.screenshot({ path: "test-results/recovery-browser-failure.png", fullPage: true }).catch(() => {});
  process.exitCode = 1;
} finally {
  await writeFile("test-results/recovery-browser-results.json", JSON.stringify({ results, errors }, null, 2));
  await h.close();
}

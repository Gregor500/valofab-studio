import { browserHarness } from "./browser-helpers.mjs";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { editPart, editDimension, partControls, resolveProfile, outputOrigins, snapMm } from "../src/profile/index.js";
await mkdir("test-results", { recursive: true });
const h = await browserHarness();
const results = [],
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
const eq = (a, b) => assert.deepEqual(a, b);
const near = (a, b, eps = 1e-7) => assert.ok(Math.abs(a - b) < eps, `${a} differs from ${b}`);
try {
  page = await h.browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.setDefaultTimeout(5000);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(h.url);
  await page.waitForFunction(() => window.__VALOFAB__ && document.querySelector(".save-status")?.textContent === "Saved on this device");
  const section = page.locator(".section-editor");
  const svg = page.locator(".section-svg");
  let lastDownloadAt = 0;
  async function joint() {
    // Chromium's LocalFrame::ShouldThrottleDownload drops a burst above ten files per second.
    // Pace these state snapshots while retaining every real download and content assertion.
    await page.waitForTimeout(Math.max(0, 125 - (performance.now() - lastDownloadAt)));
    lastDownloadAt = performance.now();
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download job", exact: true }).click()]);
    const data = JSON.parse(await readFile(await download.path(), "utf8"));
    return data.project.editors[data.project.activeMode].joint;
  }
  async function choose(id) {
    await page.locator(`[data-profile-id="${id}"] .profile-card-select`).click();
    await section.waitFor();
  }
  async function undo() {
    await page.getByRole("button", { name: /^Undo / }).click();
  }
  async function select(id) {
    await section.getByLabel("Selected section part", { exact: true }).selectOption(id);
  }
  async function anchor(axis, label) {
    await section
      .getByRole("group", { name: axis === "u" ? "Radial held reference" : "Axial held reference", exact: true })
      .getByRole("button", { name: label, exact: true })
      .click();
  }
  async function camera() {
    return svg
      .locator(":scope > g[transform]")
      .first()
      .evaluate((n) => {
        const m = n.transform.baseVal.consolidate().matrix;
        return { x: m.e, y: m.f, scale: m.a };
      });
  }
  async function centre(locator) {
    await locator.scrollIntoViewIfNeeded();
    const box = await locator.boundingBox();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }
  async function moveHandle(label, dx, dy, { alt = false, release = true } = {}) {
    const c = await centre(section.getByRole("button", { name: label, exact: true }).locator('circle[r="22"]'));
    if (alt) await page.keyboard.down("Alt");
    await page.mouse.move(c.x, c.y);
    await page.mouse.down();
    await page.mouse.move(c.x + dx, c.y + dy, { steps: 5 });
    await page.waitForTimeout(40);
    if (release) await page.mouse.up();
    if (alt) await page.keyboard.up("Alt");
    return c;
  }
  await test("All 11 profiles appear in construction order", async () =>
    eq(await page.locator("[data-profile-id]").evaluateAll((ns) => ns.map((n) => n.dataset.profileId)), [
      "P00",
      "P6_STEP",
      "P6_SLOT_STRIP",
      "P6_SLOT_METAL",
      "P8",
      "P9_INNER",
      "P9_OUTER",
      "P01",
      "P3",
      "P4",
      "P5",
    ]));
  await test("Every picker option resolves and renders its physical section", async () => {
    for (const id of ["P00", "P6_STEP", "P6_SLOT_STRIP", "P6_SLOT_METAL", "P8", "P9_INNER", "P9_OUTER", "P01", "P3", "P4", "P5"]) {
      await choose(id);
      const j = await joint();
      eq(j.recipe, id);
      eq(resolveProfile(j).status, "section-valid");
      assert.ok((await svg.locator(".section-part").count()) > 0);
    }
  });
  await choose("P01");
  let baseline = await joint();
  await test("Inline dimensions commit exact decimal values and undo in one step", async () => {
    await select("front");
    await section.getByRole("button", { name: /^Edit Front thickness:/ }).click();
    await section.getByLabel("Section T_f", { exact: true }).fill("12.345678901");
    await section.getByLabel("Section T_f", { exact: true }).press("Enter");
    eq(await joint(), editDimension(baseline, "T_f", 12.345678901).intent);
    await section.getByRole("button", { name: /^Edit Front thickness:/ }).click();
    eq(await section.getByLabel("Section T_f", { exact: true }).inputValue(), "12.345678901");
    await page.keyboard.press("Escape");
    await undo();
    eq(await joint(), baseline);
  });
  await test("Incomplete and invalid inline dimensions stay drafts until Escape", async () => {
    await section.getByRole("button", { name: /^Edit Front thickness:/ }).click();
    const field = section.getByLabel("Section T_f", { exact: true });
    await field.fill("1e");
    await field.press("Enter");
    assert.ok(await section.getByRole("alert").count());
    await field.fill("-3");
    await field.press("Enter");
    assert.ok(await section.getByRole("alert").count());
    await field.press("Escape");
    eq(await joint(), baseline);
  });
  await test("Held left, centre and right references produce exact width inverse edits", async () => {
    await select("body");
    for (const [label, a] of [
      ["Left", 0],
      ["Centre", 0.5],
      ["Right", 1],
    ]) {
      await anchor("u", label);
      const value = baseline.t_m + 0.5;
      const field = section.getByLabel("Width", { exact: true });
      await field.fill(String(value));
      await field.press("Enter");
      eq(await joint(), editPart(baseline, { part: "body", axis: "u", kind: "size", anchor: a, value }).intent);
      await undo();
      eq(await joint(), baseline);
    }
  });
  await test("Held top, centre and bottom references produce exact length inverse edits", async () => {
    for (const [label, a] of [
      ["Top", 0],
      ["Centre", 0.5],
      ["Bottom", 1],
    ]) {
      await anchor("z", label);
      const value = partControls(baseline, "body", { u: 0, z: a }).find((c) => c.axis === "z" && c.kind === "size").value - 2;
      const field = section.getByLabel("Length", { exact: true });
      await field.fill(String(value));
      await field.press("Enter");
      eq(await joint(), editPart(baseline, { part: "body", axis: "z", kind: "size", anchor: a, value }).intent);
      await undo();
      eq(await joint(), baseline);
    }
  });
  await anchor("u", "Left");
  await anchor("z", "Top");
  await section.getByRole("button", { name: "Fit full section", exact: true }).click();
  await test("Sub-4-pixel pointer movement creates no edit", async () => {
    await moveHandle("Move Metal return horizontally", 2, 0);
    eq(await joint(), baseline);
  });
  await test("Valid drag commits one snapped edit and one undo restores original", async () => {
    const cam = await camera();
    await moveHandle("Move Metal return horizontally", cam.scale * 6.37, 0);
    const c = partControls(baseline, "body", { u: 0, z: 0 }).find((c) => c.axis === "u" && c.kind === "position");
    eq(await joint(), editPart(baseline, { part: "body", axis: "u", kind: "position", anchor: 0, value: Math.round((c.value + 6.37) * 10) / 10 }).intent);
    await undo();
    eq(await joint(), baseline);
  });
  await test("Part-body drag chooses the dominant free axis", async () => {
    await select("body");
    await svg.scrollIntoViewIfNeeded();
    const box = await svg.locator(".section-part.selected polygon").first().boundingBox(),
      cam = await camera(),
      x = box.x + box.width / 2,
      y = box.y + box.height * 0.22;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + cam.scale, y + cam.scale * 6, { steps: 5 });
    await page.mouse.up();
    const baseControl = partControls(baseline, "body", { u: 0, z: 0 }).find((c) => c.axis === "z" && c.kind === "position");
    eq(await joint(), editPart(baseline, { part: "body", axis: "z", kind: "position", anchor: 0, value: snapMm(baseControl.value + 6, 0.1) }).intent);
    await undo();
    eq(await joint(), baseline);
  });
  await test("Invalid release discards a previously valid ghost", async () => {
    const cam = await camera();
    const c = await moveHandle("Move Metal return horizontally", cam.scale * 5, 0, { release: false });
    await page.mouse.move(c.x - cam.scale * 20, c.y, { steps: 4 });
    await page.waitForTimeout(40);
    await page.mouse.up();
    eq(await joint(), baseline);
    assert.match(await section.innerText(), /drag was not applied/);
  });
  await test("Escape cancels an active captured gesture", async () => {
    const cam = await camera();
    await moveHandle("Move Metal return horizontally", cam.scale * 4, 0, { release: false });
    await page.keyboard.press("Escape");
    await page.mouse.up();
    eq(await joint(), baseline);
  });
  await test("Lost pointer capture cancels an active gesture", async () => {
    const cam = await camera();
    await moveHandle("Move Metal return horizontally", cam.scale * 4, 0, { release: false });
    await svg.evaluate((n) => {
      if (n.hasPointerCapture(1)) n.releasePointerCapture(1);
    });
    await page.waitForTimeout(30);
    await page.mouse.up();
    eq(await joint(), baseline);
  });
  await test("A pointer-cancel event cancels an active gesture", async () => {
    const cam = await camera();
    await moveHandle("Move Metal return horizontally", cam.scale * 4, 0, { release: false });
    await svg.dispatchEvent("pointercancel", { pointerId: 1, isPrimary: true });
    await page.mouse.up();
    eq(await joint(), baseline);
  });
  await test("Alt bypasses 5 mm snapping", async () => {
    await section.getByRole("group", { name: "Section snap", exact: true }).getByRole("button", { name: "5", exact: true }).click();
    const cam = await camera();
    await moveHandle("Move Metal return horizontally", cam.scale * 6.37, 0, { alt: true });
    const next = await joint();
    near(next.r, baseline.r + 6.37, 0.2);
    assert.notEqual(next.r % 5, 0);
    await undo();
    eq(await joint(), baseline);
  });
  await test("Keyboard movement uses selected snap and one undo", async () => {
    await section.getByRole("group", { name: "Section snap", exact: true }).getByRole("button", { name: "0.5", exact: true }).click();
    await svg.focus();
    await page.keyboard.press("ArrowRight");
    eq(await joint(), editPart(baseline, { part: "body", axis: "u", kind: "position", anchor: 0, value: snapMm(baseline.r + 0.5, 0.5) }).intent);
    await undo();
    eq(await joint(), baseline);
  });
  await test("Wheel zoom fixes the physical point under pointer", async () => {
    await svg.scrollIntoViewIfNeeded();
    const box = await svg.boundingBox(),
      before = await camera(),
      px = box.width * 0.72,
      py = box.height * 0.4;
    await svg.evaluate((n) =>
      n.addEventListener(
        "wheel",
        (e) => {
          const r = n.getBoundingClientRect();
          n.dataset.wheelPoint = JSON.stringify({ x: e.clientX - r.left, y: e.clientY - r.top });
        },
        { once: true, passive: true },
      ),
    );
    await page.mouse.move(box.x + px, box.y + py);
    await page.mouse.wheel(0, -120);
    await page.waitForTimeout(50);
    const after = await camera(),
      point = JSON.parse(await svg.getAttribute("data-wheel-point"));
    assert.ok(after.scale > before.scale);
    near((point.x - before.x) / before.scale, (point.x - after.x) / after.scale, 1e-5);
    near((point.y - before.y) / before.scale, (point.y - after.y) / after.scale, 1e-5);
    eq(await joint(), baseline);
  });
  await test("Background pan changes camera without an authored edit", async () => {
    const box = await svg.boundingBox(),
      before = await camera();
    await page.mouse.move(box.x + 40, box.y + 40);
    await page.mouse.down();
    await page.mouse.move(box.x + 65, box.y + 60, { steps: 3 });
    await page.mouse.up();
    const after = await camera();
    near(after.x - before.x, 25);
    near(after.y - before.y, 20);
    eq(await joint(), baseline);
  });
  await test("Back movement preserves entered fit and moves its receiving seat", async () => {
    await select("back");
    const value = outputOrigins(baseline).find((o) => o.code === "B").offset + 2;
    const field = section.getByLabel("Inward position", { exact: true });
    await field.fill(String(value));
    await field.press("Enter");
    const next = await joint();
    eq(next, editPart(baseline, { part: "back", axis: "u", kind: "position", anchor: 0, value }).intent);
    eq(next.c_b, baseline.c_b);
    await undo();
    eq(await joint(), baseline);
  });
  await test("Dimension b edits back fit without moving the receiving seat", async () => {
    const value = outputOrigins(baseline).find((o) => o.code === "B").offset + 1;
    const field = section.getByLabel("b · Backing inset", { exact: true });
    await field.fill(String(value));
    await field.press("Enter");
    const next = await joint();
    eq(next, editDimension(baseline, "b", value).intent);
    eq(next.r, baseline.r);
    await undo();
    eq(await joint(), baseline);
  });
  await test("Glass slot origins retain C as centre reference with C1/C2 physical walls", async () => {
    await choose("P6_SLOT_STRIP");
    const origins = outputOrigins(await joint());
    eq(
      origins.filter((o) => /^C/.test(o.code)).map((o) => [o.code, o.kind]),
      [
        ["C", "centre"],
        ["C1", "boundary"],
        ["C2", "boundary"],
      ],
    );
    await section.locator(".origin-row").filter({ hasText: "Slot centre" }).click();
    assert.match(await section.innerText(), /not a cutter-centre path/);
  });
  await test("Default held references use back bottom, ring bottom and skirt right", async () => {
    await select("back");
    eq(
      await section.getByRole("group", { name: "Axial held reference" }).getByRole("button", { name: "Bottom", exact: true }).getAttribute("aria-pressed"),
      "true",
    );
    await choose("P4");
    await select("ring");
    eq(
      await section.getByRole("group", { name: "Axial held reference" }).getByRole("button", { name: "Bottom", exact: true }).getAttribute("aria-pressed"),
      "true",
    );
    await select("skirt");
    eq(
      await section.getByRole("group", { name: "Radial held reference" }).getByRole("button", { name: "Right", exact: true }).getAttribute("aria-pressed"),
      "true",
    );
  });
  await choose("P6_SLOT_STRIP");
  await select("front");
  await section.getByRole("button", { name: "Joint detail", exact: true }).click();
  await page.screenshot({ path: "test-results/profile-section-validated-desktop.png", fullPage: true });
  await test("Mobile section stacks inspector and keeps dimension input usable", async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: "Close profile picker", exact: true }).click();
    await page.waitForTimeout(80);
    await section.getByRole("button", { name: "Joint detail", exact: true }).click();
    const v = await page.locator(".section-viewport").boundingBox(),
      ins = await page.locator(".section-inspector").boundingBox();
    assert.ok(ins.y >= v.y + v.height - 1);
    assert.ok(v.width <= 390);
    await section.getByRole("button", { name: /^Edit Front thickness:/ }).click();
    const input = section.getByLabel("Section T_f", { exact: true });
    await input.fill("11");
    await input.press("Enter");
    eq((await joint()).T_f, 11);
    await page.screenshot({ path: "test-results/profile-section-validated-mobile.png", fullPage: true });
  });
  await test("Production page has no uncaught browser errors", async () => eq(errors, []));
} catch (e) {
  console.error(e);
  if (page) await page.screenshot({ path: "test-results/profile-browser-failure.png", fullPage: true });
  process.exitCode = 1;
} finally {
  await writeFile(
    "test-results/profile-browser-results.json",
    JSON.stringify({ pass: results.filter((x) => x.pass).length, fail: results.filter((x) => !x.pass).length, results, errors }, null, 2),
  );
  await h.close();
}

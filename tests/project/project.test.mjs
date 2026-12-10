import test from "node:test";
import assert from "node:assert/strict";
import {
  createProject,
  ProjectStore,
  parsePortable,
  serializePortable,
  validateProject,
  makeSourceAsset,
  createSourceProvenance,
  assertPlainData,
  capturePreset,
  applyPreset,
} from "../../src/project/index.js";

test("sample bootstrap, explicit empty Letter and independent Box defaults", () => {
  const initial = createProject();
  assert.ok(initial.editors.letter.borders.length > 0);
  assert.equal(createProject({ sample: false }).editors.letter.borders.length, 0);
  assert.equal(initial.editors.box.boxWidth, 500);
  assert.equal(initial.editors.box.boxHeight, 300);
  assert.equal(initial.schemaVersion, 11);
});

test("history transaction, no-op redo preservation, grouped edit and atomic reject", () => {
  const store = new ProjectStore(createProject());
  store.transact("Width", (project) => {
    project.editors.box.boxWidth = 640;
  });
  store.undo();
  assert.equal(store.canRedo, true);
  assert.equal(
    store.transact("No change", () => {}),
    false,
  );
  assert.equal(store.canRedo, true);
  store.redo();
  assert.equal(store.snapshot.editors.box.boxWidth, 640);
  store.begin("Drag dimensions");
  store.transact("Move", (project) => {
    project.editors.box.boxWidth = 650;
  });
  store.transact("Move", (project) => {
    project.editors.box.boxWidth = 660;
  });
  store.end();
  store.undo();
  assert.equal(store.snapshot.editors.box.boxWidth, 640);
  store.setDraft("width", "1e");
  assert.throws(() => store.replace("{broken"), /invalid|unsupported/i);
  assert.equal(store.getDraft("width"), "1e");
  assert.throws(
    () =>
      store.transact("Invalid", (project) => {
        project.editors.box.boxWidth = NaN;
      }),
    /finite/,
  );
  assert.equal(store.snapshot.editors.box.boxWidth, 640);
});

test("modern source bytes, point IDs and independent modes roundtrip", () => {
  const project = createProject();
  project.editors.letter.pointLayout = {
    version: 1,
    pitchMm: 50,
    guide: true,
    markSizeMm: 12.5,
    points: [{ id: "centre-1", partId: "R0", x: 20.25, y: 30.75 }],
  };
  project.editors.box.pointLayout = { version: 1, pitchMm: 60, guide: false, points: [] };
  const portable = parsePortable(project);
  portable.provenance.assets.push(makeSourceAsset(new TextEncoder().encode("Exact original\r\nsource\n")));
  const opened = parsePortable(serializePortable(portable));
  assert.deepEqual(opened.project.editors, project.editors);
  assert.deepEqual(opened.provenance.assets, portable.provenance.assets);
  const corrupt = structuredClone(portable);
  corrupt.provenance.assets[0].byteLength++;
  assert.throws(() => serializePortable(corrupt), /integrity/);
});

test("unknown versions/fields, cycles and getters rejected without executing getters", () => {
  const project = createProject();
  assert.throws(() => parsePortable({ ...project, schemaVersion: 13 }), /Unsupported/);
  assert.throws(() => parsePortable({ ...project, hidden: 1 }), /unsupported/);
  const cyclic = {};
  cyclic.self = cyclic;
  assert.throws(() => assertPlainData(cyclic), /circular/);
  let ran = false;
  assert.throws(
    () =>
      assertPlainData({
        get x() {
          ran = true;
          return 0;
        },
      }),
    /unsafe/,
  );
  assert.equal(ran, false);
});

test("named version captures exact state and restoration remains undoable", async () => {
  const store = new ProjectStore(createProject());
  const { id } = await store.checkpoint("First", async () => {});
  store.transact("Width", (project) => {
    project.editors.box.boxWidth = 740;
  });
  const writes = [];
  await store.restoreVersion(id, async portable => writes.push(portable));
  assert.deepEqual(writes.map(portable => portable.project.editors.box.boxWidth), [740, 500]);
  assert.ok(writes[1].revisions.some(version => version.kind === 'before-restore'));
  assert.equal(store.snapshot.editors.box.boxWidth, 500);
  assert.ok(store.versions.some((version) => version.kind === "before-restore"));
  store.undo();
  assert.equal(store.snapshot.editors.box.boxWidth, 740);
});

test("preset excludes source, placements, shop data, and Box dimensions", () => {
  const p = createProject({ mode: "box" });
  p.editors.box.boxWidth = 800;
  p.editors.box.pointLayout = { version: 1, pitchMm: 50, guide: false, points: [{ id: "c", partId: "box", x: 20, y: 20 }] };
  p.editors.box.materialThickness = 8;
  const preset = capturePreset(p, "Test");
  assert.equal(preset.settings.boxWidth, undefined);
  assert.equal(preset.settings.pointLayout, undefined);
  const after = applyPreset(createProject({ mode: "box" }), preset);
  assert.equal(after.editors.box.boxWidth, 500);
  assert.equal(after.editors.box.materialThickness, 8);
});

test("saved native curve authority uses actual native-curves contract", () => {
  const p = createProject({ sample: false });
  const points = [
    { x: 0, y: 0 },
    { x: 20, y: 0 },
    { x: 20, y: 20 },
    { x: 0, y: 20 },
  ];
  const curve = { kind: "polyline", sourceType: "LWPOLYLINE", closed: true, vertices: points.map((point) => ({ point, bulge: 0 })) };
  p.editors.letter.borders = [
    {
      id: "a",
      polygon: { points },
      loop: { segments: [{ type: "line", points }] },
      role: "perimeter",
      depth: 0,
      parentId: null,
      native: {
        kind: "native-curves-v1",
        coordinates: "editor-y-down-mm",
        closed: true,
        spans: [
          {
            id: "s",
            sourceHandle: null,
            sourceType: "LWPOLYLINE",
            sourceNormal: [0, 0, 1],
            curve,
            interval: [0, 4],
            reversed: false,
            fidelity: "source-exact",
            operations: [],
          },
        ],
      },
    },
  ];
  const opened = parsePortable(serializePortable(p));
  assert.deepEqual(opened.project.editors.letter.borders[0].native, p.editors.letter.borders[0].native);
});

test("fillet suspends the chamfer router link and chamfer resumes it", () => {
  const p = createProject({ mode: "box" }),
    e = p.editors.box;
  e.cornerTreatment = { kind: "fillet", radiusMm: 7 };
  e.chamferLength = 4;
  e.glassRouterBitDiameter = 9;
  e.glassRouterLinkedToChamfer = true;
  const store = new ProjectStore(p);
  store.updateEditor("Fillet edit", (draft) => {
    draft.cornerTreatment.radiusMm = 8;
  });
  assert.equal(store.snapshot.editors.box.glassRouterBitDiameter, 9);
  store.updateEditor("Resume chamfer", (draft) => {
    draft.cornerTreatment.kind = "chamfer";
  });
  assert.equal(store.snapshot.editors.box.glassRouterBitDiameter, 4);
});

test("failed durable checkpoint prevents restore and keeps the accepted current work", async () => {
  const store = new ProjectStore(createProject());
  const { id } = await store.checkpoint("First", async () => {});
  store.transact("Width", (p) => {
    p.editors.box.boxWidth = 740;
  });
  const current = structuredClone(store.snapshot);
  await assert.rejects(store.restoreVersion(id), /durable/);
  await assert.rejects(
    store.restoreVersion(id, async () => {
      throw Error("Storage quota reached");
    }),
    /quota/,
  );
  assert.deepEqual(store.snapshot, current);
  assert.equal(store.undoLabel, "Width");
});

test("restoration waits for durable completion and excludes concurrent project mutations", async () => {
  const store = new ProjectStore(createProject());
  const { id } = await store.checkpoint("First", async () => {});
  store.transact("Width", (p) => {
    p.editors.box.boxWidth = 740;
  });
  let release;
  const barrier = new Promise(resolve => { release = resolve; });
  const pending = store.restoreVersion(id, () => barrier);
  assert.equal(store.snapshot.editors.box.boxWidth, 740);
  assert.throws(() => store.transact("Newer width", (p) => {
    p.editors.box.boxWidth = 850;
  }), /save is in progress/);
  release();
  await pending;
  assert.equal(store.snapshot.editors.box.boxWidth, 500);
});

test("durable checkpoints enforce 20 named and five recovery versions", async () => {
  const store = new ProjectStore(createProject());
  const save = async () => {};
  for (let i = 0; i < 20; i++) await store.checkpoint("Version " + i, save);
  await assert.rejects(store.checkpoint('Version 21', save), /20.*limit/);
  const id = store.versions.find((v) => v.kind === "named").id;
  for (let i = 0; i < 5; i++) await store.restoreVersion(id, save);
  await assert.rejects(store.restoreVersion(id, save), /5.*limit/);
  assert.equal(store.versions.filter((v) => v.kind === "named").length, 20);
  assert.equal(store.versions.filter((v) => v.kind === "before-restore").length, 5);
});

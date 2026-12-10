import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as api from '../../src/project/index.js';
import { starterJoint } from '../../src/profile/index.js';
import originalProcess from './reference/process-contract.json' with { type: 'json' };

const durable = async () => {};
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const fixture = (retainOriginal = true) => {
  const project = api.createProject();
  const imported = api.createSourceProvenance({ borders: project.editors.letter.borders, units: { basis: 'declared', unit: 'mm', headerCode: 4, scaleToMm: 1 }, diagnostics: [], omissions: {} }, new TextEncoder().encode('Original\r\n'), { retainOriginal, displayName: 'art.dxf' });
  const store = new api.ProjectStore(project);
  store.importSource(imported);
  return { store, imported };
};

test('durable New/Open writes outgoing then incoming and publishes only after success', async () => {
  const store = new api.ProjectStore(api.createProject({ name: 'Outgoing' }));
  store.transact('Rename', p => { p.name = 'Unsaved outgoing'; });
  const before = store.portable, incoming = api.createProject({ name: 'Incoming' }), barrier = deferred(), writes = [];
  let notifications = 0;
  store.subscribe(() => notifications++);
  const pending = store.replaceDurably(incoming, async value => { writes.push(structuredClone(value)); if (writes.length === 2) await barrier.promise; });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(writes.map(p => p.project.name), ['Unsaved outgoing', 'Incoming']);
  assert.equal(store.portable, before);
  assert.equal(notifications, 0);
  assert.throws(() => store.transact('Interleave', p => { p.name = 'Lost'; }), /saving|progress|durable/i);
  barrier.resolve(); await pending;
  assert.equal(store.snapshot.name, 'Incoming');
  assert.equal(notifications, 1);
  assert.equal(store.canUndo, false);
});

test('failed replacement and version writes preserve owner, metadata, history and drafts', async () => {
  const store = new api.ProjectStore(api.createProject());
  store.transact('Width', p => { p.editors.box.boxWidth = 601; });
  store.setDraft('width', '1e');
  let before = store.portable, calls = 0;
  await assert.rejects(store.replaceDurably(api.createProject(), async () => { if (++calls === 2) throw Error('quota'); }), /quota/);
  assert.equal(store.portable, before); assert.equal(store.undoLabel, 'Width'); assert.equal(store.getDraft('width'), '1e');
  await assert.rejects(store.checkpoint('Not saved', async () => { throw Error('quota'); }), /quota/);
  assert.equal(store.portable, before);
  const { id } = await store.checkpoint('Saved', durable);
  before = store.portable;
  await assert.rejects(store.deleteVersion(id, async () => { throw Error('quota'); }), /quota/);
  assert.equal(store.portable, before);
  calls = 0;
  await assert.rejects(store.restoreVersion(id, async () => { if (++calls === 2) throw Error('quota'); }), /quota/);
  assert.equal(store.portable, before);
});

test('named/recovery limits reject explicitly without evicting any version', async () => {
  const store = new api.ProjectStore(api.createProject());
  for (let i = 1; i <= 20; i++) await store.checkpoint('Named ' + i, durable);
  const before = store.portable;
  await assert.rejects(store.checkpoint('Named 21', durable), /limit|20/);
  assert.equal(store.portable, before); assert.equal(store.versions[0].name, 'Named 1');
  for (let i = 0; i < 5; i++) await store.checkpoint('Recovery ' + i, durable, 'before-restore');
  const limited = store.portable;
  await assert.rejects(store.restoreVersion(store.versions[0].id, durable), /limit|5/);
  assert.equal(store.portable, limited);
});

test('original bytes and versions do not consume engineering Undo capacity', () => {
  const portable = api.asPortable(api.createProject({ mode: 'box' }));
  portable.provenance.assets = [api.makeSourceAsset(new Uint8Array(10 * 1024 * 1024)), api.makeSourceAsset(new Uint8Array(3 * 1024 * 1024).fill(1))];
  const store = new api.ProjectStore(portable);
  for (let i = 1; i <= 4; i++) store.updateEditor('Width ' + i, e => { e.boxWidth += 1; });
  assert.equal(store.history.length, 4); assert.equal(store.canUndo, true);
  store.undo(); assert.equal(store.snapshot.editors.box.boxWidth, 503);
  assert.equal(store.portable.provenance.assets.length, 2);
});

test('non-retained imports use legacy lineage; repeated retained imports have disjoint identity', () => {
  const plain = fixture(false);
  assert.equal(plain.imported.record, undefined); assert.equal(plain.imported.asset, undefined);
  assert.deepEqual(plain.store.sourceContext.legacyBorderIds, plain.store.snapshot.editors.letter.borders.map(b => b.id));
  const { store, imported } = fixture(true), next = fixture(true).imported;
  assert.notEqual(imported.record.id, next.record.id);
  assert.equal(imported.record.borderIds.some(id => next.record.borderIds.includes(id)), false);
  store.importSource(next); const provenance = store.portable.provenance;
  store.undo(); assert.equal(store.portable.provenance, provenance); assert.equal(store.portable.provenance.imports.length, 2);
  api.validatePortable(store.portable);
});

test('provenance canonicalization v1 matches the original input transformation', () => {
  const { imported } = fixture();
  const canonical = [...imported.borders].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0).map(b => ({
    id: b.id, ...(b.native ? { native: b.native } : { polygon: b.polygon.points.map(p => [p.x, p.y]), segments: b.loop.segments.map(s => ({ type: s.type, points: s.points.map(p => [p.x, p.y]) })) }),
    role: b.role, manualRole: b.manualRole ?? null, depth: b.depth, parentId: b.parentId,
  }));
  assert.equal(imported.record.geometrySha256, createHash('sha256').update(JSON.stringify(canonical)).digest('hex'));
});

test('portable provenance rejects dangling, ambiguous, malformed and unacknowledged records', async () => {
  const { store } = fixture();
  await store.checkpoint('Version', durable);
  const mutations = [
    p => { p.provenance.imports[0].assetId = '0'.repeat(64); },
    p => { p.provenance.imports[0].units.scaleToMm = 10; },
    p => { p.provenance.imports[0].canonicalizationVersion = 2; },
    p => { p.provenance.imports[0].extra = true; },
    p => { p.provenance.imports[0].displayName = '../art.dxf'; },
    p => { p.provenance.imports[0].importedAt = 'never'; },
    p => { p.provenance.imports[0].diagnostics = [{ code: 'omitted', severity: 'warning', message: 'Omission', actionStage: 'decode', repairApplied: false }]; p.provenance.imports[0].warningsAcknowledged = false; },
    p => { p.provenance.imports.push({ ...p.provenance.imports[0], id: 'duplicate-owner' }); },
    p => { p.sourceContext.importIds = ['missing']; },
    p => { p.sourceContext.importIds = []; },
    p => { p.sourceContext.legacyBorderIds = [p.provenance.imports[0].borderIds[0]]; },
    p => { p.revisions[0].id = 4; },
    p => { p.revisions[0].savedAt = 'never'; },
    p => { p.revisions[0].snapshot.extra = true; },
    p => { p.revisions[0].snapshot.project.id = 'other-job'; },
    p => { p.revisions[0].snapshot.sourceContext.importIds = []; },
  ];
  for (const [index, mutate] of mutations.entries()) {
    const candidate = structuredClone(store.portable); mutate(candidate);
    assert.throws(() => api.validatePortable(candidate), undefined, 'invalid provenance variant ' + index);
  }
  const importedCore = api.createProject(); importedCore.editors.letter.isImported = true;
  const wrapped = api.parsePortable(importedCore);
  assert.deepEqual(wrapped.sourceContext.legacyBorderIds, importedCore.editors.letter.borders.map(b => b.id));
  const oversized = api.asPortable(api.createProject()); oversized.provenance.assets = [api.makeSourceAsset(new Uint8Array(10 * 1024 * 1024 + 1))];
  assert.throws(() => api.validatePortable(oversized), /original|10 MiB|asset/i);
});

test('process validation preserves valid historical records and rejects malformed records', () => {
  const project = api.createProject({ mode: 'box' });
  project.editors.box.joint = starterJoint('P00');
  project.editors.box.jointProcess = { recipe: 'P00', revision: 1, unknownField: 'bad' };
  assert.throws(() => api.validateProject(project), /process/i);
  project.editors.box.jointProcess = api.emptyJointProcess('P6_STEP');
  api.validateProject(project);
  const before = structuredClone(project.editors.box.jointProcess), preset = api.capturePreset(project, 'Same');
  assert.deepEqual(api.applyPreset(project, preset).editors.box.jointProcess, before);
  project.editors.box.jointProcess.frontLot = 'bad\nreference';
  assert.throws(() => api.validateProject(project), /process|reference/i);
});

test('all eleven process schemas match required/optional fields independently extracted from pinned Classic', () => {
  for (const [recipe, original] of Object.entries(originalProcess.cases)) {
    const record = api.emptyJointProcess(recipe);
    assert.deepEqual(Object.keys(record).filter(key => !['recipe', 'revision'].includes(key)).sort(), [...original.fields].sort(), recipe);
    api.validateJointProcess(record);
    for (const key of original.fields) {
      const missing = { ...record }; delete missing[key];
      if (original.required.includes(key)) assert.throws(() => api.validateJointProcess(missing), /process/, recipe + ':' + key);
      else api.validateJointProcess(missing);
    }
  }
});

test('preset libraries validate before use and migrate historical defaults/settings', () => {
  const storage = value => ({ getItem: () => JSON.stringify(value) });
  assert.throws(() => api.loadPresets(storage({ version: 6, presets: [null], defaults: {} })), /preset|profile/i);
  const current = api.capturePreset(api.createProject({ mode: 'box' }), 'Old');
  for (const key of ['customGlassType', 'customMaterialColor', 'glassMachining', 'glassRouterLinkedToChamfer', 'rearFrameEdgeClearance', 'boxCorners']) delete current.settings[key];
  const library = api.loadPresets(storage({ version: 1, presets: [current], defaults: { letter: 'builtin-joint-letter-P6_STEP', box: current.id } }));
  const migrated = library.presets.find(p => p.id === current.id);
  assert.equal(migrated.settings.customGlassType, '');
  assert.equal(migrated.settings.glassRouterLinkedToChamfer, false);
  assert.equal(migrated.settings.glassMachining.rebateDepthMm, current.settings.cutDepth);
  const job = api.applyDefaultPresets(api.createProject({ mode: 'box' }), library);
  assert.equal(job.activeMode, 'box'); assert.equal(job.editors.letter.joint.recipe, 'P6_STEP');
  assert.equal(api.settingsMatchPreset(job, migrated), true);
  const bad = structuredClone(current); bad.settings.frameHoleSpacing = 0;
  assert.throws(() => api.loadPresets(storage({ version: 1, presets: [bad], defaults: {} })), /preset|profile/i);
});

test('serialized writer accepts explicit candidates and does not rotate previous on duplicate notifications', async () => {
  const store = new api.ProjectStore(api.createProject({ name: 'Old' })), writes = [];
  const writer = api.attachAutosave(store, { async save(value, revision) { writes.push(structuredClone(value)); return revision + 1; } }, { delay: 10000 });
  try {
    await writer.flush();
    await store.replaceDurably(api.createProject({ name: 'New' }), value => writer.flush(value));
    await writer.flush();
    assert.deepEqual(writes.map(p => p.project.name), ['Old', 'New']);
  } finally { writer.dispose(); }
});

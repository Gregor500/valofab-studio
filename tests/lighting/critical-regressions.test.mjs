import test from 'node:test';
import assert from 'node:assert/strict';
import { createLightingIntent, createAdaptiveIntent, createMetricIntent, calculateLighting, applyLightingProposal, lightingSnapshot, editModule, addModule, deleteModule, regenerationIntent } from '../../src/lighting/index.js';
import { runLightingWorker, revalidatePlacementAsync } from '../../src/lighting/workerClient.js';
import { preparePlacementRequest, calculatePlacement, acceptPreparedPlacement, validatePlacementReply, applyPlacementProposal } from '../../src/lighting/mapped/adapter.js';
import { validateLightingIntent } from '../../src/lighting/validateIntent.js';

const parts = [{ id: 'p', rings: [[{ x: 0, y: 0 }, { x: 300, y: 0 }, { x: 300, y: 200 }, { x: 0, y: 200 }]], bores: [] }];
const member = { kind: 'side-return', id: 'candidate:edge', lineageRoot: 'candidate:edge', parameterInterval: [0, 1], start: { x: 0, y: 0 }, end: { x: 300, y: 0 }, sectionFace: null, z: null, revision: 'edge-1', eligible: true };
const snapshot = lightingSnapshot(parts, { members: [member] });
function fixture() {
  const intent = createLightingIntent(); intent.enabled = true;
  const proposal = calculateLighting(intent, parts, { snapshot });
  return { intent, proposal, saved: applyLightingProposal(intent, proposal, parts, { snapshot }) };
}
test('Classic Apply promotes assessed finished-member anchors and retains their lineage', () => {
  const { proposal, saved } = fixture();
  assert.equal(proposal.result.entries.length, 1);
  assert.equal(saved.members.length, 1);
  assert.equal(saved.entries.length, 1);
  assert.ok(!saved.members[0].id.startsWith('candidate:'));
  assert.equal(saved.entries[0].memberId, saved.members[0].id);
  assert.equal(saved.entries[0].lineageRoot, saved.members[0].lineageRoot);
  assert.equal(saved.entries[0].sourceT, proposal.result.entries[0].anchor.sourceT);
});
test('module deletion cannot silently rewrite locked or manual strand membership', () => {
  const { saved } = fixture(); const module = saved.modules[0];
  for (const manual of [false, true]) {
    const intent = structuredClone(saved);
    intent.connection = manual ? 'manual' : 'auto';
    intent.strands = [{ id: 'protected', moduleIds: [module.id], waypoints: [], locked: !manual }];
    assert.throws(() => deleteModule(intent, module.id), /locked|manual strand/i);
    assert.deepEqual(intent.strands[0].moduleIds, [module.id]);
  }
});
test('Classic body moves and additions require full clearance and preserve automatic distribution', () => {
  const { saved } = fixture(), module = saved.modules[0];
  assert.throws(() => editModule(saved, module.id, { x: -40 }, snapshot), /body|boundary|conflict/i);
  assert.throws(() => editModule(saved, module.id, { x: saved.modules[1].x, y: saved.modules[1].y }, snapshot), /body|boundary|conflict/i);
  assert.throws(() => addModule(saved, parts, { x: 1, y: 1 }, saved.product, { snapshot }), /body|boundary|conflict/i);
  const valid = editModule(saved, module.id, { pinned: true }, snapshot);
  assert.equal(valid.distribution, saved.distribution);
  assert.equal(valid.modules[0].pinned, true);
  assert.equal(valid.acceptedDigest, null);
});
test('historical metric bodies require upgrade and adaptive historical strands remain protected', () => {
  const { saved } = fixture(), module = saved.modules[0];
  const historical = { ...saved, ...createMetricIntent(60), enabled: true, modules: saved.modules, strands: saved.strands };
  for (const metric of [historical.metric, { version: 1, product: historical.metric.product, depthMm: 60, depthConfirmed: true }]) {
    const declared = { ...historical, metric };
    assert.doesNotThrow(() => validateLightingIntent(declared), 'historical input is a valid saved declaration, not a malformed fixture');
    assert.throws(() => editModule(declared, module.id, { x: module.x + 1 }, snapshot), /upgrade|derived/i);
    assert.throws(() => deleteModule(declared, module.id), /upgrade|derived/i);
    assert.throws(() => addModule(declared, parts, { x: 150, y: 100 }, declared.product, { snapshot }), /upgrade|derived/i);
  }
  const adaptiveBase = createAdaptiveIntent(60);
  const adaptive = { ...saved, metric: adaptiveBase.metric, product: adaptiveBase.product };
  assert.doesNotThrow(() => validateLightingIntent(adaptive));
  assert.throws(() => editModule(adaptive, module.id, { x: module.x + 1 }, snapshot), /historical strands/i);
  adaptive.strands = []; adaptive.enabled = false;
  assert.throws(() => editModule(adaptive, module.id, { x: module.x + 1 }, snapshot), /enable/i);
});
test('Classic relayout protects pins, manual-seat identities, locks and deleted-seat intent', () => {
  const { saved } = fixture();
  saved.modules[0].pinned = true;
  saved.strands = [{ id: 'locked', moduleIds: [saved.modules[1].id], waypoints: [], locked: true }];
  const relayout = regenerationIntent(saved);
  assert.ok(relayout.modules.some(m => m.id === saved.modules[0].id));
  assert.ok(relayout.modules.some(m => m.id === saved.modules[1].id));
  assert.deepEqual(relayout.strands, saved.strands);
  assert.ok(saved.modules.slice(2).every(m => relayout.tombstones.includes(m.id)));
  assert.throws(() => regenerationIntent({ ...saved, excludedSeatKeys: ['old-policy-seat'] }), /exclusions/i);
});

test('worker refuses success if teardown changes the current owner', async () => {
  const Original = globalThis.Worker; let current = true;
  globalThis.Worker = class {
    postMessage(request) { queueMicrotask(() => this.onmessage?.({ data: { owner: request.owner, ok: true, result: 1 } })); }
    terminate() { current = false; }
  };
  try { await assert.rejects(runLightingWorker({}, { deadlineMs: 1000, isCurrent: () => current }), /changed|stale/i); }
  finally { globalThis.Worker = Original; }
});
test('worker absolute deadline rejects a late reply even before its timer task runs', async () => {
  const Original = globalThis.Worker;
  globalThis.Worker = class {
    postMessage(request) { const until = performance.now() + 20; while (performance.now() < until) {} this.onmessage?.({ data: { owner: request.owner, ok: true, result: 1 } }); }
    terminate() {}
  };
  try { await assert.rejects(runLightingWorker({}, { deadlineMs: 1 }), /time limit|deadline/i); }
  finally { globalThis.Worker = Original; }
});
test('worker rereads ownership after decoding and rejects missing prepared handoff', async () => {
  const Original = globalThis.Worker; let current = true;
  globalThis.Worker = class {
    postMessage(request) { queueMicrotask(() => this.onmessage?.({ data: { owner: request.owner, ok: true, result: 1 } })); }
    terminate() {}
  };
  try {
    await assert.rejects(runLightingWorker({}, { isCurrent: () => current, read: () => { current = false; return 1; } }), /changed|stale/i);
    await assert.rejects(runLightingWorker({}, { onPrepared: () => {} }), /prepar/i);
  } finally { globalThis.Worker = Original; }
});

test('reviewed mapped Apply revalidates after expiry and binds the exact reviewed pose digest', async () => {
  const Original = globalThis.Worker, originalNow = Date.now;
  let offset = 0, calls = 0;
  Date.now = () => originalNow() + offset;
  globalThis.Worker = class {
    postMessage(message) {
      calls++;
      queueMicrotask(() => {
        try {
          const result = calculatePlacement(message.request, preparedPlan => this.onmessage?.({ data: { owner: message.owner, ok: true, preparedPlan: structuredClone(preparedPlan) } }), message.remainingMs);
          this.onmessage?.({ data: { owner: message.owner, ok: true, result: structuredClone(result) } });
        } catch (error) { this.onmessage?.({ data: { owner: message.owner, ok: false, error: error.message } }); }
      });
    }
    terminate() {}
  };
  try {
    const intent = { ...createAdaptiveIntent(60), enabled: true };
    const shape = lightingSnapshot([{ id: 'p', rings: [[{ x: 0, y: 0 }, { x: 180, y: 0 }, { x: 180, y: 120 }, { x: 0, y: 120 }]] }], { depthMm: 60 });
    const request = preparePlacementRequest(intent, shape);
    let prepared;
    const reply = calculatePlacement(request, envelope => { prepared = acceptPreparedPlacement(request, envelope); });
    const proposal = validatePlacementReply(request, prepared, reply);
    assert.ok(proposal.ok);
    offset = 11000;
    assert.throws(() => applyPlacementProposal(intent, shape, proposal), /deadline/i, 'expired old receipt still cannot apply directly');
    const applied = await revalidatePlacementAsync(intent, shape, proposal);
    const pose = p => [p.x, p.y, p.angle, p.componentId];
    assert.deepEqual(applied.modules.map(pose), proposal.result.seats.map(pose));
    assert.equal(calls, 1);
    const changedReview = { ...proposal, mapped: { ...proposal.mapped, trace: { ...proposal.mapped.trace, poseDigest: 'forged' } } };
    await assert.rejects(revalidatePlacementAsync(intent, shape, changedReview), /reviewed layout/i);
    assert.equal(calls, 2);
    await assert.rejects(revalidatePlacementAsync({ ...intent, stockSideConfirmed: true }, shape, proposal), /inputs changed/i);
    assert.equal(calls, 2, 'changed saved inputs are rejected before another worker starts');
    for (const field of ['practical', 'result']) {
      const wrongPolicy = structuredClone(reply);
      wrongPolicy[field][field === 'practical' ? 'policy' : 'policyKey'] = 'another-policy';
      assert.throws(() => validatePlacementReply(request, prepared, wrongPolicy), /policy/i);
    }
  } finally { globalThis.Worker = Original; Date.now = originalNow; }
});

test('failed worker teardown rejects its result and blocks another calculation until reload', async () => {
  const Original = globalThis.Worker;
  const isolated = await import('../../src/lighting/workerClient.js?cleanup-regression');
  let started = 0;
  globalThis.Worker = class {
    constructor() { started++; }
    postMessage(request) { queueMicrotask(() => this.onmessage?.({ data: { owner: request.owner, ok: true, result: 1 } })); }
    terminate() { throw Error('simulated termination failure'); }
  };
  try {
    await assert.rejects(isolated.runLightingWorker({}), /cleanup|reload/i);
    await assert.rejects(isolated.runLightingWorker({}), /cleanup|reload/i);
    assert.equal(started, 1, 'poisoned host cannot spawn a replacement while old cleanup is unknown');
  } finally { globalThis.Worker = Original; }
});

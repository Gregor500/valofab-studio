import test from 'node:test';
import assert from 'node:assert/strict';
import { createAdaptiveIntent } from '../../src/lighting/metric/integration.js';
import { generationLimits } from '../../src/lighting/generationPolicy.js';
import { engineeringDigest } from '../../src/lighting/digest.js';
import * as actual from '../../src/lighting/mapped/adapter.js';
import * as source from './mapped-original-oracle.mjs';
const fixedTime = 2000000000000;
function fixedClock(run) {
  const date = Date.now,
    performance = globalThis.performance;
  Date.now = () => fixedTime;
  Object.defineProperty(globalThis, 'performance', { configurable: true, value: { now: () => 1000 } });
  try {
    return run();
  } finally {
    Date.now = date;
    Object.defineProperty(globalThis, 'performance', { configurable: true, value: performance });
  }
}
const rectangle = (id, x, y, width, height) => ({
  id,
  outer: [
    { x, y },
    { x: x + width, y },
    { x: x + width, y: y + height },
    { x, y: y + height },
  ],
  holes: [],
});
const snapshot = (domains, depth = 60) => ({
  domains,
  targets: [],
  cableDomains: [],
  finishedMembers: [],
  nominalDepthMm: depth,
  unitBasis: 'legacy-assumed-mm',
  targetAuthority: {},
  warnings: [],
  frame: { origin: { x: 0, y: 0 }, angle: 0 },
});
const fresh = (depth = 60) => ({ ...createAdaptiveIntent(depth), enabled: true });
function original(request) {
  const subset = ['components', 'legacy', 'narrow'].includes(request.action);
  const mapped = request.action !== 'check' && (request.action === 'whole' || !request.intent.metric.manualLayout);
  const practical = {
    ...(mapped ? { method: 'area-map-triangulated-broad-v1' } : {}),
    policy: 'soft-pitch-ends-first-v1',
    seed: subset ? 'regenerate' : 'existing',
    regenerateConsent: request.consent,
    authorizedComponentIds: subset ? request.componentIds : [],
    ...(request.action === 'whole' ? { wholeLayout: true } : {}),
    legacyReplacementIds: request.action === 'legacy' ? request.recordIds : [],
    narrowReplacementIds: request.action === 'narrow' ? request.recordIds : [],
  };
  let plan;
  const result = source.computePracticalDocument(
    { document: { editors: { box: { lighting: request.intent, sideDepth: request.depthMm } } }, mode: 'box', operationCap: 24000000, generationPolicy: request.generationPolicy, preparedSnapshot: { value: request.snapshot }, practical },
    { inputDigest: request.identity },
    generationLimits(request.generationPolicy).deadlineMs,
    p => {
      plan = p;
      source.encodePreparedPlacement(p);
    },
  );
  const { snapshot: _snapshot, ...reply } = result;
  return { reply, plan };
}
function compare(intent, shape, options = {}) {
  const before = structuredClone(intent),
    request = actual.preparePlacementRequest(intent, shape, { extended: true, ...options });
  let prepared;
  const result = actual.calculatePlacement(request, envelope => {
    prepared = actual.acceptPreparedPlacement(request, envelope);
  });
  const expected = original(request);
  assert.deepEqual(result, expected.reply, 'complete original reply including operations, trace, role ledger and memory');
  assert.deepEqual(intent, before, 'calculation cannot mutate saved intent');
  const proposal = actual.validatePlacementReply(request, prepared, result);
  let applied;
  if (proposal.ok) {
    applied = actual.applyPlacementProposal(intent, shape, proposal);
    if (expected.plan) {
      const resources = source.createPlacementResources(30000, 0, undefined, 0, request.generationPolicy);
      try {
        const sourceIntent = request.action === 'whole' ? source.wholeLayoutSeed(intent) : intent;
        const output = source.assembleMappedPlacement(sourceIntent, expected.reply.mapped, expected.plan, request.identity, resources).intent;
        assert.deepEqual(applied, { ...output, acceptedDigest: request.identity }, 'original assembly and allocated identities');
      } finally {
        resources.memory.rollback();
      }
    }
  }
  return { request, prepared, result, proposal, applied };
}
const broad = snapshot([rectangle('broad', 0, 0, 180, 120)]);
const narrow = snapshot([rectangle('narrow', 0, 0, 240, 28)]);
const both = snapshot([rectangle('narrow', 0, 0, 240, 28), rectangle('broad', 320, 0, 180, 120)]);

test('mapped automatic broad and narrow generation exactly match the original document route', () =>
  fixedClock(() => {
    for (const shape of [broad, narrow, both]) {
      const result = compare(fresh(), shape);
      assert.ok(result.applied.modules.length > 0);
      assert.equal(result.applied.placementOrigins.entries.length, result.applied.modules.length);
    }
  }));
test('conservative unknown material and empty population match original admission', () =>
  fixedClock(() => {
    const result = compare(fresh(100), snapshot([rectangle('uncertain', 0, 0, 300, 180)], 100));
    assert.equal(result.result.result.status, 'blocked');
    assert.equal(result.applied, undefined);
    assert.throws(() => actual.applyPlacementProposal(result.request.intent, result.request.snapshot, result.proposal), /incomplete/);
  }));
test('selected component regeneration preserves unselected, pinned and locked strand records exactly', () =>
  fixedClock(() => {
    const initial = compare(fresh(), both).applied;
    const outside = initial.modules.find(m => m.componentId === 'broad');
    outside.pinned = true;
    const inside = initial.modules.find(m => m.componentId === 'narrow');
    initial.strands = [{ id: 'locked', moduleIds: [inside.id], waypoints: [], locked: true }];
    const result = compare(initial, both, { action: 'components', componentIds: ['narrow'], consent: true }).applied;
    assert.deepEqual(
      result.modules.find(m => m.id === outside.id),
      outside,
    );
    assert.deepEqual(
      result.modules.find(m => m.id === inside.id),
      inside,
    );
    assert.deepEqual(result.strands, initial.strands);
  }));
test('explicit legacy-auto replacement uses the exact selected record roster', () =>
  fixedClock(() => {
    const initial = compare(fresh(), both).applied;
    delete initial.placementOrigins;
    const selected = actual.legacyAutomaticCandidates(initial, ['narrow']).map(m => m.id);
    assert.ok(selected.length);
    const result = compare(initial, both, { action: 'legacy', componentIds: ['narrow'], recordIds: selected, consent: true }).applied;
    for (const original of initial.modules.filter(m => m.componentId === 'broad'))
      assert.deepEqual(
        result.modules.find(m => m.id === original.id),
        original,
      );
  }));
test('explicit narrow rebuild retains broad geometry and regenerates only eligible narrow records', () =>
  fixedClock(() => {
    const initial = compare(fresh(), both).applied;
    const selected = actual.narrowAutomaticCandidates(initial, ['narrow']).map(m => m.id);
    assert.ok(selected.length);
    const result = compare(initial, both, { action: 'narrow', componentIds: ['narrow'], recordIds: selected, consent: true }).applied;
    for (const original of initial.modules.filter(m => m.componentId === 'broad'))
      assert.deepEqual(
        result.modules.find(m => m.id === original.id),
        original,
      );
  }));
test('whole regeneration preserves original tombstone history and resets layout authoring only', () =>
  fixedClock(() => {
    const initial = compare(fresh(), both).applied;
    initial.modules[0].pinned = true;
    initial.metric.manualLayout = true;
    const result = compare(initial, both, { action: 'whole', consent: true }).applied;
    assert.equal(result.metric.manualLayout, false);
    for (const module of initial.modules) assert.ok(result.tombstones.includes(module.id));
  }));
test('automatic and manual retained-layout checks match original safety receipts and leave poses unchanged', () =>
  fixedClock(() => {
    const initial = compare(fresh(), both).applied;
    for (const manualLayout of [false, true]) {
      initial.metric.manualLayout = manualLayout;
      const checked = compare(initial, both, { action: 'check' });
      assert.deepEqual(checked.applied.modules, initial.modules);
      assert.equal(checked.prepared, undefined);
    }
  }));
test('invalid retained layout remains blocked by the original physical audit', () =>
  fixedClock(() => {
    const initial = compare(fresh(), broad).applied;
    initial.modules[0].x = -100;
    const checked = compare(initial, broad, { action: 'check' });
    assert.equal(checked.proposal.ok, false);
  }));
test('request, frozen-plan, source selection, pose trace and runtime receipt ownership remain mandatory', () =>
  fixedClock(() => {
    const value = compare(fresh(), narrow),
      intent = value.request.intent;
    assert.throws(() => actual.preparePlacementRequest(intent, narrow, { action: 'whole' }), /consent/);
    assert.throws(() => actual.preparePlacementRequest(intent, narrow, { action: 'components', componentIds: ['unknown'], consent: true }), /component/);
    assert.throws(() => actual.acceptPreparedPlacement(value.request, { ...value.prepared.envelope, sourceDigest: 'forged' }), /roster/);
    assert.throws(() => actual.applyPlacementProposal(intent, narrow, structuredClone(value.proposal)), /owned/);
    const changed = structuredClone(intent);
    changed.metric.target = { mode: 'value', mm: 80 };
    assert.throws(() => actual.applyPlacementProposal(changed, narrow, value.proposal), /changed/);
    const originalX = value.proposal.mapped.poses[0].x;
    value.proposal.mapped.poses[0].x += 1;
    assert.throws(() => actual.applyPlacementProposal(intent, narrow, value.proposal), /trace/);
    value.proposal.mapped.poses[0].x = originalX;
    Date.now = () => fixedTime + 120000;
    assert.throws(() => actual.applyPlacementProposal(intent, narrow, value.proposal), /deadline/);
  }));

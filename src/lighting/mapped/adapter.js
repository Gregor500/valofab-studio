/** Compact host/worker adapter for the exact Valofab mapped placement and accepted
 * practical safety path. Runtime receipts are never saved manufacturing authority. */
import {
  AREA_MAP_METHOD,
  PRACTICAL_POLICY,
  createPlacementResources,
  preparePlacementPlan,
  constructMappedPlacement,
  assembleMappedPlacement,
  encodePreparedPlacement,
  decodePreparedPlacement,
  preparedContractCopyCost,
  mappedTraceCopyCost,
  validateMappedTrace,
  wholeLayoutSeed,
  practicalApplyEligibility,
} from './engine.js';
import { canonicalJSON, engineeringDigest } from '../digest.js';
import { validateLightingIntent } from '../validateIntent.js';
import { generationLimits } from '../generationPolicy.js';
import { resolveAdaptiveSettings } from '../metric/adaptiveSettings.js';
import { metricProductSnapshot } from '../metric/integration.js';
import { auditAdaptiveBodies } from '../metric/adaptiveAudit.js';
import { PracticalBudget } from '../metric/practicalBudget.js';
import { createAnnotations } from '../annotations.js';
import { assessPower, defaultSource } from '../power.js';
export { legacyAutomaticCandidates, narrowAutomaticCandidates } from './engine.js';
const receipts = new WeakMap();
const same = (a, b) => canonicalJSON(a) === canonicalJSON(b);
const sourceFor = request => (request.action === 'whole' ? wholeLayoutSeed(request.intent) : request.intent);
const mappedRequest = request => request.action !== 'check' && !sourceFor(request).metric.manualLayout;
const normalizedPoses = poses => poses.map(p => ({ key: p.key, componentId: p.componentId, x: p.x, y: p.y, angle: p.angle, body: p.body, pinned: p.pinned ?? false, rowAngle: p.rowAngle ?? null }));
const modulePoses = intent => intent.modules.map(m => ({ key: m.seatKey, componentId: m.componentId, x: m.x, y: m.y, angle: m.angle, rowAngle: m.rowAngle, pinned: m.pinned, body: m.product.body }));
function verifyRequest(request) {
  const { identity, ...input } = request;
  if (request.version !== 1 || engineeringDigest(input) !== identity) throw Error('Placement request changed. Calculate again.');
  validateLightingIntent(request.intent);
}
function settingsFor(request) {
  const settings = resolveAdaptiveSettings(sourceFor(request).metric, request.depthMm);
  if (settings.status !== 'selected') throw Error('The effective module product is unresolved: ' + settings.issue);
  return settings;
}
export function preparePlacementRequest(intent, snapshot, options = {}) {
  validateLightingIntent(intent);
  if (!intent.enabled || intent.metric?.version !== 3) throw Error('Enable adaptive placement before calculating.');
  const action = options.action ?? 'calculate';
  if (!['calculate', 'whole', 'components', 'legacy', 'narrow', 'check'].includes(action)) throw Error('Unknown placement action.');
  const ids = (values, limit) => {
    if (!Array.isArray(values) || values.length > limit || values.some(v => typeof v !== 'string' || !v || v.length > 512)) throw Error('Invalid bounded placement selection.');
    return [...new Set(values)].sort();
  };
  const componentIds = ids(options.componentIds ?? [], 128), recordIds = ids(options.recordIds ?? [], 2048);
  if (['whole', 'components', 'legacy', 'narrow'].includes(action) && options.consent !== true) throw Error('Explicit replacement consent is required.');
  if (['components', 'legacy', 'narrow'].includes(action) && (!componentIds.length || intent.metric.manualLayout)) throw Error('Choose automatic components before replacing their layout.');
  if (['legacy', 'narrow'].includes(action) && !recordIds.length) throw Error('Choose the exact saved records to replace.');
  if (action === 'check' && !intent.modules.length) throw Error('Add LEDs before checking the layout.');
  if (!snapshot?.domains?.length || snapshot.domains.length > 128 || componentIds.some(id => !snapshot.domains.some(d => d.id === id))) throw Error('Current backing component selection is unavailable.');
  const request = {
    version: 1,
    action,
    componentIds,
    recordIds,
    consent: options.consent === true,
    generationPolicy: options.extended || action === 'whole' ? 'extended' : 'standard',
    depthMm: options.depthMm ?? snapshot.nominalDepthMm,
    intent: structuredClone(intent),
    snapshot: structuredClone(snapshot),
  };
  settingsFor(request);
  return Object.freeze({ ...request, identity: engineeringDigest(request) });
}
function resultFor(request, settings, poses, warnings, passed, operations, started, candidates = 0) {
  return {
    density: null,
    seats: poses,
    strands: [],
    entries: [],
    power: assessPower(
      poses.map(s => ({ id: s.key, componentId: s.componentId, voltage: settings.product.voltage, nominalW: settings.product.nominalW, ratedW: null })),
      defaultSource(),
    ),
    certificates: [],
    annotations: passed ? createAnnotations(request.snapshot.domains, poses, settings.product.body, [], [], Object.fromEntries(sourceFor(request).modules.map(m => [m.seatKey, m.label]))) : null,
    harness: null,
    issues: warnings,
    status: passed ? 'draft' : 'blocked',
    optics: 'unassessed',
    manufacturing: 'unreviewed',
    candidateCount: candidates,
    operations,
    elapsedMs: performance.now() - started,
    policyKey: PRACTICAL_POLICY,
    searchPolicy: mappedRequest(request) ? AREA_MAP_METHOD : PRACTICAL_POLICY,
  };
}
/** Classic's accepted retained-layout route fixes improve:false. Its unreachable
 * optimization experiment is intentionally absent; both original safety audits remain. */
function practicalCheck(request, settings, started, remainingMs) {
  const intent = request.intent, poses = modulePoses(intent), domains = request.snapshot.domains;
  if (!poses.length) throw Error('Practical seed unavailable: no authored bodies.');
  if (intent.modules.some(m => !same(m.product, metricProductSnapshot(settings.product)))) throw Error('Practical saved product mismatch.');
  const budget = new PracticalBudget(Math.min(generationLimits(request.generationPolicy).deadlineMs, remainingMs) - (performance.now() - started), 24000000);
  const initial = budget.measure('practical-seed-safety', () => auditAdaptiveBodies(domains, poses, settings.product.body, settings.edgeMm, settings.gapMm, budget));
  let practical;
  if (!initial.valid) practical = { policy: PRACTICAL_POLICY, digest: request.identity, poses, physical: 'failed', search: 'unavailable', quality: 'review', warnings: initial.issues, operations: budget.operations };
  else {
    budget.tick(); // Exact request-memory ledger creation charge; no improvement allocations follow.
    budget.beginAudit();
    const audit = budget.measure('practical-final-original-audit', () => auditAdaptiveBodies(domains, poses, settings.product.body, settings.edgeMm, settings.gapMm, budget));
    practical = {
      policy: PRACTICAL_POLICY,
      digest: request.identity,
      poses,
      physical: audit.valid ? 'passed' : 'failed',
      search: 'unavailable',
      quality: 'review',
      warnings: ['Distribution estimate limited or unavailable; manual review', ...audit.issues],
      searchReceipt: undefined,
      auditReceipt: audit,
      poseTrace: { baseline: engineeringDigest(normalizedPoses(poses)), returned: engineeringDigest(normalizedPoses(poses)) },
      phaseReceipt: { operations: budget.operations, workByStage: budget.workByStage, msByStage: budget.msByStage },
    };
  }
  if (domains.some(d => !poses.some(p => p.componentId === d.id))) {
    practical.search = 'limited';
    practical.warnings.push('Automatic seed incomplete: one or more mountable components remain unpopulated; manual review required');
  }
  return { practical, result: resultFor(request, settings, poses, practical.warnings, practical.physical === 'passed', budget.operations, started) };
}
export function calculatePlacement(request, onPrepared, remainingMs = generationLimits(request.generationPolicy).deadlineMs) {
  verifyRequest(request);
  const started = performance.now(), settings = settingsFor(request);
  if (!mappedRequest(request)) return practicalCheck(request, settings, started, remainingMs);
  if (typeof onPrepared !== 'function') throw Error('Mapped placement requires an owned prepared-plan handoff.');
  const r = createPlacementResources(Math.min(generationLimits(request.generationPolicy).deadlineMs, remainingMs) - (performance.now() - started), 0, undefined, 0, request.generationPolicy);
  try {
    r.memory.reserve('production geometry and adapter conservative envelope', 8 * 1024 * 1024);
    const snapshot = request.snapshot, intent = sourceFor(request), regenerating = ['components', 'legacy', 'narrow'].includes(request.action);
    r.budget.tick();
    r.memory.release('production geometry and adapter conservative envelope');
    r.memory.reserve('retained production snapshot', snapshot.domains.reduce((n, d) => n + [d.outer, ...d.holes, ...(d.obstacles ?? [])].reduce((m, h) => m + h.length * 1024, 0), 0) + snapshot.finishedMembers.length * 2048 + (snapshot.targets?.length ?? 0) * 2048 + 65536);
    r.budget.tick(snapshot.domains.reduce((n, d) => n + [d.outer, ...d.holes, ...(d.obstacles ?? [])].reduce((m, h) => m + h.length * 64, 0), 0));
    const authorized = regenerating ? request.componentIds : snapshot.domains.map(d => d.id);
    let h = Math.max(1, Math.min(settings.product.body.width, settings.targetMm / 12));
    const cellCount = () =>
      snapshot.domains.reduce((n, d) => {
        const xs = d.outer.map(p => p.x), ys = d.outer.map(p => p.y);
        return n + (Math.ceil((Math.max(...xs) - Math.min(...xs)) / h) + 3) * (Math.ceil((Math.max(...ys) - Math.min(...ys)) / h) + 3);
      }, 0);
    while (cellCount() > 4096) {
      r.budget.tick();
      h *= 2;
      if (h > settings.targetMm / 2) throw Error('Mapped base-cell capacity exhausted');
    }
    const plan = r.budget.measure('mapped-prepare', () =>
      preparePlacementPlan(
        {
          identity: request.identity,
          domains: snapshot.domains,
          intent,
          settings: { body: settings.product.body, T: settings.targetMm, E: settings.edgeMm, G: settings.gapMm, h },
          authorizedComponentIds: authorized,
          retainAll: !!intent.modules.length && !regenerating,
          generateBroad: request.action !== 'narrow' && (!intent.modules.length || regenerating),
          legacyReplacementIds: request.action === 'legacy' ? request.recordIds : [],
          narrowReplacementIds: request.action === 'narrow' ? request.recordIds : [],
        },
        r,
      ),
    );
    const eventStart = r.memory.events.length, preparedLive = r.memory.live;
    onPrepared(encodePreparedPlacement(plan));
    const proposal = r.budget.measure('mapped-construction', () => constructMappedPlacement(plan, r));
    const assembled = r.budget.measure('mapped-assembly', () => assembleMappedPlacement(intent, proposal, plan, request.identity, r));
    const warnings = ['Triangulation-driven broad distribution is provisional software guidance; optical/manufacturing and regional acceptance remain unreviewed', ...proposal.diagnostics.warnings, ...plan.map.unknownExpressions.map(x => 'Unknown original material retained: ' + x.componentId)];
    if (plan.map.fragments.some(f => f.role === 'unknown')) warnings.push('Unknown role fragments have no generation authority');
    if (!proposal.poses.length) warnings.push('No authorized bodies could be generated; unknown material has no placement authority. No empty population can be applied.');
    const mapped = { method: AREA_MAP_METHOD, ...proposal, auditOperations: r.budget.auditOperationsUsed, operations: r.budget.operations, ownedPeak: r.memory.peak, ownedPeakAfterPrepared: Math.max(preparedLive, ...r.memory.events.slice(eventStart).map(e => e.live ?? 0)) };
    const practical = {
      policy: PRACTICAL_POLICY,
      digest: request.identity,
      poses: proposal.poses,
      physical: proposal.poses.length ? 'passed' : 'incomplete',
      search: 'limited',
      quality: 'review',
      warnings,
      auditReceipt: assembled.audit,
      poseTrace: { baseline: engineeringDigest(intent.modules), returned: engineeringDigest(normalizedPoses(proposal.poses)) },
      searchReceipt: { method: AREA_MAP_METHOD, contractDigest: plan.contractDigest, roleCounts: plan.map.fragments.reduce((a, f) => ({ ...a, [f.role]: (a[f.role] ?? 0) + 1 }), {}), diagnostics: proposal.diagnostics, operations: r.budget.operations, ownedPeak: r.memory.peak },
      phaseReceipt: { operations: r.budget.operations, workByStage: r.budget.workByStage, msByStage: r.budget.msByStage },
    };
    return { mapped, practical, result: resultFor(request, settings, proposal.poses, warnings, !!proposal.poses.length, r.budget.operations, started, proposal.diagnostics.candidates) };
  } finally {
    r.memory.rollback();
  }
}
export function acceptPreparedPlacement(request, envelope) {
  verifyRequest(request);
  if (
    !mappedRequest(request) ||
    envelope?.version !== 1 ||
    envelope.method !== AREA_MAP_METHOD ||
    envelope.identity !== request.identity ||
    envelope.sourceDigest !== engineeringDigest(sourceFor(request)) ||
    typeof envelope.canonicalPlan !== 'string' ||
    envelope.canonicalPlan.length * 2 > 4 * 1024 * 1024
  )
    throw Error('Prepared original roster mismatch.');
  return { envelope: Object.freeze({ ...envelope }), copyBytes: envelope.canonicalPlan.length * 2 + 1024 };
}
export function validatePlacementReply(request, prepared, reply) {
  verifyRequest(request);
  if (reply?.practical?.policy !== PRACTICAL_POLICY || reply.result?.policyKey !== PRACTICAL_POLICY || reply.practical.digest !== request.identity || !same(reply.result.seats, reply.practical.poses)) throw Error('Placement reply policy, identity or roster changed.');
  let binding = { request };
  if (mappedRequest(request)) {
    const m = reply.mapped, limits = generationLimits(request.generationPolicy);
    if (
      !prepared?.envelope ||
      !m ||
      m.method !== AREA_MAP_METHOD ||
      prepared.envelope.contractDigest !== m.contractDigest ||
      ![m.operations, m.ownedPeak, m.ownedPeakAfterPrepared, m.auditOperations].every(n => Number.isSafeInteger(n) && n >= 0) ||
      m.operations > 24000000 ||
      m.auditOperations > 4000000 ||
      Math.max(m.ownedPeak, m.ownedPeakAfterPrepared + prepared.copyBytes + mappedTraceCopyCost(m.trace).bytes) > limits.adaptiveMemoryBytes
    )
      throw Error('Mapped stored contract or combined copy reservation failed.');
    const plan = decodePreparedPlacement(prepared.envelope), trace = validateMappedTrace(m.trace, plan, m.poses), cost = preparedContractCopyCost(plan, prepared.envelope.canonicalPlan.length);
    if (
      !same(plan.domains, request.snapshot.domains) ||
      !same(plan.source, sourceFor(request)) ||
      !same(plan.legacyReplacementIds, request.action === 'legacy' ? request.recordIds : []) ||
      !same(plan.narrowReplacementIds, request.action === 'narrow' ? request.recordIds : []) ||
      !same(reply.result.seats, m.poses)
    )
      throw Error('Prepared selection or physical source changed.');
    if (cost.bytes + trace.bytes + 8 * 1024 * 1024 > limits.adaptiveMemoryBytes) throw Error('Decoded controller contract capacity.');
    binding = { ...binding, plan, copyBytes: cost.bytes + trace.bytes, prepOperations: cost.operations + trace.operations };
  } else if (prepared || reply.mapped) throw Error('Unexpected mapped contract for retained-layout checking.');
  const proposal = { ...reply, request, inputDigest: request.identity, candidate: sourceFor(request), snapshot: request.snapshot, count: reply.result.seats.length, ok: reply.result.status === 'draft' };
  if (binding.plan) {
    proposal.roleMap = binding.plan.map;
    proposal.placementTrace = reply.mapped.trace;
  }
  receipts.set(proposal, binding);
  return proposal;
}
export function applyPlacementProposal(intent, snapshot, proposal) {
  const binding = receipts.get(proposal);
  if (!binding || proposal.request !== binding.request) throw Error('A current owned placement calculation is required.');
  const request = binding.request;
  verifyRequest(request);
  if (!same(intent, request.intent) || !same(snapshot, request.snapshot) || practicalApplyEligibility(proposal.practical, request.identity) === 'blocked' || proposal.result.status !== 'draft' || !proposal.result.seats.length)
    throw Error('The layout or backing changed, or the proposal is incomplete. Calculate again.');
  let next;
  if (binding.plan) {
    validateMappedTrace(proposal.mapped.trace, binding.plan, proposal.mapped.poses);
    const plan = binding.plan, m = proposal.mapped;
    const r = createPlacementResources(Math.max(1, plan.deadlineMs - Date.now()), m.operations + binding.prepOperations, plan.deadlineMs, m.auditOperations + binding.prepOperations, request.generationPolicy);
    try {
      r.memory.reserve('controller frozen plan copies and final assembly', binding.copyBytes + 4 * 1024 * 1024);
      next = assembleMappedPlacement(sourceFor(request), m, plan, request.identity, r).intent;
    } finally {
      r.memory.rollback();
    }
  } else {
    const poses = proposal.practical.poses, settings = settingsFor(request);
    if (
      proposal.practical.poseTrace?.returned !== engineeringDigest(normalizedPoses(poses)) ||
      intent.modules.length !== poses.length ||
      intent.modules.some(m => !poses.some(p => p.key === m.seatKey && p.componentId === m.componentId)) ||
      !auditAdaptiveBodies(snapshot.domains, poses, settings.product.body, settings.edgeMm, settings.gapMm).valid
    )
      throw Error('Practical original audit, membership or freshness failed.');
    next = {
      ...intent,
      modules: intent.modules.map(m => {
        const p = poses.find(p => p.key === m.seatKey);
        return { ...m, x: p.x, y: p.y, angle: p.angle };
      }),
    };
  }
  next = { ...next, acceptedDigest: request.identity };
  validateLightingIntent(next);
  return next;
}

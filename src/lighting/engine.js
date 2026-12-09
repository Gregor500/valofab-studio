// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
import { generationLimits } from './generationPolicy.js';
import { faceSamples, quality } from './uniformity.js';
import { relaxUniformity } from './relaxUniformity.js';
import { worldCoverageRepair } from './worldCoverageRepair.js';
import { FIRST_OCCURRENCE_KEY_CAP } from './firstOccurrence.js';
import { SEARCH_POLICY, LEGACY_SEARCH_POLICY, selectedSearchPolicy, SEARCH_ATTEMPT_CAP, frontierMode, frontierCompatible, frontierComplete } from './searchPolicy.js';
import { validateLightingIntent } from './validateIntent.js';
import { resolveRecipe } from './densityRecipes.js';
import { distribute } from './distribute.js';
import { distributeAuthored } from './authored.js';
import { certify, coverage } from './certify.js';
import { proposeStrands } from './routing.js';
import { assessPower } from './power.js';
import { proposeEntries, resolveEntry } from './entries.js';
import { createAnnotations } from './annotations.js';
import { rectangle, fits } from './geometry.js';
import { WorkBudget, BudgetExhausted } from './budget.js';
import { engineeringDigest, canonicalJSON } from './digest.js';
import { manualTopology, applyStrandCount } from './topology.js';
import { physicalModules, physicalRequest } from './physicalData.js';
import { planHarness } from './harness.js';
export function requestDigest(request) {
  const { acceptedDigest: _accepted, nextModuleId: _counter, ...intent } = request.intent;
  return engineeringDigest({
    snapshot: request.snapshot,
    intent: { ...intent, entries: intent.entries.map(a => ({ ...a, approvalDigest: null })) },
    operationCap: request.operationCap,
    ...(request.generationPolicy === 'extended' ? { generationPolicy: request.generationPolicy } : {}),
    solverVersion: request.searchPolicy ?? selectedSearchPolicy(request.intent),
    searchAttemptCap: SEARCH_ATTEMPT_CAP,
    firstOccurrenceKeyCap: FIRST_OCCURRENCE_KEY_CAP,
    worldRepairBounds: [4, 256],
    annotationsVersion: 1,
  });
}
export function computeLighting(request, remainingMs = 10000) {
  const limits = generationLimits(request.generationPolicy);
  remainingMs = Math.min(limits.deadlineMs, remainingMs);
  const start = Date.now(), budget = new WorkBudget({ maxOperations: Math.min(limits.operations, request.operationCap), deadlineMs: start + remainingMs, constructionDeadlineMs: start + Math.max(0, remainingMs - 2000) }), { snapshot, intent } = request;
  if (!Number.isInteger(request.operationCap) || request.operationCap < 1 || request.operationCap > limits.operations) throw new Error('invalid-work-cap');
  if (request.searchPolicy !== undefined && request.searchPolicy !== SEARCH_POLICY && request.searchPolicy !== LEGACY_SEARCH_POLICY) throw new Error('unknown-search-policy');
  validateLightingIntent(intent);
  canonicalJSON(snapshot);
  if (snapshot.unitBasis !== 'legacy-assumed-mm' || !Number.isFinite(snapshot.nominalDepthMm)) throw new Error('invalid-geometry-units-or-depth');
  const emptyPower = assessPower([], intent.source), issues = [...snapshot.warnings];
  let result = {
    density: null,
    seats: [],
    strands: [],
    entries: [],
    power: emptyPower,
    certificates: [],
    annotations: null,
    harness: null,
    issues,
    status: 'empty-job',
    optics: 'unassessed',
    manufacturing: 'unreviewed',
    candidateCount: 0,
    operations: 0,
    elapsedMs: 0,
    policyKey: '',
    searchPolicy: SEARCH_POLICY,
    searchAttemptCap: SEARCH_ATTEMPT_CAP,
    firstOccurrenceKeyCap: FIRST_OCCURRENCE_KEY_CAP,
    worldRepairBounds: [4, 256],
  };
  if (!snapshot.domains.length) return result;
  try {
    const policy = request.searchPolicy ?? selectedSearchPolicy(intent), uniformity = policy === SEARCH_POLICY && intent.distribution === 'auto', frontier = frontierMode(intent);
    result.searchPolicy = policy;
    if (frontier && !frontierCompatible(intent)) return { ...result, status: 'blocked', issues: [...issues, 'policy-migration-required: historical LED selections protected'] };
    const inputDigest = requestDigest(request);
    const referenced = new Set(intent.strands.filter(s => s.locked || intent.connection === 'manual').flatMap(s => s.moduleIds));
    const pinRecords = intent.modules.filter(m => m.pinned || referenced.has(m.id) || intent.distribution === 'manual');
    const H = intent.surfaceGapMm ?? (intent.stack.faceInnerZMm !== null && intent.stack.mountZMm !== null ? intent.stack.faceInnerZMm - intent.stack.mountZMm : null);
    const h = intent.opticalGapMm ?? (H !== null && intent.stack.emissionOriginMm !== null ? H - intent.stack.emissionOriginMm : null);
    if (H !== null && (H <= 0 || (intent.product.body !== null && intent.product.body.height > H) || pinRecords.some(m => m.product.body !== null && m.product.body.height > H)))
      return { ...result, status: 'blocked', issues: [...issues, 'blocked-body-height-clearance'], elapsedMs: Date.now() - start };
    const density = resolveRecipe({
      product: intent.product,
      body: intent.product.body,
      nominalDepthMm: snapshot.nominalDepthMm,
      factor: intent.factor,
      ...(intent.densityMode === 'common-spec' ? { useProductTable: false } : intent.densityMode === 'source-provisional' ? { useProductTable: true } : {}),
      qx: intent.qx,
      qy: intent.qy,
      ...(intent.densityMode === 'manual' && intent.manualSpacing ? { manual: intent.manualSpacing } : {}),
      ...(h !== null ? { opticalGapMm: h } : {}),
      ...(H !== null ? { surfaceGapMm: H } : {}),
      ...(intent.brightness && Object.values(intent.brightness).every(v => v !== null) ? { brightness: intent.brightness } : {}),
      ...(intent.confirmedSourceDepthMm !== null ? { confirmedSourceDepthMm: intent.confirmedSourceDepthMm } : {}),
      faceRecipe: intent.faceRecipe,
      regularSourceAxes: intent.angle === 0,
    });
    if (!intent.product.body) throw new Error('needs-body-data');
    const body = intent.product.body;
    const policyKey = engineeringDigest({ product: intent.product, pitches: [density.alongMm, density.crossMm], angle: intent.angle, reserve: intent.reserveMm, gap: intent.gapMm, method: intent.distribution, version: uniformity || frontier ? policy : intent.policyVersion }).slice(0, 20);
    if (pinRecords.some(m => m.product.body === null)) throw new Error('needs-pinned-body-data');
    const pins = pinRecords.map(m => ({ key: m.seatKey, componentId: m.componentId, x: m.x, y: m.y, angle: m.angle, rowAngle: m.rowAngle, pinned: true, body: m.product.body }));
    const domains = structuredClone(snapshot.domains), cableDomains = structuredClone(snapshot.cableDomains);
    if (intent.source.location === 'internal') {
      if (!intent.source.envelope) {
        return { ...result, density, issues: [...issues, 'needs-internal-source-envelope'], status: 'blocked', policyKey, elapsedMs: Date.now() - start };
      }
      const e = intent.source.envelope, sourceSeat = { key: 'internal-source', componentId: 'internal-source', x: e.x + e.width / 2, y: e.y + e.height / 2, angle: 0 }, sourceBody = { length: e.width, width: e.height };
      const containing = domains.filter(d => fits(sourceSeat, sourceBody, d, 0, budget));
      if (containing.length !== 1) return { ...result, density, issues: [...issues, 'blocked-internal-source-envelope'], status: 'blocked', policyKey, elapsedMs: Date.now() - start };
      const envelope = rectangle(sourceSeat, sourceBody);
      for (const d of domains) if (d.id === containing[0].id) d.obstacles = [...(d.obstacles ?? []), envelope];
      for (const d of cableDomains) if (d.id === containing[0].id) d.obstacles = [...(d.obstacles ?? []), envelope];
    }
    let distribution;
    if (intent.distribution === 'manual') distribution = { seats: pins, issues: [], candidateCount: pins.length };
    else if (intent.distribution === 'authored-curve') distribution = distributeAuthored(domains, intent.authoredCurves, body, density.alongMm, pins, intent.componentCounts, intent.reserveMm, intent.gapMm, budget);
    else
      distribution = distribute({
        domains,
        targets: snapshot.targets,
        body,
        alongMm: density.alongMm,
        crossMm: density.crossMm,
        reserveMm: intent.reserveMm,
        gapMm: intent.gapMm,
        pins,
        counts: intent.componentCounts,
        ...(intent.totalCount !== null ? { totalCount: intent.totalCount } : {}),
        ...(intent.angle !== null ? { angle: intent.angle } : {}),
        budget,
        uniformity,
        frontier,
        firstOccurrence: frontier,
        sourceAligned: density.method === 'matching-guide',
        frame: snapshot.frame,
      });
    const excluded = new Set(intent.excludedSeatKeys);
    const pinKeys = new Set(pins.map(p => p.key));
    const seats = distribution.seats.map(s => (pinKeys.has(s.key) ? pins.find(p => p.key === s.key) : { ...s, key: (uniformity || frontier ? policy + ':' : '') + 'policy:' + policyKey + ':' + s.key })).filter(s => !excluded.has(s.key));
    for (const p of pins)
      if (!domains.some(d => d.id === p.componentId) && !seats.some(s => s.key === p.key)) {
        seats.push(p);
        issues.push('orphan-component-lock:' + p.key);
      }
    issues.push(...distribution.issues);
    if (new Set(seats.map(s => s.key)).size !== seats.length) return { ...result, seats, status: 'blocked', issues: [...issues, 'blocked-lock-duplicate-seat'], policyKey };
    if (intent.totalCount !== null && seats.length !== intent.totalCount) issues.push('blocked-count:total');
    for (const [id, n] of Object.entries(intent.componentCounts)) if (seats.filter(s => s.componentId === id).length !== n) issues.push('blocked-count:' + id);
    for (const id of Object.keys(intent.componentCounts)) if (!domains.some(d => d.id === id)) issues.push('orphan-component-count:' + id);
    result = { ...result, density, seats, candidateCount: distribution.candidateCount, policyKey, status: 'draft' };
    if (distribution.issues.includes('search-exhausted')) return { ...result, issues: [...issues, 'search-exhausted'], status: 'search-exhausted', operations: budget.operations, elapsedMs: Date.now() - start };
    if (uniformity && !intent.excludedSeatKeys.length) {
      const improved = relaxUniformity(domains, snapshot.targets, seats, body, density.alongMm, density.crossMm, intent.reserveMm, intent.gapMm, budget);
      seats.splice(0, seats.length, ...improved);
    }
    if (frontier && !intent.excludedSeatKeys.length && !issues.some(i => i.startsWith('blocked') || i.startsWith('orphan'))) {
      const repair = worldCoverageRepair(domains, snapshot.targets, seats, body, density.alongMm, density.crossMm, intent.reserveMm, intent.gapMm, budget, policy + ':policy:' + policyKey, distribution.candidateCount, SEARCH_ATTEMPT_CAP, uniformity);
      result.candidateCount = repair.attempts;
      if (!repair.complete) return { ...result, status: 'blocked', issues: [...issues, 'blocked-world-coverage-repair'], operations: budget.operations, elapsedMs: Date.now() - start };
      seats.splice(0, seats.length, ...repair.seats);
    }
    const validSeats = seats.filter(s => domains.some(d => d.id === s.componentId));
    const topology = intent.connection === 'manual' || intent.strands.some(s => s.locked) ? manualTopology(validSeats, intent, cableDomains, body, budget) : { strands: budget.measure('routing', () => proposeStrands(validSeats, cableDomains, body, budget, uniformity)), issues: [] };
    const counted = intent.connection === 'manual' || intent.strands.some(s => s.locked) ? { strands: topology.strands, issues: intent.strandCount !== null && topology.strands.length !== intent.strandCount ? ['blocked-strand-count'] : [] } : applyStrandCount(topology.strands, intent.strandCount);
    const strands = counted.strands;
    issues.push(...topology.issues, ...counted.issues);
    if (intent.product.factoryPitchMm !== null)
      for (const strand of strands)
        for (let i = 1; i < strand.moduleKeys.length; i++) {
          const a = seats.find(s => s.key === strand.moduleKeys[i - 1]), b = seats.find(s => s.key === strand.moduleKeys[i]);
          if (Math.hypot(a.x - b.x, a.y - b.y) > intent.product.factoryPitchMm) issues.push('extension-or-separate-feed-may-be-needed:' + strand.key);
        }
    const certificates = certify(domains, seats, body, density.alongMm, density.crossMm, intent.reserveMm, intent.gapMm, budget).map(c => {
      const covered = coverage(
        snapshot.targets.find(t => t.id === c.componentId) ?? domains.find(d => d.id === c.componentId),
        seats.filter(s => s.componentId === c.componentId),
        density.alongMm,
        density.crossMm,
      );
      return { ...c, ...covered, status: !seats.some(s => s.componentId === c.componentId) ? 'component-unserved' : !c.bodyValid ? 'blocked-lock' : covered.uncoveredAreaMm2 > 0 ? 'coverage-gap' : 'draft-feasible' };
    });
    for (const c of certificates) {
      if (!c.bodyValid) issues.push('blocked-lock:' + c.componentId);
      if (c.uncoveredAreaMm2 > 0) issues.push('coverage-gap:' + c.componentId);
      if (!seats.some(s => s.componentId === c.componentId)) issues.push('component-unserved:' + c.componentId);
    }
    if (
      frontier &&
      (!frontierComplete(
        domains.map(d => d.id),
        seats,
        certificates,
      ) ||
        strands.flatMap(s => s.moduleKeys).length !== seats.length ||
        new Set(strands.flatMap(s => s.moduleKeys)).size !== seats.length ||
        seats.some(s => !strands.some(t => t.moduleKeys.includes(s.key))) ||
        issues.some(i => i.startsWith('blocked') || i.startsWith('orphan') || i.startsWith('search-exhausted')))
    )
      issues.push('blocked-frontier-incomplete');
    const returnMm = density.reference[0]?.firstReturnMm;
    const guideDeviation = domains.some(d => {
      const local = seats.filter(s => s.componentId === d.id);
      const minY = Math.min(...d.outer.map(p => p.y)), maxY = Math.max(...d.outer.map(p => p.y));
      return (
        !local.length ||
        returnMm === null ||
        returnMm === undefined ||
        Math.abs(Math.min(...local.map(s => s.y)) - minY - returnMm) > 1e-5 ||
        Math.abs(maxY - Math.max(...local.map(s => s.y)) - returnMm) > 1e-5 ||
        local.some(s => Math.abs(s.x / density.alongMm - 0.5 - Math.round(s.x / density.alongMm - 0.5)) > 1e-5 || Math.abs(s.y / density.crossMm - 0.5 - Math.round(s.y / density.crossMm - 0.5)) > 1e-5)
      );
    });
    if (density.method === 'matching-guide' && (guideDeviation || seats.some(s => s.key.includes(':fill:') || s.key.includes(':infill:') || s.angle !== 0) || domains.some(d => d.holes.length || (d.obstacles?.length ?? 0) > 0))) {
      density.applicability = 'partially-mapped';
      density.warnings.push('boundary-infill-or-lens-axis-unmapped');
    }
    if (uniformity && seats.length && budget.operations < budget.limits.maxOperations - 100000) {
      result.uniformity = {};
      for (const d of domains) {
        const local = seats.filter(s => s.componentId === d.id);
        if (local.length) result.uniformity[d.id] = quality(faceSamples(snapshot.targets.find(t => t.id === d.id) ?? d, 12, budget), local, budget);
      }
    }
    const entries = intent.entries.length
      ? intent.entries.map(a => resolveEntry(a, snapshot.finishedMembers, inputDigest))
      : proposeEntries(snapshot.finishedMembers, inputDigest)
          .sort((a, b) => {
            const distance = e => (e.point && seats.length ? Math.min(...seats.map(s => Math.hypot(s.x - e.point.x, s.y - e.point.y))) : Infinity);
            return distance(a) - distance(b) || a.anchor.id.localeCompare(b.anchor.id);
          })
          .slice(0, 1);
    if (!entries.length) issues.push('needs-finished-entry-member');
    for (const e of entries) issues.push(...e.issues.map(i => i + ':' + e.anchor.id));
    const supplied = intent.physicalData ? physicalModules(seats, intent) : null;
    let harness = null;
    if (supplied) {
      issues.push(...supplied.issues);
      if (!supplied.issues.length && certificates.every(c => c.bodyValid) && !issues.some(i => i.startsWith('orphan-component-lock'))) {
        harness = planHarness(physicalRequest(intent.physicalData, supplied.modules, cableDomains, intent, budget, strands));
        issues.push(...harness.issues);
        if (intent.strands.some(s => s.waypoints.length && (s.locked || intent.connection === 'manual'))) {
          harness.status = 'needs-data';
          harness.issues.push('needs-physical-manual-waypoint-certification');
          issues.push('needs-physical-manual-waypoint-certification');
        }
        if (harness.status === 'supplied-data-feasible' && canonicalJSON(harness.strands.map(s => s.moduleIds)) !== canonicalJSON(strands.map(s => s.moduleKeys))) {
          harness.status = 'blocked';
          harness.issues.push('blocked-certified-topology-mismatch');
          issues.push('blocked-certified-topology-mismatch');
        }
      } else issues.push('needs-complete-physical-inputs');
    }
    const rated = new Map((supplied?.modules ?? []).map(m => [m.id, { voltage: m.voltage, ratedW: m.ratedCurrentA * m.voltage }]));
    const productByKey = new Map(pinRecords.map(m => [m.seatKey, m.product]));
    const power = assessPower(
      seats.map(s => {
        const p = productByKey.get(s.key) ?? intent.product;
        return { id: s.key, componentId: s.componentId, voltage: p.voltage ?? rated.get(s.key)?.voltage ?? null, nominalW: p.nominalW, ratedW: rated.get(s.key)?.ratedW ?? null };
      }),
      intent.source,
    );
    issues.push(...power.issues);
    const ids = Object.fromEntries(intent.modules.map(m => [m.seatKey, m.label]));
    const annotations = createAnnotations(domains, seats, body, strands, entries, ids, intent.source.envelope);
    budget.tick(1, true);
    result = {
      ...result,
      seats,
      strands,
      entries,
      power,
      certificates,
      annotations,
      harness,
      issues: [...new Set(issues)],
      status: issues.some(i => i.startsWith('blocked-frontier') || i.startsWith('blocked-lock') || i.startsWith('blocked-count') || i.startsWith('search-exhausted-count') || i.startsWith('orphan-component-lock') || i === 'blocked-strand-count') ? 'blocked' : 'draft',
      operations: budget.operations,
      elapsedMs: Date.now() - start,
    };
    canonicalJSON(result);
    return result;
  } catch (error) {
    if (error instanceof BudgetExhausted) return { ...result, status: 'search-exhausted', issues: [...issues, 'search-exhausted', 'budget:' + error.reason], operations: budget.operations, elapsedMs: Date.now() - start };
    throw error;
  }
}

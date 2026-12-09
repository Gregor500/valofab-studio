// Original Valofab manufacturing contracts and predicates; current geometry is injected.
import { deriveModuleMark, inspectLedManufacturing } from './manufacturing/ledFeatures.js';
import { nativeMaterialClearance } from '../geometry/native/clearance.js';
import { hasCurves } from '../geometry/native/model.js';
import { buildProductionGeometry } from './manufacturing/requiredPipeline.js';
import { backingComponentId } from '../geometry/identity.js';
import { resolveAdaptiveSettings } from './metric/adaptiveSettings.js';
import { auditAdaptiveBodies } from './metric/adaptiveAudit.js';
import { auditMetricChains } from './metric/chainAudit.js';
import { METRIC_CHAIN_POLICY } from './metric/chainPolicy.js';

import { engineeringDigest, canonicalJSON } from './digest.js';
import { rectangle, fits } from './geometry.js';
import { WorkBudget } from './budget.js';

export const ENGRAVING_POLICY = 'inner-world-mm-footprint-tick-label-v1';

/** The only preview/export model. Coordinates are raw backing world mm, never mirrored. */
export function buildBackingEngraving(document, mode, audit, inputDigest, pipeline) {
  const e = document.editors[mode], intent = e.lighting, settings = e.ledEngraving;
  const fail = (...reasons) => ({ status: 'blocked', reasons });
  if (e.ledManufacturing) {
    const features = inspectLedManufacturing(document, mode, pipeline);
    if (features.status !== 'current') return fail('manufacturing-features-' + features.status);
    if (features.findings.length) return fail('selected-manufacturing-features-need-data');
    if (!e.ledManufacturing.request.marks) return fail('engraving-disabled');
  }
  if (!settings?.enabled) return fail('engraving-disabled');
  if (settings.face !== 'inner-mounting' || !settings.faceConfirmed) return fail('confirm-inner-mounting-face');
  if (!intent.enabled || !intent.acceptedDigest || !intent.modules.length) return fail('apply-current-layout-first');
  const { snapshot, result } = audit;
  let nativeReserve = intent.metric ? 0 : intent.reserveMm;
  if (result.status !== 'draft' || !result.annotations || (!intent.metric && !result.density) || result.issues.some(i => !i.startsWith('blocked-entry-approval:') && /^(blocked|orphan|retained-orphan|search-exhausted|coverage-gap|component-unserved)/.test(i)))
    return fail('audit-incomplete-or-blocked');
  if (intent.metric?.version === 3) {
    const effective = resolveAdaptiveSettings(intent.metric, e.sideDepth), m = result.metric;
    if (effective.status === 'selected') nativeReserve = effective.edgeMm;
    if (
      effective.status !== 'selected' ||
      m?.version !== 'metric-adaptive-v1' ||
      m.status !== 'complete' ||
      !m.auditPassed ||
      m.edgeMm !== effective.edgeMm ||
      m.gapMm !== effective.gapMm ||
      m.targetMm !== effective.targetMm ||
      !auditAdaptiveBodies(snapshot.domains, result.seats, effective.product.body, effective.edgeMm, effective.gapMm).valid
    )
      return fail('adaptive-body-audit-required');
  } else if (intent.metric && (intent.metric.version !== 2 || result.metric?.version !== METRIC_CHAIN_POLICY || result.metric.status !== 'complete' || !result.metric.auditPassed)) return fail('metric-chain-audit-required');
  if (
    intent.metric &&
    result.metric?.version === METRIC_CHAIN_POLICY &&
    (!result.metric.centreDistanceMm || result.metric.centreDistanceMm !== intent.metric.product.factoryPitchMm || !auditMetricChains({ domains: snapshot.domains, product: intent.metric.product, centreDistanceMm: intent.metric.product.factoryPitchMm }, result.seats, result.metric.chains).valid)
  )
    return fail('metric-chain-replay-failed');
  const domains = new Map(snapshot.domains.map(d => [d.id, d]));
  if (
    !intent.metric &&
    (!domains.size || result.certificates.length !== domains.size || new Set(result.certificates.map(c => c.componentId)).size !== domains.size || result.certificates.some(c => !domains.has(c.componentId) || !c.bodyValid || c.status !== 'draft-feasible' || c.uncoveredAreaMm2 !== 0))
  )
    return fail('complete-body-and-coverage-certificates-required');
  if (
    intent.modules.length > 5000 ||
    result.seats.length !== intent.modules.length ||
    new Set(result.seats.map(s => s.key)).size !== result.seats.length ||
    new Set(intent.modules.map(m => m.id)).size !== intent.modules.length ||
    new Set(intent.modules.map(m => m.label)).size !== intent.modules.length ||
    new Set(intent.modules.map(m => m.seatKey)).size !== intent.modules.length
  )
    return fail('committed-membership-mismatch');
  const ids = new Set(intent.modules.map(m => m.id));
  if (intent.strands.some(s => s.moduleIds.some(id => !ids.has(id)))) return fail('orphan-strand-reference');
  const manualRefs = new Set(intent.strands.filter(s => s.locked || intent.connection === 'manual').flatMap(s => s.moduleIds));
  const seats = new Map(result.seats.map(s => [s.key, s]));
  const budget = new WorkBudget({ maxOperations: 2000000, deadlineMs: Date.now() + 2000, constructionDeadlineMs: Date.now() + 2000 });
  const marks = [];
  try {
    const production = pipeline ?? buildProductionGeometry(document, mode);
    const nativeClearances = new Map(production.backing.filter(e => [e.perimeter, ...e.holes].some(hasCurves)).map(e => [backingComponentId(production, e), nativeMaterialClearance(e)]));

    for (const m of intent.modules) {
      const seat = seats.get(m.seatKey), domain = domains.get(m.componentId);
      const product = m.pinned || manualRefs.has(m.id) || intent.distribution === 'manual' ? m.product : intent.product;
      if (
        !seat ||
        !domain ||
        seat.componentId !== m.componentId ||
        seat.x !== m.x ||
        seat.y !== m.y ||
        seat.angle !== m.angle ||
        (seat.rowAngle ?? seat.angle) !== m.rowAngle ||
        canonicalJSON(product) !== canonicalJSON(m.product) ||
        canonicalJSON(seat.body ?? product.body) !== canonicalJSON(m.product.body)
      )
        return fail('apply-proposal-and-re-audit');
      const body = m.product.body;
      if (!body || !/^M[1-9][0-9]{0,8}$/.test(m.label) || ![m.x, m.y, m.angle, body.length, body.width].every(Number.isFinite) || body.length <= 0 || body.width <= 0 || !fits(seat, body, domain, intent.metric ? 0 : intent.reserveMm, budget)) return fail('invalid-module-body-or-label');
      const mark = deriveModuleMark(m);
      const footprint = mark.footprint;
      const native = nativeClearances.get(m.componentId);
      if (native) {
        const envelope = rectangle(seat, { length: body.length + 2 * nativeReserve, width: body.width + 2 * nativeReserve });
        if (native.rectangle(envelope).status !== 'verified') return fail('native-footprint-clearance-unverified');
      }
      if (footprint.some(p => !Number.isFinite(p.x) || !Number.isFinite(p.y) || Math.abs(p.x) > 100000 || Math.abs(p.y) > 100000)) return fail('mark-out-of-range');
      marks.push(mark);
    }
  } catch (error) {
    if (error instanceof Error && error.message === 'readable-label-does-not-fit') return fail(error.message);
    return fail('mark-validation-budget-exhausted');
  }
  marks.sort((a, b) => a.moduleId.localeCompare(b.moduleId));
  const data = { policy: ENGRAVING_POLICY, face: 'inner-mounting', units: 'mm', inputDigest, marks, unresolvedEntryApproval: result.issues.filter(i => i.startsWith('blocked-entry-approval:')).sort() };
  const model = { ...data, digest: engineeringDigest(data) };
  const freeze = v => {
    if (v && typeof v === 'object') {
      Object.values(v).forEach(freeze);
      Object.freeze(v);
    }
  };
  freeze(model);
  return { status: 'ready', model };
}

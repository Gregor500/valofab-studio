// Source 9e3c7408 retained audit: geometry preparation injected, audit body preserved.
import { engineeringDigest as contentHash } from './digest.js';
import { validateLightingIntent } from './validateIntent.js';
import { auditAdaptiveBodies } from './metric/adaptiveAudit.js';
import { resolveAdaptiveSettings } from './metric/adaptiveSettings.js';
import { metricProductSnapshot } from './metric/integration.js';
import { auditMetricChains } from './metric/chainAudit.js';
import { resolveDepthProduct } from './metric/profiles.js';
import { METRIC_CHAIN_POLICY } from './metric/chainPolicy.js';
import { fits, rectangle, polygonsOverlap } from './geometry.js';
import { WorkBudget } from './budget.js';
import { createAnnotations } from './annotations.js';
import { assessPower } from './power.js';
import { resolveRecipe } from './densityRecipes.js';
import { certify } from './certify.js';
export const RETAINED_COVERAGE_REQUIRED = 'complete-retained-body-and-coverage-audit-required';
export function auditRetainedSnapshot(e, snapshot, limits = { operations: 5000000, milliseconds: 8000 }) {
  const i = e.lighting;
  const budget = limits.budget ?? new WorkBudget({ maxOperations: limits.operations, deadlineMs: Date.now() + limits.milliseconds, constructionDeadlineMs: Date.now() + limits.milliseconds });
  const seats = i.modules.map(m => ({ key: m.seatKey, componentId: m.componentId, x: m.x, y: m.y, angle: m.angle, rowAngle: m.rowAngle, pinned: m.pinned }));
  const issues = [];
  let result;
  let draftGeometry = false;
  if (!i.enabled) return { audit: 'passed', acceptance: 'passed', issues, snapshot, result };
  try {
    budget.tick(i.modules.length);
    validateLightingIntent(i);
    if (!i.enabled || !seats.length || seats.length > 2048 || snapshot.domains.length > 128) throw Error('Enabled retained layout required within audit limits.');
    if (new Set(i.modules.map(m => m.id)).size !== seats.length || new Set(i.modules.map(m => m.label)).size !== seats.length || new Set(seats.map(s => s.key)).size !== seats.length) throw Error('Duplicate retained module identity.');
    const ids = new Set(i.modules.map(m => m.id));
    if (i.strands.some(s => s.moduleIds.some(id => !ids.has(id)))) throw Error('Orphan retained strand.');
    if (!snapshot.domains.length || !snapshot.domains.every(d => seats.some(s => s.componentId === d.id))) throw Error('Unserved current backing component.');
    if (seats.some(seat => snapshot.domains.filter(d => d.id === seat.componentId).length !== 1)) throw Error('Retained module requires exactly one current backing domain.');
    if (i.modules.some(m => !m.product.body)) throw Error('Retained module requires known physical body data.');
    if (i.source.location === 'internal') {
      const envelope = i.source.envelope;
      if (!envelope) throw Error('needs-internal-source-envelope');
      const pose = { key: 'internal-source', componentId: 'internal-source', x: envelope.x + envelope.width / 2, y: envelope.y + envelope.height / 2, angle: 0 };
      const body = { length: envelope.width, width: envelope.height };
      const containing = snapshot.domains.filter(d => fits(pose, body, d, 0, budget));
      if (containing.length !== 1) throw Error('blocked-internal-source-envelope');
      containing[0].obstacles = [...(containing[0].obstacles ?? []), rectangle(pose, body)];
    }
    let metric;
    let density = null;
    let certificates = [];
    if (i.metric?.version === 3) {
      const effective = resolveAdaptiveSettings(i.metric, e.sideDepth);
      if (effective.status !== 'selected') throw Error('Current effective LED product unavailable.');
      const product = metricProductSnapshot(effective.product);
      if (contentHash(i.metric.product) !== contentHash(effective.baseProduct) || i.modules.some(m => contentHash(m.product) !== contentHash(product))) throw Error('Retained products differ from current effective product.');
      const audit = auditAdaptiveBodies(snapshot.domains, seats, effective.product.body, effective.edgeMm, effective.gapMm, budget);
      if (!audit.valid) throw Error(audit.issues.join('; '));
      metric = {
        version: 'metric-adaptive-v1',
        status: 'complete',
        seats,
        populationPaths: [],
        components: snapshot.domains.map(d => ({ componentId: d.id, count: seats.filter(s => s.componentId === d.id).length, branches: 0, populatedBranches: 0, omittedBranches: 0 })),
        issues: [],
        operations: budget.operations,
        proposals: 0,
        elapsedMs: 0,
        auditPassed: true,
        targetMm: effective.targetMm,
        edgeMm: effective.edgeMm,
        gapMm: effective.gapMm,
      };
    } else if (i.metric?.version === 2) {
      const effective = resolveDepthProduct(e.sideDepth, i.metric.catalogRevision);
      if (effective.status !== 'selected' || contentHash(effective.product) !== contentHash(i.metric.product) || i.modules.some(m => contentHash(m.product) !== contentHash(metricProductSnapshot(effective.product)))) throw Error('Current chain product mismatch.');
      const byId = new Map(i.modules.map(m => [m.id, m]));
      const chains = i.strands.map(s => ({ key: s.id, componentId: byId.get(s.moduleIds[0])?.componentId ?? '', seatKeys: s.moduleIds.map(id => byId.get(id).seatKey) }));
      const audit = auditMetricChains({ domains: snapshot.domains, product: effective.product, centreDistanceMm: effective.product.factoryPitchMm }, seats, chains, budget);
      if (!audit.valid) throw Error(audit.issues.join('; '));
      metric = {
        version: METRIC_CHAIN_POLICY,
        status: 'complete',
        seats,
        chains,
        centreDistanceMm: effective.product.factoryPitchMm,
        components: snapshot.domains.map(d => ({ componentId: d.id, count: seats.filter(s => s.componentId === d.id).length, chainCount: chains.filter(c => c.componentId === d.id).length, state: 'populated' })),
        issues: [],
        operations: budget.operations,
        proposals: 0,
        elapsedMs: 0,
        auditPassed: true,
      };
    } else if (i.metric) throw Error('Historical metric policy requires explicit reviewed upgrade.');
    else {
      if (!i.product.body) throw Error('needs-body-data');
      const H = i.surfaceGapMm ?? (i.stack.faceInnerZMm !== null && i.stack.mountZMm !== null ? i.stack.faceInnerZMm - i.stack.mountZMm : null);
      const h = i.opticalGapMm ?? (H !== null && i.stack.emissionOriginMm !== null ? H - i.stack.emissionOriginMm : null);
      if (H !== null && (H <= 0 || i.modules.some(m => !m.product.body || m.product.body.height > H))) throw Error('blocked-body-height-clearance');
      density = resolveRecipe({
        product: i.product,
        body: i.product.body,
        nominalDepthMm: snapshot.nominalDepthMm,
        factor: i.factor,
        qx: i.qx,
        qy: i.qy,
        ...(i.densityMode === 'common-spec' ? { useProductTable: false } : i.densityMode === 'source-provisional' ? { useProductTable: true } : {}),
        ...(i.densityMode === 'manual' && i.manualSpacing ? { manual: i.manualSpacing } : {}),
        ...(h !== null ? { opticalGapMm: h } : {}),
        ...(H !== null ? { surfaceGapMm: H } : {}),
        ...(i.brightness && Object.values(i.brightness).every(v => v !== null) ? { brightness: i.brightness } : {}),
        ...(i.confirmedSourceDepthMm !== null ? { confirmedSourceDepthMm: i.confirmedSourceDepthMm } : {}),
        faceRecipe: i.faceRecipe,
        regularSourceAxes: i.angle === 0,
      });
      for (let n = 0; n < seats.length; n++) seats[n].body = i.modules[n].product.body ?? undefined;
      certificates = certify(snapshot.domains, seats, i.product.body, density.alongMm, density.crossMm, i.reserveMm, i.gapMm, budget);
      for (let n = 0; n < seats.length; n++)
        for (let k = 0; k < n; k++) {
          budget.tick(17);
          if (polygonsOverlap(rectangle(seats[n], i.modules[n].product.body, i.gapMm / 2), rectangle(seats[k], i.modules[k].product.body, i.gapMm / 2))) throw Error('Retained body collision.');
        }
      if (certificates.length !== snapshot.domains.length || certificates.some(c => !c.bodyValid || c.status !== 'draft-feasible' || c.uncoveredAreaMm2 !== 0)) {
        draftGeometry = certificates.length === snapshot.domains.length && certificates.every(c => c.bodyValid && (c.status === 'draft-feasible' || c.status === 'coverage-gap')) && certificates.some(c => c.uncoveredAreaMm2 > 0);
        throw Error(RETAINED_COVERAGE_REQUIRED);
      }
    }
    result = {
      metric,
      density,
      seats,
      strands: [],
      entries: [],
      power: assessPower(
        i.modules.map(m => ({ id: m.id, componentId: m.componentId, voltage: m.product.voltage, nominalW: m.product.nominalW, ratedW: null })),
        i.source,
      ),
      certificates,
      annotations: createAnnotations(snapshot.domains, seats, i.product.body, [], [], Object.fromEntries(i.modules.map(m => [m.seatKey, m.label]))),
      harness: null,
      issues: [...snapshot.warnings, ...i.entries.map(entry => 'blocked-entry-approval:' + entry.id)],
      status: 'draft',
      optics: 'unassessed',
      manufacturing: 'unreviewed',
      candidateCount: 0,
      operations: budget.operations,
      elapsedMs: 0,
      policyKey: 'frozen-backing-led-shop-v4-led-off',
    };
  } catch (error) {
    issues.push(error instanceof Error ? error.message : String(error));
  }
  return { draftGeometry, audit: issues.length ? 'failed' : 'passed', acceptance: i.enabled && !!i.acceptedDigest && !issues.length ? 'passed' : 'failed', issues, snapshot, result };
}

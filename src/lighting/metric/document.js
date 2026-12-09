// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
import { canonicalJSON } from '../digest.js';
import { validateLightingIntent } from '../validateIntent.js';
import { placeMetric } from './placement.js';
import { resolveDepthProduct } from './profiles.js';
import { METRIC_CHAIN_POLICY } from './chainPolicy.js';
import { createAnnotations } from '../annotations.js';
import { assessPower, defaultSource } from '../power.js';
import { engineeringDigest } from '../digest.js';
export function computeMetricDocument(snapshot, intent, remainingMs = 8000) {
  validateLightingIntent(intent);
  const settings = intent.metric, resolved = resolveDepthProduct(snapshot.nominalDepthMm, settings.version === 2 ? settings.catalogRevision : undefined);
  const issue =
    settings.version !== 2
      ? 'Previous LED layout retained. Use depth-selected chains to calculate a replacement.'
      : resolved.status !== 'selected'
        ? resolved.issue
        : canonicalJSON(settings.product) !== canonicalJSON(resolved.product)
          ? 'Saved LED profile does not match job depth. Reselect the supported profile.'
          : null;
  const p = resolved.status === 'selected' ? resolved.product : settings.product;
  const metric = issue
    ? { version: METRIC_CHAIN_POLICY, status: 'needs-data', seats: [], chains: [], centreDistanceMm: null, components: [], issues: [issue], operations: 0, proposals: 0, elapsedMs: 0, auditPassed: false }
    : placeMetric({ domains: snapshot.domains, product: p, centreDistanceMm: p.factoryPitchMm, remainingMs });
  const complete = metric.status === 'complete' && metric.auditPassed, seats = metric.seats, byKey = new Map(seats.map(s => [s.key, s]));
  const strands = complete
    ? metric.chains.flatMap(chain => {
        const out = [];
        const max = p.singleFeedMax ?? 1;
        for (let i = 0; i < chain.seatKeys.length; i += max) {
          const keys = chain.seatKeys.slice(i, i + max);
          out.push({
            key: chain.key + ':feed:' + i,
            moduleKeys: keys,
            paths: keys.slice(1).map((key, n) => {
              const a = byKey.get(keys[n]), b = byKey.get(key);
              return [
                { x: a.x, y: a.y },
                { x: b.x, y: b.y },
              ];
            }),
            status: 'needs-data',
            missing: ['ports-and-wire-length-unverified', 'feed-and-voltage-drop-unverified'],
          });
        }
        return out;
      })
    : [];
  const power = assessPower(
      seats.map(s => ({ id: s.key, componentId: s.componentId, voltage: p.voltage, nominalW: p.nominalW, ratedW: null })),
      defaultSource(),
    ),
    ids = Object.fromEntries(intent.modules.map(m => [m.seatKey, m.label]));
  return {
    metric,
    density: null,
    seats,
    strands,
    entries: [],
    power,
    certificates: [],
    annotations: complete ? { ...createAnnotations(snapshot.domains, seats, p.body, strands, [], ids), qualificationNotes: ['Fixed centre-distance chains; not a light-coverage assessment.', 'NONCUT · wiring and electrical installation unverified.'] } : null,
    harness: null,
    issues: [...snapshot.warnings, ...metric.issues, 'electrical-installation-unverified'],
    status: complete ? 'draft' : metric.status === 'capacity-exceeded' ? 'search-exhausted' : 'blocked',
    optics: 'unassessed',
    manufacturing: 'unreviewed',
    candidateCount: metric.proposals,
    operations: metric.operations,
    elapsedMs: metric.elapsedMs,
    policyKey: engineeringDigest({ version: METRIC_CHAIN_POLICY, product: p, depth: snapshot.nominalDepthMm }).slice(0, 20),
    searchPolicy: METRIC_CHAIN_POLICY,
  };
}

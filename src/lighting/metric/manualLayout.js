// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
import { metricProductSnapshot } from './integration.js';
import { canonicalJSON } from '../digest.js';
import { WorkBudget } from '../budget.js';
import { auditAdaptiveBodies } from './adaptiveAudit.js';
export function adoptManualProduct(intent, domains, product, edgeMm, gapMm) {
  if (intent.metric?.version !== 3 || !intent.metric.manualLayout || !intent.modules.length || intent.modules.length > 2048 || domains.length > 128) throw Error('Current manual layout required.');
  if (intent.strands.length) throw Error('Historical strands require explicit Auto replacement before product adoption.');
  if (canonicalJSON(intent.product) !== canonicalJSON(metricProductSnapshot(product))) throw Error('Product proposal does not match current declared settings.');
  const seats = intent.modules.map(m => ({ key: m.seatKey, componentId: m.componentId, x: m.x, y: m.y, angle: m.angle }));
  const budget = new WorkBudget({ maxOperations: 5e6, deadlineMs: Date.now() + 8e3, constructionDeadlineMs: Date.now() + 8e3 });
  if (!domains.length || !domains.every(d => seats.some(s => s.componentId === d.id)) || !auditAdaptiveBodies(domains, seats, product.body, edgeMm, gapMm, budget).valid) throw Error('Product change rejected: manual positions do not fit original body edge/global gap.');
  const snapshot = metricProductSnapshot(product);
  return { ...intent, modules: intent.modules.map(m => ({ ...m, product: structuredClone(snapshot) })), acceptedDigest: null };
}

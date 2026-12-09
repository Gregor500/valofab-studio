// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
import { clearSegment, fits, polygonsOverlap, rectangle } from '../geometry.js';
import { adaptiveBodyLegal, ringDistance } from '../metric/adaptiveAudit.js';
export function auditWirePoses(request, budget) {
  const placement = request.placement ?? { edgeMm: 0, gapMm: 0, policy: 'legacy' };
  if (![placement.edgeMm, placement.gapMm].every(n => Number.isFinite(n) && n >= 0)) throw Error('Invalid LED placement limits.');
  const rings = request.modules.map(m => rectangle(m, m.body));
  for (const [i, m] of request.modules.entries()) {
    budget.tick(request.modules.length);
    const domain = (request.bodyDomains ?? request.domains).find(d => d.id === m.componentId), cable = request.domains.find(d => d.id === m.componentId);
    if (!domain || !cable || !(placement.policy === 'adaptive' ? adaptiveBodyLegal(m, m.body, domain, placement.edgeMm, budget) : fits(m, m.body, domain, placement.edgeMm, budget))) throw Error('invalid-module-pose:' + m.key);
    if (m.componentId === request.entry.componentId && !clearSegment(request.entry.point, request.entry.point, { ...cable, obstacles: [...(cable.obstacles ?? []), rings[i]] }, budget)) throw Error('entry-overlaps-module:' + m.key);
    for (let j = 0; j < i; j++) if (request.modules[j].componentId === m.componentId && (polygonsOverlap(rings[i], rings[j]) || (placement.gapMm > 0 && ringDistance(rings[i], rings[j], budget) + 1e-4 < placement.gapMm))) throw Error('invalid-module-gap:' + m.key);
  }
}

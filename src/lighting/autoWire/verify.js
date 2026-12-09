// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
import { auditWirePoses } from './poses.js';
import { canonicalJSON } from '../digest.js';
import { WorkBudget } from '../budget.js';
import { clearSegment, inside, onBoundary, segmentsCross, rectangle } from '../geometry.js';
import { auditSelectedFeeds, wirePower } from './physical.js';
import { autoWireCurrent } from './search.js';
export function verifyWireResult(request, result, budget = new WorkBudget()) {
  if (!autoWireCurrent(result, request) || !['complete-unverified', 'supplied-data-feasible'].includes(result.status) || result.unassigned.length || !result.strands.length || result.strands.length > 2) throw Error('Wiring result is incomplete or stale.');
  const keys = result.strands.flatMap(s => s.moduleKeys), byKey = new Map(request.modules.map(m => [m.key, m]));
  if (keys.length !== byKey.size || new Set(keys).size !== keys.length || keys.some(k => !byKey.has(k))) throw Error('Wiring coverage changed.');
  auditWirePoses(request, budget);
  const power = wirePower(request);
  if (power.status === 'blocked') throw Error('Wiring source limits failed.');
  if (result.harness) {
    if (result.status === 'supplied-data-feasible' && (power.status !== 'fixture-or-supplied-data-feasible' || !!request.physicalIssues?.length)) throw Error('Wiring source data missing.');
    if (!request.physical || !result.harness || !result.strands.every(s => s.feedId)) throw Error('Wiring physical data missing.');
    const feedIds = result.strands.map(s => s.feedId);
    if (new Set(feedIds).size !== feedIds.length || feedIds.some(id => !request.physical.feeds.some(f => f.id === id))) throw Error('Wiring feed changed.');
    const harness = auditSelectedFeeds(
      request.physical,
      feedIds,
      result.strands.map(s => s.moduleKeys),
      budget,
    );
    if (harness.status !== 'supplied-data-feasible' || canonicalJSON(harness) !== canonicalJSON(result.harness)) throw Error('Wiring physical revalidation failed.');
    const expected = harness.strands.map(s => ({ feedId: s.feedId, sourceApproach: s.sourceApproach.points, moduleKeys: s.moduleIds, paths: s.routes.map(r => r.points), lengthMm: s.sourceApproach.lengthMm + s.routes.reduce((n, r) => n + r.lengthMm, 0) }));
    if (canonicalJSON(expected) !== canonicalJSON(result.strands)) throw Error('Wiring physical witness changed.');
  } else {
    if (result.status === 'supplied-data-feasible') throw Error('Wiring harness missing.');
    if (request.physical && request.physical.modules.length === request.modules.length && request.physical.feeds.length && request.physical.distribution) throw Error('Rated wiring cannot bypass physical validation.');
    for (const strand of result.strands) {
      if (!strand.moduleKeys.length || strand.paths.length !== strand.moduleKeys.length) throw Error('Incomplete wiring strand.');
      let length = 0;
      for (const [index, key] of strand.moduleKeys.entries()) {
        const previous = index ? byKey.get(strand.moduleKeys[index - 1]) : null, to = byKey.get(key);
        const from = previous ?? request.entry.point, componentId = previous?.componentId ?? request.entry.componentId, path = strand.paths[index];
        if (path.length < 2 || path.length > 1000 || path.some(p => ![p.x, p.y].every(Number.isFinite)) || path[0].x !== from.x || path[0].y !== from.y || path.at(-1).x !== to.x || path.at(-1).y !== to.y) throw Error('Wiring endpoints changed.');
        let edgeLength = 0;
        if (componentId !== to.componentId) {
          const permission = request.externalLinks.find(e => e.from === (previous?.key ?? null) && e.to === key);
          if (!permission || canonicalJSON(permission.points) !== canonicalJSON(path)) throw Error('External wiring corridor changed.');
          const blocked = [...request.domains.flatMap(d => [...d.holes, ...(d.obstacles ?? [])]), ...request.modules.filter(m => m.key !== previous?.key && m.key !== key).map(m => rectangle(m, m.body))];
          for (const ring of blocked)
            for (let j = 1; j < path.length; j++) {
              budget.tick(ring.length);
              const a = path[j - 1], b = path[j];
              if (inside(a, ring) || onBoundary(a, ring) || inside(b, ring) || onBoundary(b, ring) || ring.some((p, k) => segmentsCross(a, b, p, ring[(k + 1) % ring.length]))) throw Error('External wiring corridor crosses an obstacle.');
            }
        } else {
          const d = request.domains.find(d => d.id === componentId);
          if (!d) throw Error('Wiring component missing.');
          const domain = { ...d, obstacles: [...(d.obstacles ?? []), ...request.modules.filter(m => m.componentId === componentId && m.key !== previous?.key && m.key !== key).map(m => rectangle(m, m.body))] };
          for (let i = 1; i < path.length; i++) if (!clearSegment(path[i - 1], path[i], domain, budget)) throw Error('Wiring path no longer fits.');
        }
        for (let i = 1; i < path.length; i++) {
          budget.tick();
          edgeLength += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
        }
        if (request.limits.maxLinkMm !== null && edgeLength > request.limits.maxLinkMm + 1e-6) throw Error('Wiring reach limit exceeded.');
        length += edgeLength;
      }
      if (Math.abs(length - strand.lengthMm) > 1e-6) throw Error('Wiring length changed.');
    }
  }
  for (const strand of result.strands) {
    if ((request.limits.maxModulesPerStrand !== null && strand.moduleKeys.length > request.limits.maxModulesPerStrand) || (request.limits.maxStrandMm !== null && strand.lengthMm > request.limits.maxStrandMm + 1e-6)) throw Error('Wiring strand limit exceeded.');
  }
}

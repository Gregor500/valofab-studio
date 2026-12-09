// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
import { PreparedRouting } from './routingContext.js';
import { DomainIndex } from './spatialIndex.js';
import { clearSegment, rectangle } from './geometry.js';
const routeIndexes = new WeakMap();
function indexedClear(d, budget) {
  let cache = routeIndexes.get(budget);
  if (!cache) {
    cache = new Map();
    routeIndexes.set(budget, cache);
  }
  const indexes = [d.outer, ...d.holes, ...(d.obstacles ?? [])].map(r => {
    budget.tick(r.length);
    const key = JSON.stringify(r);
    let index = cache.get(key);
    if (!index) {
      index = new DomainIndex({ id: 'route', outer: r, holes: [] }, budget);
      if (cache.size < 512) cache.set(key, index);
    }
    return index;
  });
  const legal = p =>
    indexes[0].inside(p) &&
    !indexes[0].outerBoundary(p) &&
    !indexes.slice(1).some(i => {
      budget.tick();
      return i.inside(p) || i.outerBoundary(p);
    });
  return (a, b) =>
    a.x === b.x && a.y === b.y
      ? legal(a)
      : legal(a) &&
        legal(b) &&
        !indexes.some(i => {
          budget.tick();
          return i.outerCrosses(a, b);
        }) &&
        legal({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
}
export function routeProposal(a, b, d, budget, oversizedWitness, prepared, optionalStop) {
  const indexed = !!budget && [d.outer, ...d.holes, ...(d.obstacles ?? [])].reduce((n, r) => n + r.length, 0) > 64;
  const clear = prepared?.clear ?? (indexed ? budget.measure('route-index-build', () => indexedClear(d, budget)) : (a, b) => clearSegment(a, b, d, budget));
  if (clear(a, b)) return [a, b];
  if (oversizedWitness?.()) return null;
  if (optionalStop?.()) return null;
  const offsets = [-0.02, 0.02];
  const cornerNodes = [];
  if (prepared) {
    for (const q of prepared.corners()) {
      if (optionalStop?.()) return null;
      cornerNodes.push(q);
      if (cornerNodes.length > 998) return null;
    }
  } else
    for (const p of [...d.outer, ...d.holes.flat(), ...(d.obstacles ?? []).flat()])
      for (const dx of offsets)
        for (const dy of offsets) {
          budget?.tick();
          const q = { x: p.x + dx, y: p.y + dy };
          if (indexed ? clear(q, q) : clearSegment(q, q, d)) {
            cornerNodes.push(q);
            if (cornerNodes.length > 998) return null;
          }
        }
  const nodes = [a, b, ...cornerNodes];
  if (nodes.length > 1000) return null;
  const distance = nodes.map(() => Infinity), previous = nodes.map(() => -1), done = new Set();
  distance[0] = 0;
  for (let k = 0; k < nodes.length; k++) {
    if (optionalStop?.()) return null;
    budget?.tick(nodes.length);
    let u = -1;
    for (let i = 0; i < nodes.length; i++) if (!done.has(i) && (u < 0 || distance[i] < distance[u])) u = i;
    if (u < 0 || !Number.isFinite(distance[u])) break;
    if (u === 1) {
      const path = [];
      for (let j = 1; j >= 0; j = previous[j]) {
        path.unshift(nodes[j]);
        if (j === 0) break;
      }
      return path;
    }
    done.add(u);
    for (let v = 0; v < nodes.length; v++)
      if (!done.has(v) && (optionalStop?.() ? false : clear(nodes[u], nodes[v]))) {
        const alt = distance[u] + Math.hypot(nodes[u].x - nodes[v].x, nodes[u].y - nodes[v].y);
        if (alt < distance[v]) {
          distance[v] = alt;
          previous[v] = u;
        }
      }
  }
  return null;
}
export function proposeStrands(seats, domains, body, budget, preparedModules = false) {
  const strands = [];
  for (const d of [...domains].sort((a, b) => a.id.localeCompare(b.id))) {
    const localSeats = seats.filter(s => s.componentId === d.id);
    const context = body && budget && (preparedModules || [d.outer, ...d.holes, ...(d.obstacles ?? [])].reduce((n, r) => n + r.length, 0) > 64) ? budget.measure('route-context-build', () => new PreparedRouting(d, localSeats, body, budget)) : null;
    let oversized;
    const witness = () => {
      if (context) return context.oversizedWitness();
      if (oversized !== undefined) return oversized;
      if (!body || !budget) return false;
      const full = { ...d, holes: [...d.holes, ...seats.filter(s => s.componentId === d.id).map(s => rectangle(s, body))] }, clear = indexedClear(full, budget);
      let count = 0;
      for (const p of [...d.outer, ...d.holes.flat(), ...(d.obstacles ?? []).flat()])
        for (const dx of [-0.02, 0.02])
          for (const dy of [-0.02, 0.02]) {
            budget.tick();
            const q = { x: p.x + dx, y: p.y + dy };
            if (clear(q, q) && ++count > 998) {
              oversized = true;
              budget.count('routeOversizedWitnesses');
              return true;
            }
          }
      oversized = false;
      return false;
    };
    const remaining = seats.filter(s => s.componentId === d.id).sort((a, b) => a.key.localeCompare(b.key));
    while (remaining.length) {
      const first = remaining.shift(), strand = { key: d.id + ':strand:' + strands.length, moduleKeys: [first.key], paths: [], status: 'needs-data', missing: ['lead-ports', 'cable-envelope-and-bends', 'stock-and-ratings', 'shared-source-and-distribution', 'approved-entry-and-feeder'] };
      let last = first;
      while (remaining.length) {
        let best = -1, path = null, cost = Infinity;
        for (const i of remaining.map((_, i) => i).sort((a, b) => Math.hypot(last.x - remaining[a].x, last.y - remaining[a].y) - Math.hypot(last.x - remaining[b].x, last.y - remaining[b].y) || remaining[a].key.localeCompare(remaining[b].key))) {
          budget?.tick();
          if (Math.hypot(last.x - remaining[i].x, last.y - remaining[i].y) >= cost) continue;
          const routeDomain = context ? d : body ? { ...d, holes: [...d.holes, ...seats.filter(s => s.componentId === d.id && s.key !== last.key && s.key !== remaining[i].key).map(s => rectangle(s, body))] } : d;
          const routeStart = budget?.operations ?? 0;
          const candidate = routeProposal(
            last,
            remaining[i],
            routeDomain,
            budget,
            context ? undefined : witness,
            context ? { clear: (a, b) => context.clear(a, b, [last.key, remaining[i].key]), corners: () => context.corners([last.key, remaining[i].key]) } : undefined,
            preparedModules && budget ? () => budget.operations - routeStart > 4000 || budget.operations > budget.limits.maxOperations - 100000 : undefined,
          );
          if (!candidate) continue;
          const length = candidate.slice(1).reduce((sum, p, j) => sum + Math.hypot(p.x - candidate[j].x, p.y - candidate[j].y), 0);
          if (length < cost) {
            best = i;
            path = candidate;
            cost = length;
          }
        }
        if (best < 0 || !path) break;
        last = remaining.splice(best, 1)[0];
        strand.moduleKeys.push(last.key);
        strand.paths.push(path);
      }
      strands.push(strand);
    }
  }
  return strands;
}

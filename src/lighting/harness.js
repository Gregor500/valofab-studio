// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
import { offsetPolygon } from './offset.js';
import { inside } from './geometry.js';
import { rectangle } from './geometry.js';
import { routeProposal } from './routing.js';
import { filletRoute, sweptRouteClear, sweptRoutesOverlap } from './cableGeometry.js';
import { allocateStock, validateStock } from './stock.js';
import { WorkBudget } from './budget.js';
const shift = (p, bend) => ({ x: p.point.x + p.outward.x * (p.straightExitMm + 2 * bend), y: p.point.y + p.outward.y * (p.straightExitMm + 2 * bend) });
function validatePort(p) {
  if (!p.authority || p.polarity !== 'paired-plus-return' || !p.connector || ![p.point.x, p.point.y, p.outward.x, p.outward.y, p.z, p.straightExitMm, p.currentA].every(Number.isFinite) || p.currentA <= 0 || p.straightExitMm < 0 || Math.abs(Math.hypot(p.outward.x, p.outward.y) - 1) > 1e-6)
    throw new Error('invalid-rated-port');
}
export function physicalRoute(from, to, domain, modules, radius, bend, budget) {
  if (from.connector !== to.connector || from.z !== to.z) return null;
  const obstacles = modules.map(m => rectangle(m.seat, m.body));
  const buffer = radius + bend + 0.02;
  const positive = ring => {
    const area = ring.reduce((n, p, i) => n + p.x * ring[(i + 1) % ring.length].y - ring[(i + 1) % ring.length].x * p.y, 0);
    return area < 0 ? [...ring].reverse() : ring;
  };
  budget.tick(domain.outer.length + obstacles.length * 4);
  const outers = offsetPolygon({ points: positive(domain.outer) }, -buffer);
  const blocked = [...domain.holes, ...(domain.obstacles ?? []), ...obstacles].flatMap(points => offsetPolygon({ points: positive(points) }, buffer).map(p => p.points));
  const a = shift(from, bend), b = shift(to, bend);
  const outer = outers.find(p => inside(a, p.points) && inside(b, p.points));
  if (!outer) return null;
  const routingDomain = { id: domain.id, outer: outer.points, holes: [], obstacles: blocked };
  const middle = routeProposal(a, b, routingDomain, budget);
  if (!middle) return null;
  const path = [from.point, ...middle, to.point].filter((p, i, a) => i === 0 || Math.hypot(p.x - a[i - 1].x, p.y - a[i - 1].y) > 0.00001);
  let route;
  try {
    route = filletRoute(path, bend, budget);
  } catch (error) {
    if (error instanceof Error && ['blocked-bend', 'adjacent-bend-setbacks', 'short-cable-segment'].includes(error.message)) return null;
    throw error;
  }
  const firstTangent = route.arcs[0]?.start ?? to.point;
  const lastTangent = route.arcs.at(-1)?.end ?? from.point;
  const straightAligned = (p, t) => {
    const dx = t.x - p.point.x, dy = t.y - p.point.y, len = Math.hypot(dx, dy);
    return len > 1e-8 && (dx * p.outward.x + dy * p.outward.y) / len >= 1 - 1e-5;
  };
  if (!straightAligned(from, firstTangent) || !straightAligned(to, lastTangent)) return null;
  if (Math.hypot(firstTangent.x - from.point.x, firstTangent.y - from.point.y) + 0.00001 < from.straightExitMm || Math.hypot(lastTangent.x - to.point.x, lastTangent.y - to.point.y) + 0.00001 < to.straightExitMm) return null;
  return sweptRouteClear(route, domain, radius, obstacles, budget) ? route : null;
}
export function planHarness(input) {
  const budget = input.budget ?? new WorkBudget(), issues = [], strands = [];
  validateStock(input.stock);
  if (new Set(input.modules.map(m => m.id)).size !== input.modules.length) throw new Error('duplicate-module');
  if (new Set(input.feeds.map(f => f.id)).size !== input.feeds.length) throw new Error('duplicate-feed');
  if (![input.cableRadiusMm, input.bendRadiusMm].every(n => Number.isFinite(n) && n > 0)) throw new Error('invalid-cable-envelope');
  for (const m of input.modules) {
    validatePort(m.input);
    validatePort(m.output);
    if (![m.voltage, m.ratedCurrentA].every(n => Number.isFinite(n) && n > 0)) throw new Error('invalid-rated-load');
  }
  if (new Set(input.modules.map(m => m.voltage)).size > 1) return { strands, status: 'blocked', issues: ['mixed-voltage'] };
  for (const f of input.feeds) {
    validatePort(f.port);
    if (!f.authority || ![f.maxCurrentA, f.maxModules, f.maxLengthMm, f.maxDropV].every(n => Number.isFinite(n) && n > 0) || !Number.isInteger(f.maxModules) || !Number.isFinite(f.sourceLoopOhm) || f.sourceLoopOhm < 0) throw new Error('invalid-distribution-feed');
  }
  if (input.strandCount !== undefined && (!Number.isInteger(input.strandCount) || input.strandCount < 1)) throw new Error('invalid-strand-count');
  if (!input.distribution || !input.distribution.authority) return { strands, status: 'needs-data', issues: ['needs-shared-distribution-rating'] };
  if (
    !Number.isFinite(input.distribution.sharedLoopOhm) ||
    input.distribution.sharedLoopOhm < 0 ||
    !Number.isFinite(input.distribution.ratedCurrentA) ||
    input.distribution.ratedCurrentA <= 0 ||
    new Set(input.distribution.portIds).size !== input.distribution.portIds.length ||
    input.distribution.portIds.some(id => !input.feeds.some(f => f.id === id))
  )
    throw new Error('invalid-shared-distribution');
  if (input.modules.reduce((n, m) => n + m.ratedCurrentA, 0) > input.distribution.ratedCurrentA) return { strands, status: 'blocked', issues: ['shared-distribution-overload'] };
  const remaining = new Map(input.modules.map(m => [m.id, m])), used = new Set();
  const locked = input.lockedOrders ?? [];
  if (new Set(locked.flat()).size !== locked.flat().length || locked.flat().some(id => !remaining.has(id))) throw new Error('invalid-locked-order');
  for (const feed of [...input.feeds].filter(f => input.distribution.portIds.includes(f.id)).sort((a, b) => a.id.localeCompare(b.id))) {
    budget.tick();
    if (!remaining.size) break;
    if (input.strandCount !== undefined && strands.length >= input.strandCount) break;
    const domain = input.domains.find(d => d.id === feed.domainId);
    if (!domain) {
      issues.push('needs-corridor:' + feed.id);
      continue;
    }
    if (!feed.entryApproved || feed.sourceApproach === null) {
      issues.push('needs-approved-entry-and-source-approach:' + feed.id);
      continue;
    }
    const endpoint = feed.sourceApproach.at(-1);
    if (Math.hypot(endpoint.x - feed.port.point.x, endpoint.y - feed.port.point.y) > 1e-5) {
      issues.push('blocked-disconnected-source-approach:' + feed.id);
      continue;
    }
    let sourceApproach;
    try {
      sourceApproach = filletRoute(feed.sourceApproach, input.bendRadiusMm, budget);
    } catch (e) {
      if (e instanceof Error && ['invalid-cable-path', 'short-cable-segment', 'blocked-bend', 'adjacent-bend-setbacks'].includes(e.message)) {
        issues.push('blocked-source-approach-geometry:' + feed.id);
        continue;
      }
      throw e;
    }
    if (
      !sweptRouteClear(
        sourceApproach,
        domain,
        input.cableRadiusMm,
        input.modules.map(m => rectangle(m.seat, m.body)),
        budget,
      )
    ) {
      issues.push('source-approach-no-path:' + feed.id);
      continue;
    }
    const previous = sourceApproach.arcs.at(-1)?.end ?? feed.sourceApproach[0], vx = endpoint.x - previous.x, vy = endpoint.y - previous.y, len = Math.hypot(vx, vy);
    if (len <= 1e-8 || len + 1e-5 < feed.port.straightExitMm || (vx * feed.port.outward.x + vy * feed.port.outward.y) / len < 1 - 1e-5) {
      issues.push('blocked-source-approach-direction:' + feed.id);
      continue;
    }
    const sourceUsed = new Set(used), sourceStockUse = allocateStock('source:' + feed.id, sourceApproach.lengthMm, null, Math.min(feed.maxCurrentA, feed.port.currentA), feed.port.connector, input.stock, sourceUsed);
    if (!sourceStockUse || sourceStockUse.requiresSlackGeometry) {
      issues.push('needs-rated-source-feeder-stock:' + feed.id);
      continue;
    }
    for (const id of sourceUsed) used.add(id);
    const strand = { id: 'strand:' + feed.id, feedId: feed.id, moduleIds: [], routes: [], sourceApproach, sourceStockUse, stockUses: [], ratedCurrentA: 0, voltageDropV: 0 };
    const lock = locked[strands.length];
    let lastPort = feed.port, length = sourceApproach.lengthMm;
    while (remaining.size && strand.moduleIds.length < feed.maxModules) {
      budget.tick();
      const pool = lock
        ? [remaining.get(lock[strand.moduleIds.length])].filter(Boolean)
        : [...remaining.values()].filter(m => m.seat.componentId === domain.id).sort((a, b) => Math.hypot(lastPort.point.x - a.input.point.x, lastPort.point.y - a.input.point.y) - Math.hypot(lastPort.point.x - b.input.point.x, lastPort.point.y - b.input.point.y) || a.id.localeCompare(b.id));
      let chosen = null, best = null;
      for (const m of pool) {
        if (best && Math.hypot(lastPort.point.x - m.input.point.x, lastPort.point.y - m.input.point.y) >= best.lengthMm) continue;
        if (m.seat.componentId !== domain.id || strand.ratedCurrentA + m.ratedCurrentA > Math.min(feed.maxCurrentA, feed.port.currentA)) continue;
        const route = physicalRoute(lastPort, m.input, domain, input.modules, input.cableRadiusMm, input.bendRadiusMm, budget);
        if (route && length + route.lengthMm <= feed.maxLengthMm && (!best || route.lengthMm < best.lengthMm)) {
          chosen = m;
          best = route;
        }
      }
      if (!chosen || !best) break;
      const current = strand.ratedCurrentA + chosen.ratedCurrentA;
      if (lastPort.currentA < current || chosen.input.currentA < current) break;
      const nextUsed = new Set(used),
        use = allocateStock(
          strand.id + ':edge:' + strand.moduleIds.length,
          best.lengthMm,
          strand.moduleIds.length ? Math.hypot(input.modules.find(m => m.id === strand.moduleIds.at(-1)).seat.x - chosen.seat.x, input.modules.find(m => m.id === strand.moduleIds.at(-1)).seat.y - chosen.seat.y) : null,
          current,
          lastPort.connector,
          input.stock,
          nextUsed,
        );
      if (use?.requiresSlackGeometry) {
        issues.push('needs-factory-slack-geometry:' + chosen.id);
        break;
      }
      if (!use) {
        issues.push('extension-or-stock-needed:' + chosen.id);
        break;
      }
      const loads = [...strand.moduleIds.map(id => input.modules.find(m => m.id === id).ratedCurrentA), chosen.ratedCurrentA];
      const uses = [...strand.stockUses, use];
      let drop = input.distribution.sharedLoopOhm * input.modules.reduce((n, m) => n + m.ratedCurrentA, 0) + (feed.sourceLoopOhm + sourceStockUse.loopOhm) * loads.reduce((a, b) => a + b, 0);
      for (let i = 0; i < uses.length; i++) {
        const downstream = loads.slice(i).reduce((a, b) => a + b, 0);
        const rated = input.stock.find(s => s.id === uses[i].stockId);
        if (downstream > rated.currentA) {
          drop = Infinity;
          break;
        }
        drop += uses[i].loopOhm * downstream;
      }
      if (drop > feed.maxDropV) {
        issues.push('voltage-drop:' + chosen.id);
        break;
      }
      for (const id of nextUsed) used.add(id);
      strand.moduleIds.push(chosen.id);
      strand.routes.push(best);
      strand.stockUses.push(use);
      strand.ratedCurrentA = current;
      strand.voltageDropV = drop;
      length += best.lengthMm;
      remaining.delete(chosen.id);
      lastPort = chosen.output;
    }
    if (lock && strand.moduleIds.length !== lock.length) issues.push('blocked-locked-order:' + strand.id);
    if (strand.moduleIds.length) strands.push(strand);
  }
  if (remaining.size) issues.push('search-exhausted-unassigned:' + remaining.size);
  if (input.strandCount !== undefined && strands.length !== input.strandCount) issues.push('blocked-strand-count');
  for (const strand of strands) {
    const modules = strand.moduleIds.map(id => input.modules.find(m => m.id === id));
    for (let i = 0; i < modules.length; i++) {
      budget.tick(modules.length, true);
      const downstream = modules.slice(i).reduce((n, m) => n + m.ratedCurrentA, 0);
      strand.stockUses[i].currentA = downstream;
      if (downstream > modules[i].input.currentA || downstream - modules[i].ratedCurrentA > modules[i].output.currentA) issues.push('module-bus-overload:' + modules[i].id);
    }
    for (let i = 0; i < strand.routes.length; i++)
      for (let j = i + 1; j < strand.routes.length; j++) {
        budget.tick(strand.routes[i].points.length + strand.routes[j].points.length, true);
        if (sweptRoutesOverlap(strand.routes[i], strand.routes[j], input.cableRadiusMm)) issues.push('same-strand-cable-occupancy');
      }
  }
  for (const strand of strands) {
    for (const [i, route] of strand.routes.entries()) if (sweptRoutesOverlap(strand.sourceApproach, route, input.cableRadiusMm, i === 0 ? input.feeds.find(f => f.id === strand.feedId).port.point : undefined)) issues.push('source-approach-strand-crossing');
  }
  for (let i = 0; i < strands.length; i++)
    for (let j = i + 1; j < strands.length; j++) {
      const a = input.feeds.find(f => f.id === strands[i].feedId), b = input.feeds.find(f => f.id === strands[j].feedId);
      if (a.port.z !== b.port.z) {
        const la = input.layers?.find(l => l.z === a.port.z), lb = input.layers?.find(l => l.z === b.port.z);
        if (!la?.authority || !lb?.authority || Math.abs(a.port.z - b.port.z) <= 2 * input.cableRadiusMm + 0.02 || la.clearanceMm < 2 * input.cableRadiusMm || lb.clearanceMm < 2 * input.cableRadiusMm) issues.push('needs-reviewed-layer-separation');
        continue;
      }
      for (const ra of [strands[i].sourceApproach, ...strands[i].routes])
        for (const rb of [strands[j].sourceApproach, ...strands[j].routes]) {
          budget.tick(ra.points.length + rb.points.length, true);
          if (sweptRoutesOverlap(ra, rb, input.cableRadiusMm)) issues.push('same-z-cable-crossing');
        }
    }
  return { strands, status: issues.length ? 'blocked' : 'supplied-data-feasible', issues: [...new Set(issues)] };
}

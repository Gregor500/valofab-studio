// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
import { WorkBudget, BudgetExhausted } from '../budget.js';
import { validateDomain, fits, rectangle, polygonsOverlap, clearSegment, distanceSegment } from '../geometry.js';
import { DomainIndex } from '../spatialIndex.js';
import { engineeringDigest } from '../digest.js';
import { auditMetricChains } from './chainAudit.js';
import { CHAIN_LIMITS, CHAIN_EPS, METRIC_CHAIN_POLICY } from './chainPolicy.js';
const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const normal = a => ((a % 360) + 360) % 360;
function edges(d) {
  return [d.outer, ...d.holes]
    .flatMap(r =>
      r.map((a, i) => {
        const b = r[(i + 1) % r.length];
        return a.x < b.x || (a.x === b.x && a.y < b.y) ? { a, b } : { a: b, b: a };
      }),
    )
    .sort((a, b) => a.a.x - b.a.x || a.a.y - b.a.y || a.b.x - b.b.x || a.b.y - b.b.y);
}
function tangents(p, es, budget) {
  budget.tick(Math.ceil(es.length * Math.log2(Math.max(2, es.length))));
  return es
    .map(e => ({ ...e, distance: distanceSegment(p, e.a, e.b), angle: normal((Math.atan2(e.b.y - e.a.y, e.b.x - e.a.x) * 180) / Math.PI) }))
    .sort((a, b) => a.distance - b.distance || a.angle - b.angle || a.a.x - b.a.x || a.a.y - b.a.y)
    .slice(0, 8)
    .map(e => e.angle);
}
function* seeds(domain, d, es) {
  const xs = domain.outer.map(p => p.x), ys = domain.outer.map(p => p.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), r = d / 2;
  yield { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
  for (const x of [x0 + r, x1 - r]) for (const y of [y0 + r, y1 - r]) yield { x, y };
  for (const [px, py] of [
    [0, 0],
    [d / 4, 0],
    [0, d / 4],
    [d / 4, d / 4],
  ]) {
    for (let y = y0 + r + py; y <= y1 - r + CHAIN_EPS; y += r) {
      for (let x = x0 + r + px; x <= x1 - r + CHAIN_EPS; x += r) yield { x, y };
      yield { x: x1 - r, y };
    }
    for (let x = x0 + r + px; x <= x1 - r + CHAIN_EPS; x += r) yield { x, y: y1 - r };
  }
  for (const e of es) {
    const dx = e.b.x - e.a.x, dy = e.b.y - e.a.y, l = Math.hypot(dx, dy);
    if (!l) continue;
    for (const t of [0, 0.5, 1]) for (const sign of [-1, 1]) yield { x: e.a.x + t * dx - ((sign * dy) / l) * r, y: e.a.y + t * dy + ((sign * dx) / l) * r };
  }
}
export function placeMetric(input) {
  const start = performance.now(),
    remaining = Math.min(8000, input.remainingMs ?? 8000),
    now = Date.now(),
    end = now + Math.max(0, remaining),
    budget = new WorkBudget({ maxOperations: CHAIN_LIMITS.operations, deadlineMs: end, constructionDeadlineMs: Math.min(now + CHAIN_LIMITS.constructionMs, end - CHAIN_LIMITS.auditMs) });
  const result = { version: METRIC_CHAIN_POLICY, status: 'unresolved', seats: [], chains: [], centreDistanceMm: input.centreDistanceMm, components: [], issues: [], operations: 0, proposals: 0, elapsedMs: 0, auditPassed: false };
  try {
    const d = input.centreDistanceMm;
    if (!Number.isFinite(d) || d <= 0 || ![input.product.body.length, input.product.body.width, input.product.body.height].every(v => Number.isFinite(v) && v > 0)) throw Error('needs-data: invalid module metrics');
    const domains = [...input.domains].sort((a, b) => compare(a.id, b.id)), vertices = domains.reduce((n, c) => n + [c.outer, ...c.holes, ...(c.obstacles ?? [])].reduce((m, r) => m + r.length, 0), 0);
    if (domains.length > CHAIN_LIMITS.components || vertices > CHAIN_LIMITS.vertices) throw Error('capacity-exceeded');
    if (new Set(domains.map(c => c.id)).size !== domains.length || !domains.length) throw Error('needs-data: invalid components');
    for (const domain of domains) validateDomain(domain, budget);
    const hash = new Map(), bodyMap = new Map();
    const cell = (x, y) => Math.floor(x / d) + ':' + Math.floor(y / d);
    const near = p => {
      const x = Math.floor(p.x / d), y = Math.floor(p.y / d), out = [];
      const radius = Math.max(1, Math.ceil(Math.hypot(input.product.body.length, input.product.body.width) / d));
      for (let i = -radius; i <= radius; i++)
        for (let j = -radius; j <= radius; j++) {
          budget.tick();
          out.push(...(hash.get(x + i + ':' + (y + j)) ?? []));
        }
      return out;
    };
    const accept = s => {
      if (result.seats.length >= CHAIN_LIMITS.seats) throw Error('capacity-exceeded');
      result.seats.push(s);
      bodyMap.set(s.key, rectangle(s, input.product.body));
      const k = cell(s.x, s.y);
      hash.set(k, [...(hash.get(k) ?? []), s]);
    };
    for (const domain of domains) {
      const index = new DomainIndex(domain, budget),
        es = edges(domain),
        seen = new Set(),
        keyBase =
          METRIC_CHAIN_POLICY + ':' + engineeringDigest({ domain: { id: domain.id, edges: es, obstacles: (domain.obstacles ?? []).map(r => edges({ id: 'obstacle', outer: r, holes: [] })).sort((a, b) => compare(JSON.stringify(a), JSON.stringify(b))) }, body: input.product.body, d }).slice(0, 16);
      let serial = 0;
      const proposal = (p, preferred, from) => {
        budget.tick();
        if (++result.proposals > CHAIN_LIMITS.proposals) throw Error('capacity-exceeded');
        const neighbours = near(p);
        if (neighbours.some(s => (budget.tick(), Math.hypot(s.x - p.x, s.y - p.y) + CHAIN_EPS < d))) return null;
        if (!index.inside(p)) return null;
        const stack = [...index.roots], radius = d / 2 - CHAIN_EPS;
        let boundaryConflict = false;
        while (stack.length && !boundaryConflict) {
          budget.tick();
          const node = stack.pop();
          if (node.x1 < p.x - radius || node.x0 > p.x + radius || node.y1 < p.y - radius || node.y0 > p.y + radius) continue;
          if (node.edges) {
            for (const e of node.edges) {
              budget.tick();
              if (distanceSegment(p, e.a, e.b) < radius) {
                boundaryConflict = true;
                break;
              }
            }
          } else {
            stack.push(node.left, node.right);
          }
        }
        if (boundaryConflict) return null;
        if (from && !clearSegment(from, p, domain, budget)) return null;
        const angles = [preferred, 0, 90, ...tangents(p, es, budget)]
          .map(a => normal(a) % 180)
          .filter((a, i, all) => all.findIndex(b => Math.abs(a - b) < 1e-8) === i)
          .slice(0, 16);
        for (const angle of angles) {
          const seat = { ...p, key: keyBase + ':' + serial, componentId: domain.id, angle }, body = rectangle(seat, input.product.body);
          if (!fits(seat, input.product.body, domain, 0, budget)) continue;
          if (neighbours.some(s => (budget.tick(16), polygonsOverlap(body, bodyMap.get(s.key))))) continue;
          serial++;
          return seat;
        }
        return null;
      };
      budget.tick(Math.ceil(es.length * Math.log2(Math.max(2, es.length))));
      for (const p of seeds(domain, d, es)) {
        budget.tick();
        const dedup = Math.round(p.x * 100000) + ':' + Math.round(p.y * 100000);
        if (seen.has(dedup)) continue;
        seen.add(dedup);
        const seed = proposal(p, 0);
        if (!seed) continue;
        accept(seed);
        const ordered = [seed];
        let headOpen = true, tailOpen = true, headHeading = 180, tailHeading = 0;
        while (headOpen || tailOpen) {
          for (const side of ['tail', 'head']) {
            if (side === 'tail' ? !tailOpen : !headOpen) continue;
            const from = side === 'tail' ? ordered[ordered.length - 1] : ordered[0], heading = side === 'tail' ? tailHeading : headHeading, angles = [heading];
            for (let turn = 15; turn < 180; turn += 15) angles.push(heading + turn, heading - turn);
            angles.push(heading + 180);
            for (const tangent of tangents(from, es, budget)) angles.push(tangent, tangent + 180);
            const unique = angles.map(normal).filter((a, i, all) => all.findIndex(b => Math.abs(a - b) < 1e-8) === i);
            let next = null, used = heading;
            for (const angle of unique) {
              const a = (angle * Math.PI) / 180;
              next = proposal({ x: from.x + d * Math.cos(a), y: from.y + d * Math.sin(a) }, angle, from);
              if (next) {
                used = angle;
                break;
              }
            }
            if (!next) {
              if (side === 'tail') tailOpen = false;
              else headOpen = false;
              continue;
            }
            accept(next);
            if (side === 'tail') {
              ordered.push(next);
              tailHeading = used;
            } else {
              ordered.unshift(next);
              headHeading = used;
            }
          }
        }
        result.chains.push({ key: keyBase + ':chain:' + result.chains.length, componentId: domain.id, seatKeys: ordered.map(s => s.key) });
      }
      const count = result.seats.filter(s => s.componentId === domain.id).length, chainCount = result.chains.filter(c => c.componentId === domain.id).length;
      result.components.push({ componentId: domain.id, count, chainCount, state: count ? 'populated' : 'no-fit-found', ...(!count ? { reason: 'No LED fit found for ' + domain.id + ' at ' + d + ' mm spacing / ' + d / 2 + ' mm edge clearance.' } : {}) });
    }
    const auditBudget = new WorkBudget({ maxOperations: CHAIN_LIMITS.operations - budget.operations, deadlineMs: Math.min(end, Date.now() + CHAIN_LIMITS.auditMs), constructionDeadlineMs: Math.min(end, Date.now() + CHAIN_LIMITS.auditMs) });
    try {
      const audit = auditMetricChains(input, result.seats, result.chains, auditBudget, true);
      result.auditPassed = audit.valid;
      result.issues.push(...audit.issues);
    } finally {
      budget.operations += auditBudget.operations;
    }
    result.status = result.auditPassed && result.components.every(c => c.count > 0) ? 'complete' : 'unresolved';
    result.issues.push(...result.components.flatMap(c => (c.reason ? [c.reason] : [])));
    if (result.status === 'complete') result.issues.push('Narrow areas may remain unpopulated; spacing is not reduced.');
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    result.status = error instanceof BudgetExhausted || message === 'capacity-exceeded' ? 'capacity-exceeded' : message.startsWith('needs-data') ? 'needs-data' : 'unresolved';
    result.auditPassed = false;
    result.issues = [result.status === 'capacity-exceeded' ? 'Layout search limit reached; no replacement applied.' : message];
  } finally {
    result.operations = budget.operations;
    result.elapsedMs = performance.now() - start;
  }
  return result;
}

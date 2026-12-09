// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
import { fits, compileOriginalFits, rectangle, polygonsOverlap, distanceSegment, segmentsCross } from '../geometry.js';
export const ADAPTIVE_DISTANCE_EPS = 1e-4;
export function segmentDistance(a, b, c, d) {
  return segmentsCross(a, b, c, d) ? 0 : Math.min(distanceSegment(a, c, d), distanceSegment(b, c, d), distanceSegment(c, a, b), distanceSegment(d, a, b));
}
export function ringDistance(a, b, budget) {
  let min = Infinity;
  for (let i = 0; i < a.length; i++)
    for (let j = 0; j < b.length; j++) {
      budget?.tick();
      min = Math.min(min, segmentDistance(a[i], a[(i + 1) % a.length], b[j], b[(j + 1) % b.length]));
    }
  return min;
}
export function adaptiveBodyLegal(seat, body, domain, edgeMm, budget) {
  return bodyLegalOriginal(seat, body, domain, edgeMm, budget);
}
function bodyLegalOriginal(seat, body, domain, edgeMm, budget, originalFits = fits) {
  if (seat.body && (seat.body.length !== body.length || seat.body.width !== body.width)) return false;
  if (!Number.isFinite(edgeMm) || edgeMm < 0 || !originalFits(seat, body, domain, 0, budget)) return false;
  return adaptiveEdgeClearanceLegal(seat, body, domain, edgeMm, budget);
}

export function adaptivePairLegal(a, b, body, gapMm, budget) {
  if (!Number.isFinite(gapMm) || gapMm < 0) return false;
  const ra = rectangle(a, body), rb = rectangle(b, body);
  const bounds = r => ({ x0: Math.min(...r.map(p => p.x)), x1: Math.max(...r.map(p => p.x)), y0: Math.min(...r.map(p => p.y)), y1: Math.max(...r.map(p => p.y)) });
  const aa = bounds(ra), bb = bounds(rb);
  budget?.tick();
  if (Math.hypot(Math.max(0, aa.x0 - bb.x1, bb.x0 - aa.x1), Math.max(0, aa.y0 - bb.y1, bb.y0 - aa.y1)) > gapMm + ADAPTIVE_DISTANCE_EPS) return true;
  budget?.tick(16);
  return !polygonsOverlap(ra, rb) && ringDistance(ra, rb, budget) + ADAPTIVE_DISTANCE_EPS >= gapMm;
}
export function auditAdaptiveBodies(domains, seats, body, edgeMm, gapMm, budget) {
  if (![body.length, body.width, edgeMm, gapMm].every(Number.isFinite) || body.length <= 0 || body.width <= 0 || edgeMm < 0 || gapMm < 0) return { valid: false, issues: ['invalid adaptive dimensions'] };
  const issues = [], byId = new Map(domains.map(d => [d.id, d])), keys = new Set();
  if (byId.size !== domains.length) issues.push('duplicate component identity');
  for (const seat of seats) {
    const d = byId.get(seat.componentId);
    if (keys.has(seat.key)) issues.push('duplicate seat identity');
    keys.add(seat.key);
    if (!d || !adaptiveBodyLegal(seat, body, d, edgeMm, budget)) issues.push('body edge/containment failed: ' + seat.key);
  }
  for (let i = 0; i < seats.length; i++) for (let j = i + 1; j < seats.length; j++) if (!adaptivePairLegal(seats[i], seats[j], body, gapMm, budget)) issues.push('body gap failed: ' + seats[i].key + ' / ' + seats[j].key);
  return { valid: issues.length === 0, issues };
}

export function compileOriginalBodyLegal(domain, body, edgeMm, budget) {
  const originalFits = compileOriginalFits(domain, budget);
  return (seat, work) => bodyLegalOriginal(seat, body, domain, edgeMm, work, originalFits);
}
export function adaptiveEdgeClearanceLegal(seat, body, domain, edgeMm, budget) {
  if (!Number.isFinite(edgeMm) || edgeMm < 0) return false;
  const r = rectangle(seat, body);
  const x0 = Math.min(...r.map(p => p.x)) - edgeMm, x1 = Math.max(...r.map(p => p.x)) + edgeMm, y0 = Math.min(...r.map(p => p.y)) - edgeMm, y1 = Math.max(...r.map(p => p.y)) + edgeMm;
  for (const boundary of [domain.outer, ...domain.holes, ...(domain.obstacles ?? [])]) {
    for (let j = 0; j < boundary.length; j++) {
      const a = boundary[j], b = boundary[(j + 1) % boundary.length];
      budget?.tick();
      if (Math.max(a.x, b.x) < x0 || Math.min(a.x, b.x) > x1 || Math.max(a.y, b.y) < y0 || Math.min(a.y, b.y) > y1) continue;
      for (let i = 0; i < r.length; i++) {
        budget?.tick();
        if (segmentDistance(r[i], r[(i + 1) % r.length], a, b) + ADAPTIVE_DISTANCE_EPS < edgeMm) return false;
      }
    }
  }
  return true;
}

// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
import ClipperLib from 'clipper-lib';
import { DomainIndex, ringBounds } from './spatialIndex.js';
export const EPS = 0.01, SCALE = 100000;
const cross = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
const path = r => r.map(p => ({ X: Math.round(p.x * SCALE), Y: Math.round(p.y * SCALE) }));
export function distanceSegment(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}
export function onBoundary(p, r, eps = EPS) {
  return r.some((a, i) => distanceSegment(p, a, r[(i + 1) % r.length]) <= eps);
}
export function inside(p, ring) {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
}
export function segmentsCross(a, b, c, d) {
  const abC = cross(a, b, c), abD = cross(a, b, d), cdA = cross(c, d, a), cdB = cross(c, d, b);
  if (abC * abD < 0 && cdA * cdB < 0) return true;
  return distanceSegment(a, c, d) < 1e-8 || distanceSegment(b, c, d) < 1e-8 || distanceSegment(c, a, b) < 1e-8 || distanceSegment(d, a, b) < 1e-8;
}
export function rectangle(s, b, reserve = 0) {
  b = s.body ?? b;
  const a = (s.angle * Math.PI) / 180, c = Math.cos(a), n = Math.sin(a);
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([x, y]) => ({ x: s.x + x * (b.length / 2 + reserve) * c - y * (b.width / 2 + reserve) * n, y: s.y + x * (b.length / 2 + reserve) * n + y * (b.width / 2 + reserve) * c }));
}
export function polygonsOverlap(a, b) {
  let ax0 = Infinity, ay0 = Infinity, ax1 = -Infinity, ay1 = -Infinity, bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
  for (const p of a) {
    ax0 = Math.min(ax0, p.x);
    ay0 = Math.min(ay0, p.y);
    ax1 = Math.max(ax1, p.x);
    ay1 = Math.max(ay1, p.y);
  }
  for (const p of b) {
    bx0 = Math.min(bx0, p.x);
    by0 = Math.min(by0, p.y);
    bx1 = Math.max(bx1, p.x);
    by1 = Math.max(by1, p.y);
  }
  if (ax1 <= bx0 + 1e-8 || bx1 <= ax0 + 1e-8 || ay1 <= by0 + 1e-8 || by1 <= ay0 + 1e-8) return false;
  const convex = r => {
    let sign = 0;
    for (let i = 0; i < r.length; i++) {
      const n = cross(r[i], r[(i + 1) % r.length], r[(i + 2) % r.length]);
      if (Math.abs(n) < 1e-10) continue;
      const s = Math.sign(n);
      if (sign && s !== sign) return false;
      sign = s;
    }
    return !!sign;
  };
  if (convex(a) && convex(b)) {
    for (const r of [a, b])
      for (let i = 0; i < r.length; i++) {
        const q = r[(i + 1) % r.length], dx = q.y - r[i].y, dy = r[i].x - q.x;
        const pa = a.map(p => p.x * dx + p.y * dy), pb = b.map(p => p.x * dx + p.y * dy);
        if (Math.max(...pa) <= Math.min(...pb) + 1e-8 || Math.max(...pb) <= Math.min(...pa) + 1e-8) return false;
      }
    return true;
  }
  const c = new ClipperLib.Clipper();
  c.AddPath(path(a), ClipperLib.PolyType.ptSubject, true);
  c.AddPath(path(b), ClipperLib.PolyType.ptClip, true);
  const out = new ClipperLib.Paths();
  c.Execute(ClipperLib.ClipType.ctIntersection, out, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero);
  return out.some(r => Math.abs(ClipperLib.Clipper.Area(r)) > 0);
}
const convexCache = new WeakMap();
function convexOrientation(d) {
  const cached = convexCache.get(d);
  if (cached !== undefined) return cached;
  let sign = 0;
  for (let i = 0; i < d.outer.length; i++) {
    const value = cross(d.outer[i], d.outer[(i + 1) % d.outer.length], d.outer[(i + 2) % d.outer.length]);
    if (Math.abs(value) < 1e-10) continue;
    const next = Math.sign(value);
    if (sign && next !== sign) {
      convexCache.set(d, 0);
      return 0;
    }
    sign = next;
  }
  convexCache.set(d, sign);
  return sign;
}
export function fits(s, b, d, reserve = 2, budget) {
  return fitsOriginalRepresentation(s, b, d, reserve, budget);
}

function fitsOriginalRepresentation(s, b, d, reserve, budget, originalPath) {
  b = s.body ?? b;
  if (![s.x, s.y, s.angle, b.length, b.width, reserve].every(Number.isFinite) || b.length <= 0 || b.width <= 0 || reserve < 0) return false;
  budget?.tick(d.outer.length + [...d.holes, ...(d.obstacles ?? [])].reduce((n, h) => n + h.length, 0) + 4);
  const r = rectangle(s, b, reserve);
  const orientation = convexOrientation(d);
  if (orientation) {
    if (r.some(p => d.outer.some((a, i) => orientation * cross(a, d.outer[(i + 1) % d.outer.length], p) < -1e-8))) return false;
  } else {
    const c = new ClipperLib.Clipper();
    c.AddPath(path(r), ClipperLib.PolyType.ptSubject, true);
    c.AddPath(originalPath ?? path(d.outer), ClipperLib.PolyType.ptClip, true);
    const outside = new ClipperLib.Paths();
    c.Execute(ClipperLib.ClipType.ctDifference, outside, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero);
    if (outside.some(p => Math.abs(ClipperLib.Clipper.Area(p)) > 0)) return false;
  }
  return ![...d.holes, ...(d.obstacles ?? [])].some(h => polygonsOverlap(r, h) || r.some(p => onBoundary(p, h, 1e-8)) || h.some(p => onBoundary(p, r, 1e-8)));
}
export function clearSegment(a, b, d, budget) {
  budget?.tick(d.outer.length + [...d.holes, ...(d.obstacles ?? [])].reduce((n, h) => n + h.length, 0));
  const legal = p => inside(p, d.outer) && !onBoundary(p, d.outer, 1e-8) && ![...d.holes, ...(d.obstacles ?? [])].some(h => inside(p, h) || onBoundary(p, h, 1e-8));
  if (!legal(a) || !legal(b)) return false;
  if ([d.outer, ...d.holes, ...(d.obstacles ?? [])].some(r => r.some((p, i) => segmentsCross(a, b, p, r[(i + 1) % r.length])))) return false;
  return legal({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
}
const validatedGeometry = new WeakMap();
const validatedRings = new WeakMap();
const validatedHolePairs = new WeakMap();
export function validateDomain(d, budget) {
  const rings = [d.outer, ...d.holes, ...(d.obstacles ?? [])];
  budget?.tick(rings.reduce((n, r) => n + r.length, 0));
  const geometryKey = JSON.stringify({ outer: d.outer, holes: d.holes, obstacles: d.obstacles ?? [] });
  const cached = budget ? validatedGeometry.get(budget) : undefined;
  if (!d.id || d.outer.length < 3 || [d.outer, ...d.holes, ...(d.obstacles ?? [])].some(r => r.length < 3 || r.some(p => !Number.isFinite(p.x) || !Number.isFinite(p.y) || Math.abs(p.x) > 1e6 || Math.abs(p.y) > 1e6))) throw new Error('invalid-domain');
  if (cached?.has(geometryKey)) return;
  const ringCache = budget ? (validatedRings.get(budget) ?? new Set()) : undefined;
  const holeCache = budget ? (validatedHolePairs.get(budget) ?? new Set()) : undefined;
  for (const r of [d.outer, ...d.holes, ...(d.obstacles ?? [])]) {
    const ringKey = JSON.stringify(r);
    if (ringCache?.has(ringKey)) continue;
    budget?.tick(Math.ceil(r.length * Math.log2(Math.max(2, r.length))));
    if (Math.abs(ClipperLib.Clipper.Area(path(r))) / (SCALE * SCALE) < EPS * EPS) throw new Error('ambiguous-domain');
    const edges = r
      .map((a, i) => {
        const b = r[(i + 1) % r.length];
        return { i, a, b, x0: Math.min(a.x, b.x) - 1e-8, x1: Math.max(a.x, b.x) + 1e-8, y0: Math.min(a.y, b.y) - 1e-8, y1: Math.max(a.y, b.y) + 1e-8 };
      })
      .sort((a, b) => a.x0 - b.x0 || a.i - b.i);
    for (let i = 0; i < edges.length; i++) {
      budget?.tick();
      const a = edges[i];
      for (let j = i + 1; j < edges.length && edges[j].x0 <= a.x1; j++) {
        budget?.tick();
        const b = edges[j];
        if (a.y1 < b.y0 || b.y1 < a.y0 || Math.abs(a.i - b.i) === 1 || Math.abs(a.i - b.i) === r.length - 1) continue;
        if (segmentsCross(a.a, a.b, b.a, b.b)) throw new Error('self-intersecting-domain');
      }
    }
    ringCache?.add(ringKey);
  }
  let outerMembership;
  for (const h of d.holes) {
    const pairKey = JSON.stringify([d.outer, h]);
    if (holeCache?.has(pairKey)) continue;
    if (budget && !outerMembership) outerMembership = new DomainIndex({ id: d.id, outer: d.outer, holes: [] }, budget);
    if (!h.every(p => (outerMembership ? outerMembership.inside(p) : inside(p, d.outer)))) throw new Error('invalid-hole-domain');
    for (let i = 0; i < h.length; i++) {
      budget?.tick();
      if (outerMembership ? outerMembership.outerCrosses(h[i], h[(i + 1) % h.length]) : d.outer.some((p, j) => segmentsCross(h[i], h[(i + 1) % h.length], p, d.outer[(j + 1) % d.outer.length]))) throw new Error('invalid-hole-domain');
    }
    holeCache?.add(pairKey);
  }
  for (let i = 0; i < d.holes.length; i++)
    for (let j = i + 1; j < d.holes.length; j++) {
      budget?.tick(d.holes[i].length + d.holes[j].length);
      if (polygonsOverlap(d.holes[i], d.holes[j])) throw new Error('overlapping-hole-domain');
    }
  if (budget && ringCache && holeCache) {
    validatedRings.set(budget, ringCache);
    validatedHolePairs.set(budget, holeCache);
  }
  if (budget) {
    const set = cached ?? new Set();
    set.add(geometryKey);
    validatedGeometry.set(budget, set);
  }
}
export function prepareFits(domain, body, reserve, budget) {
  budget.tick([domain.outer, ...domain.holes, ...(domain.obstacles ?? [])].reduce((n, r) => n + r.length, 0));
  const d = structuredClone(domain), base = { ...body };
  if (convexOrientation(d)) return seat => fits(seat, base, d, reserve, budget);
  const outer = d.outer.map(p => {
      budget.tick();
      return { x: Math.round(p.x * SCALE), y: Math.round(p.y * SCALE) };
    }),
    index = budget.measure('body-index-build', () => new DomainIndex({ id: d.id, outer, holes: [] }, budget, false));
  const blocked = [...d.holes, ...(d.obstacles ?? [])].map(h => ({ h, bounds: ringBounds(h, budget) }));
  return seat => {
    const b = seat.body ?? base;
    if (![seat.x, seat.y, seat.angle, b.length, b.width, reserve].every(Number.isFinite) || b.length <= 0 || b.width <= 0 || reserve < 0) return false;
    budget.tick(12);
    const r = rectangle(seat, b, reserve), integer = r.map(p => ({ x: Math.round(p.x * SCALE), y: Math.round(p.y * SCALE) })), box = ringBounds(integer, budget);
    const intPath = integer.map(p => ({ X: p.x, Y: p.y }));
    if (ClipperLib.Clipper.Area(intPath) === 0 || !index.noOuterBoundaryIn(box)) {
      budget.count('bodyLegacyFallbacks');
      return fits(seat, b, d, reserve, budget);
    }
    budget.count('bodyStrictFastPaths');
    if (!index.integerOuterInside(integer[0])) return false;
    const bounds = ringBounds(r, budget);
    for (const obstacle of blocked) {
      budget.tick();
      const o = obstacle.bounds;
      if (o.x1 < bounds.x0 - 1e-8 || o.x0 > bounds.x1 + 1e-8 || o.y1 < bounds.y0 - 1e-8 || o.y0 > bounds.y1 + 1e-8) continue;
      const h = obstacle.h;
      budget.tick(9 * h.length + 4);
      if (polygonsOverlap(r, h) || r.some(p => onBoundary(p, h, 1e-8)) || h.some(p => onBoundary(p, r, 1e-8))) return false;
    }
    return true;
  };
}

export function compileOriginalFits(d, budget) {
  const rings = [d.outer, ...d.holes, ...(d.obstacles ?? [])];
  if (!Object.isFrozen(d) || rings.some(r => !Object.isFrozen(r) || r.some(p => !Object.isFrozen(p)))) throw Error('Original compiled geometry must be frozen');
  budget?.tick(rings.reduce((n, r) => n + r.length, 0));
  const originalPath = path(d.outer);
  for (const p of originalPath) Object.freeze(p);
  Object.freeze(originalPath);
  return (s, b, source, reserve = 2, work) => {
    if (source !== d) throw Error('Compiled original domain mismatch');
    return fitsOriginalRepresentation(s, b, d, reserve, work, originalPath);
  };
}

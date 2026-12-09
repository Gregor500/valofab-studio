/** Millimetre geometry predicates. Display sampling never becomes native authority. */
export const EPS = 0.0001;

export const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
export const mul = (a, n) => ({ x: a.x * n, y: a.y * n });
export const dot = (a, b) => a.x * b.x + a.y * b.y;
export const cross = (a, b) => a.x * b.y - a.y * b.x;
export const length = a => Math.hypot(a.x, a.y);
export const distance = (a, b) => length(sub(a, b));

export const lerp = (a, b, t) => add(a, mul(sub(b, a), t));
export const near = (a, b, e = EPS) => distance(a, b) <= e;

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class GeometryError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'GeometryError';
    this.code = code;
    this.details = details;
  }
}

export function signedArea(points) {
  return points.reduce((sum, p, i) => sum + cross(p, points[(i + 1) % points.length]), 0) / 2;
}

export function boundsOf(points) {
  if (!points.length) return { x: 0, y: 0, width: 0, height: 0, minX: 0, minY: 0, maxX: 0, maxY: 0 };
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY, minX, minY, maxX, maxY };
}

export function closestOnSegment(p, a, b) {
  const delta = sub(b, a);
  const t = clamp(dot(sub(p, a), delta) / dot(delta, delta), 0, 1);
  return { point: lerp(a, b, t), t };
}

export function segmentDistance(p, a, b) {
  if (near(a, b, 1e-12)) return distance(p, a);
  return distance(p, closestOnSegment(p, a, b).point);
}

export function pointInRing(p, ring, boundary = true) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j], b = ring[i];
    if (segmentDistance(p, a, b) < 1e-8) return boundary;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Preserved predicate used by the source's bounded support station builder. */
export function isPointInPolygon(pt, poly, _tolerances) {
  const points = poly.points;
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const xi = points[i].x, yi = points[i].y, xj = points[j].x, yj = points[j].y;
    if (yi > pt.y !== yj > pt.y && pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-9) + xi) inside = !inside;
  }
  return inside;
}

export function pointInPart(p, part, boundary = true) {
  const rings = part.rings || part.loops?.map(l => l.points) || [];
  return !!rings[0] && pointInRing(p, rings[0], boundary) && !rings.slice(1).some(r => pointInRing(p, r, !boundary));
}

export function boundaryDistance(p, part) {
  const rings = part.rings || part.loops?.map(l => l.points) || [];
  let min = Infinity;
  for (const ring of rings) for (let i = 0; i < ring.length; i++) min = Math.min(min, segmentDistance(p, ring[i], ring[(i + 1) % ring.length]));
  for (const b of part.bores || []) min = Math.min(min, Math.abs(distance(p, b) - b.radius));
  return min;
}

export function segmentIntersection(a, b, c, d, includeEnds = true) {
  const r = sub(b, a), s = sub(d, c), den = cross(r, s);
  if (Math.abs(den) < 1e-12) return null;
  const t = cross(sub(c, a), s) / den, u = cross(sub(c, a), r) / den;
  const low = includeEnds ? -1e-9 : 1e-9, high = includeEnds ? 1 + 1e-9 : 1 - 1e-9;
  return t >= low && t <= high && u >= low && u <= high ? { ...lerp(a, b, t), t, u } : null;
}

export function diskFitsPart(center, radius, part, clearance = 0) {
  if (!pointInPart(center, part, false)) return false;
  return boundaryDistance(center, part) >= radius + clearance + 0.0002;
}

export function segmentFitsPart(a, b, part) {
  if (!pointInPart(a, part) || !pointInPart(b, part)) return false;
  const rings = part.rings || part.loops.map(l => l.points);
  for (const ring of rings)
    for (let i = 0; i < ring.length; i++) {
      if (segmentIntersection(a, b, ring[i], ring[(i + 1) % ring.length], false)) return false;
    }
  for (const bore of part.bores || []) if (segmentDistance(bore, a, b) < bore.radius) return false;
  return true;
}

export function stableStringify(value) {
  if (Array.isArray(value)) return '[' + value.map(stableStringify).join(',') + ']';
  if (value && typeof value === 'object')
    return (
      '{' +
      Object.keys(value)
        .sort()
        .map(k => JSON.stringify(k) + ':' + stableStringify(value[k]))
        .join(',') +
      '}'
    );
  return JSON.stringify(value);
}

export function fingerprint(value) {
  const text = stableStringify(value);
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(16).padStart(8, '0');
}

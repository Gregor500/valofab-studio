// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
import { distanceSegment, inside } from './geometry.js';
export const emptyLayout = () => ({ version: 1, pitchMm: 50, guide: false, points: [] });
export const effectiveMarkSize = layout => layout?.markSizeMm ?? 10;
export const validMarkSize = v => typeof v === 'number' && Number.isFinite(v) && v > 0;
export const LIMIT = 2000;
export function validateLayout(v) {
  const s = v;
  if (
    !s ||
    s.version !== 1 ||
    Object.keys(s).length !== (Object.hasOwn(s, 'markSizeMm') ? 5 : 4) ||
    (Object.hasOwn(s, 'markSizeMm') && !validMarkSize(s.markSizeMm)) ||
    !(s.pitchMm > 0 && s.pitchMm <= 1e6) ||
    typeof s.pitchMm !== 'number' ||
    typeof s.guide !== 'boolean' ||
    !Array.isArray(s.points) ||
    s.points.length > LIMIT ||
    s.points.some(p => !p || Object.keys(p).length !== 4 || ![p.id, p.partId].every(k => typeof k === 'string' && k.length && k.length <= 512) || ![p.x, p.y].every(k => Number.isFinite(k) && Math.abs(k) <= 1e7)) ||
    new Set(s.points.map(p => p.id)).size !== s.points.length
  )
    throw Error('Invalid LED centre layout.');
}
export function contains(part, p) {
  return inside(p, part.rings[0]) && !part.rings.slice(1).some(r => inside(p, r)) && part.rings.every(r => r.every((a, i) => distanceSegment(p, a, r[(i + 1) % r.length]) > 1e-6)) && !part.bores?.some(b => Math.hypot(p.x - b.x, p.y - b.y) <= b.r);
}
export function bounds(rings) {
  let x = Infinity, y = Infinity, X = -Infinity, Y = -Infinity;
  for (const r of rings)
    for (const p of r) {
      x = Math.min(x, p.x);
      X = Math.max(X, p.x);
      y = Math.min(y, p.y);
      Y = Math.max(Y, p.y);
    }
  return { x, y, w: X - x, h: Y - y };
}

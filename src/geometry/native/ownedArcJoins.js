// Runtime mathematics and guards retained from Valofab 9e3c7408; type-only declarations removed.
import { validateCurve } from './model.js';
import { nativeQueryArithmetic as a } from './verification.js';
function valid(l, r) {
  validateCurve(l.curve);
  validateCurve(r.curve);
  if (l.curve.kind !== 'line' || r.curve.kind !== 'arc' || !l.id || !r.id || l.id === r.id || ![l.distanceMm, r.distanceMm].every(d => Number.isFinite(d) && Math.abs(d) <= 2e3)) throw Error('Invalid owned LINE ARC supports');
}
function canonicalOwnedLineArcJoin(l, r, le, re) {
  valid(l, r);
  const c = l.curve, s = r.curve, dx = c.b.x - c.a.x, dy = c.b.y - c.a.y, L = Math.hypot(dx, dy);
  const roots = t2 => {
    const x = c.a.x - (dy / L) * l.distanceMm * t2, y = c.a.y + (dx / L) * l.distanceMm * t2, R = s.radius - Math.sign(s.sweep) * r.distanceMm * t2, qx = s.center.x - x, qy = s.center.y - y, h = (qx * dx + qy * dy) / (L * L), perp = (dx * qy - dy * qx) / L, disc = R * R - perp * perp;
    if (!(R > 0 && disc >= 0)) throw Error('LINE ARC continuation collapses or has no root');
    return { x, y, h, k: Math.sqrt(disc) / L };
  };
  const initial = roots(0), rootSide = Math.abs(initial.h - initial.k - le) < Math.abs(initial.h + initial.k - le) ? -1 : 1, final = roots(1), t = final.h + rootSide * final.k, point = { x: final.x + dx * t, y: final.y + dy * t };
  let delta = Math.atan2(point.y - s.center.y, point.x - s.center.x) - s.start;
  delta += 2 * Math.PI * Math.round((re * s.sweep - delta) / (2 * Math.PI));
  return { kind: 'owned-line-arc-continuation-v1', sources: [l.id, r.id], ends: [le, re], point, stations: [t, delta / s.sweep], rootSide };
}
function verifyOwnedLineArcJoin(l, r, j, w) {
  w.spend();
  valid(l, r);
  if (
    j.kind !== 'owned-line-arc-continuation-v1' ||
    Object.keys(j).sort().join(',') !== 'ends,kind,point,rootSide,sources,stations' ||
    j.sources.length !== 2 ||
    j.sources[0] !== l.id ||
    j.sources[1] !== r.id ||
    j.ends.length !== 2 ||
    j.ends.some(e => e !== 0 && e !== 1) ||
    ![1, -1].includes(j.rootSide) ||
    j.stations.length !== 2 ||
    ![j.point.x, j.point.y, ...j.stations].every(Number.isFinite)
  )
    throw Error('LINE ARC continuation certificate mismatch');
  const point = p => [a.exact(p.x), a.exact(p.y)], origin = point(l.curve.a), v = a.minus(point(l.curve.b), origin), L = a.norm(v), L2 = a.dot(v, v), centerDelta = a.minus(point(r.curve.center), origin), normal = a.scale([a.neg(v[1]), v[0]], a.div(a.exact(l.distanceMm), L));
  if (!(L[0] > 0)) throw Error('Singular LINE ARC support');
  const p0 = a.div(a.sub(a.mul(v[0], centerDelta[1]), a.mul(v[1], centerDelta[0])), L), r0 = a.exact(r.curve.radius), rd = a.exact(-Math.sign(r.curve.sweep) * r.distanceMm), ld = a.exact(l.distanceMm);
  const c0 = a.mul(a.sub(r0, p0), a.add(r0, p0)), c1 = a.mul(a.exact(2), a.add(a.mul(r0, rd), a.mul(p0, ld))), c2 = a.mul(a.sub(rd, ld), a.add(rd, ld));
  for (let charge = 0; charge < 8; charge++) w.spend();
  const root = range => {
    w.spend();
    const delta = a.minus(centerDelta, a.scale(normal, range)), radius2 = a.sub(a.exact(r.curve.radius), a.mul(a.exact(Math.sign(r.curve.sweep) * r.distanceMm), range));
    if (!(radius2[0] > 0)) throw Error('LINE ARC radius continuation not positive');
    w.spend();
    const h = a.div(a.dot(delta, v), L2);
    w.spend();
    const disc = a.add(c0, a.mul(range, a.add(c1, a.mul(c2, range))));
    if (!(disc[0] > 0)) throw Error('LINE ARC discriminant/root separation not isolated');
    const k = a.div(a.sqrt(disc), L);
    w.spend();
    return { station: a.add(h, a.mul(a.exact(j.rootSide), k)), radius: radius2, k, h };
  };
  for (let i = 0; i < 16; i++) root([i / 16, (i + 1) / 16]);
  const initial = root([0, 0]);
  w.spend();
  const anchor = a.mul(a.sub(initial.station, a.exact(j.ends[0])), L);
  if (Math.max(Math.abs(anchor[0]), Math.abs(anchor[1])) > 1e-8) throw Error('LINE ARC branch does not continue the authored LINE endpoint');
  w.spend();
  const opposite = a.mul(a.sub(a.sub(initial.h, a.mul(a.exact(j.rootSide), initial.k)), a.exact(j.ends[0])), L);
  if (!(opposite[0] > 1e-8 || opposite[1] < -1e-8)) throw Error('LINE ARC source anchor is ambiguous: opposite root not excluded');
  w.spend();
  const arcSource = a.evaluate(a.support(r.curve), a.exact(j.ends[1]))[0], lineSource = a.plus(origin, a.scale(v, a.exact(j.ends[0])));
  if (a.norm(a.minus(arcSource, lineSource))[1] > 1e-8) throw Error('LINE ARC source endpoints are not incident');
  const target = root([1, 1]);
  w.spend();
  const bounds = a.plus(a.plus(origin, normal), a.scale(v, target.station));
  if (a.norm(a.minus(point(j.point), bounds))[1] > 1e-8) throw Error('LINE ARC claimed point is not on continued root');
  w.spend();
  const stationError = a.mul(a.sub(a.exact(j.stations[0]), target.station), L);
  if (Math.max(Math.abs(stationError[0]), Math.abs(stationError[1])) > 1e-8) throw Error('LINE ARC line station changed');
  const radius = r.curve.radius - Math.sign(r.curve.sweep) * r.distanceMm, offset = { ...r.curve, radius };
  w.spend();
  const arcPoint = a.evaluate(a.support(offset), a.exact(j.stations[1]))[0];
  if (a.norm(a.minus(arcPoint, bounds))[1] > 1e-8 || Math.abs(j.stations[1] - j.ends[1]) * Math.abs(r.curve.sweep) >= Math.PI) throw Error('LINE ARC finite angular branch/station changed');
}
export { canonicalOwnedLineArcJoin, verifyOwnedLineArcJoin };

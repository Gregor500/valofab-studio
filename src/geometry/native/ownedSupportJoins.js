// Runtime mathematics and guards retained from Valofab 9e3c7408; type-only declarations removed.
import { validateCurve } from './model.js';
import { nativeQueryArithmetic as a } from './verification.js';
const EXACT_PATH_MM = 1e-8;
function valid(left, right) {
  for (const s of [left, right]) {
    validateCurve(s.curve);
    if (s.curve.kind !== 'line' || typeof s.id !== 'string' || !s.id || s.id.length > 1024 || !Number.isFinite(s.distanceMm) || Math.abs(s.distanceMm) > 2e3) throw Error('Invalid owned offset LINE support.');
  }
  if (left.id === right.id) throw Error('Duplicate owned support identity.');
}
function canonicalOwnedLineJoin(left, right) {
  valid(left, right);
  const shifted = s => {
    const dx = s.curve.b.x - s.curve.a.x, dy = s.curve.b.y - s.curve.a.y, length = Math.hypot(dx, dy);
    return { x: s.curve.a.x - (dy * s.distanceMm) / length, y: s.curve.a.y + (dx * s.distanceMm) / length, dx, dy };
  };
  const l = shifted(left), r = shifted(right), det = l.dx * r.dy - l.dy * r.dx;
  if (!Number.isFinite(det) || det === 0) throw Error('Owned LINE intersection is parallel or unbounded.');
  const t = ((r.x - l.x) * r.dy - (r.y - l.y) * r.dx) / det, u = ((r.x - l.x) * l.dy - (r.y - l.y) * l.dx) / det;
  const point = { x: l.x + t * l.dx, y: l.y + t * l.dy };
  if (![point.x, point.y, t, u].every(Number.isFinite)) throw Error('Unbounded owned LINE intersection.');
  return { kind: 'owned-line-intersection-v1', sources: [left.id, right.id], point, stations: [t, u] };
}
function verifyOwnedLineJoin(left, right, join, work) {
  work.spend();
  valid(left, right);
  if (
    join.kind !== 'owned-line-intersection-v1' ||
    Object.keys(join).sort().join(',') !== 'kind,point,sources,stations' ||
    join.sources.length !== 2 ||
    join.sources[0] !== left.id ||
    join.sources[1] !== right.id ||
    join.stations.length !== 2 ||
    ![join.point.x, join.point.y, ...join.stations].every(Number.isFinite)
  )
    throw Error('Owned join certificate identity/shape mismatch.');
  const enclosed = encloseOwnedLineIntersection(left, right, work), bounds = enclosed.pointBounds;
  const vector = p => [a.exact(p.x), a.exact(p.y)];
  work.spend();
  if (a.norm(a.minus(vector(join.point), bounds))[1] > EXACT_PATH_MM) throw Error('Owned shared join exceeds its independent positional enclosure.');
  const stations = enclosed.stationBounds;
  for (const [i, length] of enclosed.lengths.entries()) {
    work.spend();
    const error = a.mul(a.sub(a.exact(join.stations[i]), stations[i]), length);
    if (Math.max(Math.abs(error[0]), Math.abs(error[1])) > EXACT_PATH_MM) throw Error('Owned join station certificate exceeds its independent bound.');
  }
  return { pointBounds: bounds, stationBounds: stations, determinant: enclosed.determinant };
}
function encloseOwnedLineIntersection(left, right, work) {
  work.spend();
  valid(left, right);
  const vector = p => [a.exact(p.x), a.exact(p.y)];
  const cross = (x, y) => {
    work.spend();
    return a.sub(a.mul(x[0], y[1]), a.mul(x[1], y[0]));
  };
  const support = s => {
    work.spend();
    const start = vector(s.curve.a), v = a.minus(vector(s.curve.b), start);
    work.spend();
    const length = a.norm(v);
    if (!(length[0] > 0)) throw Error('Singular owned support.');
    work.spend();
    const normal = a.scale([a.neg(v[1]), v[0]], a.div(a.exact(s.distanceMm), length));
    work.spend();
    return { start: a.plus(start, normal), v, length };
  };
  const l = support(left), r = support(right), det = cross(l.v, r.v);
  if (det[0] <= 0 && det[1] >= 0) throw Error('Owned LINE intersection determinant is not isolated.');
  work.spend();
  const delta = a.minus(r.start, l.start);
  const tl = a.div(cross(delta, r.v), det), tr = a.div(cross(delta, l.v), det);
  work.spend();
  const root = a.plus(l.start, a.scale(l.v, tl));
  work.spend();
  const other = a.plus(r.start, a.scale(r.v, tr));
  const bounds = root.map((v, i) => [Math.max(v[0], other[i][0]), Math.min(v[1], other[i][1])]);
  if (bounds.some(([lo, hi]) => !Number.isFinite(lo) || !Number.isFinite(hi) || lo > hi)) throw Error('Owned LINE root enclosure is empty or nonfinite.');
  return { pointBounds: bounds, stationBounds: [tl, tr], determinant: det, lengths: [l.length, r.length] };
}
export { canonicalOwnedLineJoin, encloseOwnedLineIntersection, verifyOwnedLineJoin };

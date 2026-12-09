// Runtime mathematics and guards retained from Valofab 9e3c7408; type-only declarations removed.
import { registerDecodedArcDegrees } from './verification.js';
import { nativeQueryArithmetic as a } from './verification.js';
import { DeliveryFailure } from './deliveryVerification.js';
const fail = message => {
  throw new DeliveryFailure('inconclusive', message);
};
const domain = c => (c.kind === 'spline' || c.kind === 'ellipse' ? c.domain : c.kind === 'circle' ? [0, 2 * Math.PI] : [0, 1]);
const maxAbs = v => Math.max(Math.abs(v[0]), Math.abs(v[1]));
const enclosure = v => [0, 1].map(axis => [Math.min(...v.map(p => p[axis][0])), Math.max(...v.map(p => p[axis][1]))]);
function encloseParametricDifference(source, interval, reversed, decoded, work) {
  if (source.kind === 'polyline' || decoded.kind === 'polyline') return fail('Nonidentical polyline serialization is unresolved.');
  for (const curve of [source, decoded]) work.spend(curve.kind === 'spline' ? 4 * curve.controls.length + curve.knots.length : 8);
  const s = a.support(source), d = a.support(decoded), dd = domain(decoded);
  const jet = (support, t) => {
    const lo = Math.max(support.domain[0], t[0]), hi = Math.min(support.domain[1], t[1]);
    if (lo > hi) return fail('Parameter map leaves its support.');
    const pieces = [];
    for (let i = 0; i < support.breaks.length - 1; i++) {
      work.spend();
      const left = Math.max(lo, support.breaks[i]), right = Math.min(hi, support.breaks[i + 1]);
      if (left > right || support.breaks[i] === support.breaks[i + 1]) continue;
      const cost = Math.max(1, (support.jet[0]?.degree ?? 1) ** 2);
      work.spend(cost);
      const values = a.evaluate(support, [left, right], support.breaks[i] + (support.breaks[i + 1] - support.breaks[i]) / 2);
      pieces.push([values[0], values[1], values[2]]);
    }
    if (!pieces.length) return fail('Empty parameter enclosure.');
    return [enclosure(pieces.map(v => v[0])), enclosure(pieces.map(v => v[1])), enclosure(pieces.map(v => v[2]))];
  };
  const sr = a.sub(a.exact(interval[1]), a.exact(interval[0])), dr = a.sub(a.exact(dd[1]), a.exact(dd[0]));
  const map = (u, lo, rate) => a.add(a.exact(lo), a.mul(rate, u));
  const sourceRate = reversed ? a.neg(sr) : sr, sourceStart = reversed ? interval[1] : interval[0];
  const pending = [[0, 1]];
  let maximum = 0;
  while (pending.length) {
    work.spend();
    const u = pending.pop(), mid = u[0] + (u[1] - u[0]) / 2;
    if (!(mid > u[0] && mid < u[1])) return fail('No strict midpoint for byte correspondence.');
    const st = map(u, sourceStart, sourceRate), dt = map(u, dd[0], dr), smj = jet(s, map(a.exact(mid), sourceStart, sourceRate)), dmj = jet(d, map(a.exact(mid), dd[0], dr)), sj = jet(s, st), dj = jet(d, dt), sm = smj[0], dm = dmj[0], h = a.sub(u, a.exact(mid));
    const smooth = (support, t) =>
      !support.breaks.some(k => {
        work.spend();
        return k > support.domain[0] && k < support.domain[1] && k >= t[0] && k <= t[1];
      });
    const delta =
      smooth(s, st) && smooth(d, dt)
        ? a.plus(a.plus(a.minus(sm, dm), a.scale(a.minus(a.scale(smj[1], sourceRate), a.scale(dmj[1], dr)), h)), a.scale(a.minus(a.scale(sj[2], a.square(sourceRate)), a.scale(dj[2], a.square(dr))), a.mul(a.exact(0.5), a.square(h))))
        : a.plus(a.minus(sm, dm), a.scale(a.minus(a.scale(sj[1], sourceRate), a.scale(dj[1], dr)), h));
    const bound = a.norm(delta)[1];
    if (bound <= 1e-3) {
      maximum = Math.max(maximum, bound);
      continue;
    }
    if (a.norm(a.minus(sm, dm))[0] > 1e-3) return fail('Final-byte whole-locus residual exceeds the derived budget.');
    pending.push([u[0], mid], [mid, u[1]]);
  }
  return maximum;
}
function decodedArcSpans(entity, reverseTraversal, work) {
  const c = entity.curve;
  if (c?.kind !== 'arc') return fail('Missing decoded ARC.');
  const number = (code, fallback) => Number(entity.groups.find(([n]) => n === code)?.[1] ?? fallback);
  const start = number(50), end = number(51), normal = number(230, 1);
  if (start % 90 !== 0 || end % 90 !== 0) {
    work.spend();
    registerDecodedArcDegrees(c, start, end, normal);
    return [{ id: entity.handle, sourceHandle: entity.handle, sourceType: 'ARC', sourceNormal: [0, 0, 1], curve: c, interval: [0, 1], reversed: reverseTraversal, fidelity: 'exact-derived', operations: ['decoded-current-degree-bytes'] }];
  }
  const sweep = (end - start + 360) % 360, begin = normal === 1 ? start : 180 - start, direction = normal;
  const xy = degrees =>
    [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
    ][(((degrees / 90) % 4) + 4) % 4];
  const sum = (x, y) => {
    const s = x + y, b = s - x, error = x - (s - b) + (y - b);
    if (error !== 0) return fail('Cardinal ARC coordinate sum is not exact.');
    return s;
  };
  const result = [];
  for (let i = 0; i < sweep / 90; i++) {
    work.spend();
    const p = xy(begin + direction * i * 90), q = xy(begin + direction * (i + 1) * 90), point = (x, y) => ({ x: sum(c.center.x, c.radius * x), y: sum(c.center.y, c.radius * y) });
    const curve = { kind: 'spline', degree: 2, controls: [point(...p), point(p[0] + q[0], p[1] + q[1]), point(...q)], knots: [0, 0, 0, 1, 1, 1], weights: [1, 1, 2], domain: [0, 1], flags: 4, fit: [], startTangent: null, endTangent: null, tolerances: [null, null, null] };
    result.push({ id: entity.handle + ':quarter:' + i, sourceHandle: entity.handle, sourceType: 'ARC', sourceNormal: [0, 0, 1], curve, interval: [0, 1], reversed: reverseTraversal, fidelity: 'exact-derived', operations: [] });
  }
  return reverseTraversal ? result.reverse() : result;
}
function arcCorrespondence(entity, source, interval, reversed, work, reflectedCircle = false) {
  const c = entity.curve;
  if (c?.kind !== 'arc' || !(source.kind === 'arc' || source.kind === 'circle')) return fail('ARC support mismatch.');
  work.spend();
  const pi = [a.down(Math.PI), a.up(Math.PI)], rad = degrees => a.mul(a.div(degrees, a.exact(180)), pi);
  const raw = (code, fallback) => Number(entity.groups.find(([n]) => n === code)?.[1] ?? fallback);
  const begin = raw(50), end = raw(51), normal = raw(230, 1), delta = a.sub(a.exact(end), a.exact(begin)), sweep = end > begin ? delta : a.add(delta, a.exact(360));
  const chart = a.arcAngularChart(source);
  const sourceRate = chart?.rate ?? (source.kind === 'arc' ? a.exact(source.sweep) : a.exact(reflectedCircle ? -1 : 1)), sourceBase = chart?.start ?? (source.kind === 'arc' ? a.exact(source.start) : a.exact(0));
  const s0 = a.add(sourceBase, a.mul(sourceRate, a.exact(interval[reversed ? 1 : 0]))), s1 = a.add(sourceBase, a.mul(sourceRate, a.exact(interval[reversed ? 0 : 1])));
  const reverse = Math.sign((source.kind === 'arc' ? source.sweep : reflectedCircle ? -1 : 1) * (reversed ? -1 : 1)) !== normal;
  const d0 = rad(normal === 1 ? a.exact(begin) : a.sub(a.exact(180), a.exact(begin))), dr = rad(a.mul(a.exact(normal), sweep));
  let b0 = reverse ? a.add(d0, dr) : d0, b1 = reverse ? d0 : a.add(d0, dr);
  const turns = Math.round((s0[0] + s0[1] - (b0[0] + b0[1])) / (4 * Math.PI)), period = a.mul(a.exact(2 * turns), pi);
  b0 = a.add(b0, period);
  b1 = a.add(b1, period);
  const angular = Math.max(maxAbs(a.sub(s0, b0)), maxAbs(a.sub(s1, b1)));
  const centers = [a.sub(a.exact(source.center.x), a.exact(c.center.x)), a.sub(a.exact(source.center.y), a.exact(c.center.y))];
  const error = a.add(a.norm(centers), a.add(a.exact(maxAbs(a.sub(a.exact(source.radius), a.exact(c.radius)))), a.mul(a.exact(Math.max(source.radius, c.radius)), a.exact(angular))))[1];
  if (error > 1e-3) return fail('Finite ARC whole-locus sweep/residual changed.');
  return { error, reverse };
}
export { arcCorrespondence, decodedArcSpans, encloseParametricDifference };

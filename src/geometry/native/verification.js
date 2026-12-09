// Runtime mathematics and guards retained from Valofab 9e3c7408; type-only declarations removed.
import { bulgeProofAllocation, curvedSpanProofAllocation, sourceProofFrameAllocation } from './queryAllocation.js';
import { validateCurve, validateNative } from './model.js';
const buffer = new ArrayBuffer(8), floats = new Float64Array(buffer), bits = new BigUint64Array(buffer);
function up(x) {
  if (Number.isNaN(x) || x === Infinity) return x;
  if (x === 0) return Number.MIN_VALUE;
  floats[0] = x;
  bits[0] += x > 0 ? 1n : -1n;
  return floats[0];
}
const down = x => -up(-x);
const exact = x => [x, x];
const add = (a, b) => [down(a[0] + b[0]), up(a[1] + b[1])];
const neg = a => [-a[1], -a[0]];
const sub = (a, b) => add(a, neg(b));
function mul(a, b) {
  const ll = a[0] * b[0], lh = a[0] * b[1], hl = a[1] * b[0], hh = a[1] * b[1];
  return [down(Math.min(ll, lh, hl, hh)), up(Math.max(ll, lh, hl, hh))];
}
function reciprocal(b) {
  if (b[0] <= 0 && b[1] >= 0) throw new Error('Unbounded rational denominator or tangent speed.');
  return [down(1 / b[1]), up(1 / b[0])];
}
function div(a, b) {
  return mul(a, reciprocal(b));
}
function square(a) {
  return [a[0] <= 0 && a[1] >= 0 ? 0 : down(Math.min(a[0] * a[0], a[1] * a[1])), up(Math.max(a[0] * a[0], a[1] * a[1]))];
}
function sqrt(a) {
  if (a[1] === 0 && a[0] === 0) return [0, 0];
  if (a[0] >= 0 && a[1] > 0 && a[1] < 1e-300) return [0, 1e-150];
  if (a[0] < 0 || !Number.isFinite(a[1])) throw new Error('Unbounded speed.');
  let lo = Math.sqrt(a[0]), hi = Math.sqrt(a[1]);
  for (let i = 0; i < 8 && lo > 0 && mul(exact(lo), exact(lo))[1] > a[0]; i++) lo = down(lo);
  for (let i = 0; i < 8 && mul(exact(hi), exact(hi))[0] < a[1]; i++) hi = up(hi);
  if ((lo > 0 && mul(exact(lo), exact(lo))[1] > a[0]) || mul(exact(hi), exact(hi))[0] < a[1]) throw new Error('Cannot enclose square root.');
  return [lo, hi];
}
const plus = (a, b) => [add(a[0], b[0]), add(a[1], b[1])];
const minus = (a, b) => [sub(a[0], b[0]), sub(a[1], b[1])];
const scale = (a, s) => [mul(a[0], s), mul(a[1], s)];
const rotate = a => [neg(a[1]), a[0]];
const dot = (a, b) => add(mul(a[0], b[0]), mul(a[1], b[1]));
const norm = a => sqrt(add(square(a[0]), square(a[1])).map((x, i) => (i === 0 ? Math.max(0, x) : x)));
const degreeCharts = /* @__PURE__ */ new WeakMap();
function registerDecodedArcDegrees(curve, startDegrees, endDegrees, normal) {
  if (![startDegrees, endDegrees].every(v => Number.isFinite(v) && v >= 0 && v < 360) || startDegrees === endDegrees || ![1, -1].includes(normal)) throw new Error('Invalid decoded ARC angular chart.');
  const pi = [down(Math.PI), up(Math.PI)];
  const radians = v => mul(div(v, exact(180)), pi);
  const sweep = sub(exact(endDegrees), exact(startDegrees));
  const positive = endDegrees > startDegrees ? sweep : add(sweep, exact(360));
  degreeCharts.set(curve, { start: radians(normal === 1 ? exact(startDegrees) : sub(exact(180), exact(startDegrees))), rate: mul(exact(normal), radians(positive)) });
}
function arcAngularChart(curve) {
  const decoded = degreeCharts.get(curve);
  if (decoded) return decoded;
  if (curve.kind !== 'arc' || !curve.degreeChart) return void 0;
  const d = curve.degreeChart, pi = [down(Math.PI), up(Math.PI)];
  const rad = v => mul(div(v, exact(180)), pi);
  const delta = sub(exact(d.endDeg), exact(d.startDeg));
  const sweep = d.endDeg > d.startDeg ? delta : add(delta, exact(360));
  const start = rad(add(exact(d.xSign === -1 ? 180 : 0), mul(exact(d.xSign * d.ySign), exact(d.startDeg))));
  const rate = rad(mul(exact(d.xSign * d.ySign), sweep));
  return d.reversed ? { start: add(start, rate), rate: neg(rate) } : { start, rate };
}
const hasArcDegreeChart = curve => degreeCharts.has(curve) || (curve.kind === 'arc' && !!curve.degreeChart);
const zero = () => [exact(0), exact(0), exact(0)];
function support(c) {
  validateCurve(c);
  if (c.kind === 'polyline') throw new Error('Polyline must be decomposed into native primitives for interval verification.');
  if (c.kind !== 'spline' && c.kind !== 'line') {
    const d = c.kind === 'circle' ? [0, 2 * Math.PI] : c.kind === 'arc' ? [0, 1] : c.domain;
    return { domain: d, breaks: [...d], jet: [], analytic: c };
  }
  const degree = c.kind === 'line' ? 1 : c.degree, knots = c.kind === 'line' ? [0, 0, 1, 1] : [...c.knots], controls = c.kind === 'line' ? [c.a, c.b] : c.controls, domain = c.kind === 'line' ? [0, 1] : [...c.domain];
  const poles = controls.map((p, i) => {
    const w = c.kind === 'spline' ? (c.weights?.[i] ?? 1) : 1;
    return [mul(exact(p.x), exact(w)), mul(exact(p.y), exact(w)), exact(w)];
  });
  return homogeneousSupport(degree, knots, poles, domain, [Math.min(...poles.map(h => h[2][0])), Math.max(...poles.map(h => h[2][1]))]);
}
function homogeneousSupport(degree, knots, poles, domain, denominator) {
  const jet = [{ degree, knots, poles }];
  for (let order = 1; order <= 3; order++) {
    const q = jet[order - 1];
    jet.push({
      degree: q.degree - 1,
      knots: q.knots.slice(1, -1),
      poles: q.poles.slice(1).map((p, i) => {
        const delta = q.knots[i + q.degree + 1] - q.knots[i + 1];
        if (delta === 0) return zero();
        const factor = div(exact(q.degree), sub(exact(q.knots[i + q.degree + 1]), exact(q.knots[i + 1])));
        return p.map((x, j) => mul(sub(x, q.poles[i][j]), factor));
      }),
    });
  }
  return { domain, breaks: [...new Set(knots.filter(k => k >= domain[0] && k <= domain[1]))], jet, weights: denominator };
}
function bulgeSupport(a, b, bulge) {
  if (!bulge) return support({ kind: 'line', a, b });
  const q = exact(bulge),
    den = add(exact(1), square(q)),
    w = div(sub(exact(1), square(q)), den),
    delta = [sub(exact(b.x), exact(a.x)), sub(exact(b.y), exact(a.y))],
    midpoint = scale(delta, exact(0.5)),
    h1 = plus(scale(midpoint, w), scale([delta[1], neg(delta[0])], div(q, den))),
    poles = [
      [exact(0), exact(0), exact(1)],
      [h1[0], h1[1], w],
      [delta[0], delta[1], exact(1)],
    ];
  return { ...homogeneousSupport(2, [0, 0, 0, 1, 1, 1], poles, [0, 1], [div(exact(1), den)[0], 1]), origin: [exact(a.x), exact(a.y)] };
}
function verifyBulgeLocus(a, b, bulge, candidate) {
  validateCurve(candidate);
  if (!bulge) {
    if (candidate.kind !== 'line' || candidate.a.x !== a.x || candidate.a.y !== a.y || candidate.b.x !== b.x || candidate.b.y !== b.y) throw new Error('Native zero-bulge edge changed its exact line.');
    return;
  }
  if (candidate.kind !== 'arc' || Math.sign(candidate.sweep) !== Math.sign(bulge) || Math.abs(candidate.sweep) >= 2 * Math.PI || Math.abs(candidate.sweep - 4 * Math.atan(bulge)) > 1e-12) throw new Error('Native bulge changed its arc type/directed sweep.');
  const source = bulgeSupport(a, b, bulge), poles = source.jet[0].poles;
  const center = minus([exact(candidate.center.x), exact(candidate.center.y)], source.origin ?? [exact(0), exact(0)]);
  const shifted = poles.map(h => [sub(h[0], mul(center[0], h[2])), sub(h[1], mul(center[1], h[2])), h[2]]);
  const choose2 = [1, 2, 1], choose4 = [1, 4, 6, 4, 1];
  let residual = 0;
  for (let k = 0; k <= 4; k++) {
    let coefficient = exact(0);
    for (let i = 0; i <= 2; i++) {
      const j = k - i;
      if (j < 0 || j > 2) continue;
      const p = shifted[i], q = shifted[j];
      coefficient = add(coefficient, mul(div(exact(choose2[i] * choose2[j]), exact(choose4[k])), sub(add(mul(p[0], q[0]), mul(p[1], q[1])), mul(square(exact(candidate.radius)), mul(p[2], q[2])))));
    }
    residual = Math.max(residual, Math.abs(coefficient[0]), Math.abs(coefficient[1]));
  }
  const bound = div(exact(residual), mul(square(exact(source.weights[0])), exact(candidate.radius)))[1];
  if (!Number.isFinite(bound) || bound > 1e-8) throw new Error('Native raw-bulge whole-locus proof is uncertain.');
  const arc = support(candidate);
  for (const [t, p] of [
    [0, a],
    [1, b],
  ]) {
    const error = norm(minus(evaluate(arc, exact(t))[0], [exact(p.x), exact(p.y)]));
    if (!Number.isFinite(error[1]) || error[1] > 1e-8) throw new Error('Native bulge endpoint proof is uncertain.');
  }
}
function polynomial(q, t, side) {
  if (q.degree < 0) return zero();
  const { degree: p, knots: k, poles } = q;
  const middle = side ?? t[0] + (t[1] - t[0]) / 2;
  let span = p;
  while (span < poles.length - 1 && middle >= k[span + 1]) span++;
  const d = poles.slice(span - p, span + 1);
  for (let r = 1; r <= p; r++)
    for (let j = p; j >= r; j--) {
      const i = span - p + j;
      const alpha = div(sub(t, exact(k[i])), sub(exact(k[i + p - r + 1]), exact(k[i])));
      const beta = sub(exact(1), alpha), left = d[j - 1], right = d[j];
      d[j] = [add(mul(beta, left[0]), mul(alpha, right[0])), add(mul(beta, left[1]), mul(alpha, right[1])), add(mul(beta, left[2]), mul(alpha, right[2]))];
    }
  return d[p];
}
const taylorReciprocals = cosine =>
  Array.from({ length: 20 }, (_, i) => {
    const n = i + 1;
    return reciprocal(exact(cosine ? (2 * n - 1) * (2 * n) : 2 * n * (2 * n + 1)));
  });
const cosReciprocals = taylorReciprocals(true), sinReciprocals = taylorReciprocals(false);
function trig(t, cosine) {
  const mid = t[0] + (t[1] - t[0]) / 2, period = [down(2 * Math.PI), up(2 * Math.PI)], turns = Math.round(mid / (2 * Math.PI)), x = sub(exact(mid), mul(exact(turns), period));
  if (Math.max(Math.abs(x[0]), Math.abs(x[1])) > 3.15) return [-1, 1];
  const x2 = mul(x, x);
  let term = cosine ? exact(1) : x, sum = term;
  for (let n = 1; n <= 20; n++) {
    term = mul(neg(mul(term, x2)), (cosine ? cosReciprocals : sinReciprocals)[n - 1]);
    sum = add(sum, term);
  }
  const radius = up(Math.max(mid - t[0], t[1] - mid) + 1e-29);
  const bound = add(sum, [-radius, radius]);
  return [Math.max(-1, bound[0]), Math.min(1, bound[1])];
}
function evaluate(s, t, side) {
  if (s.analytic) {
    const c = s.analytic, chart = arcAngularChart(c), rate = chart?.rate ?? exact(c.kind === 'arc' ? c.sweep : 1), angle = c.kind === 'arc' ? add(chart?.start ?? exact(c.start), mul(t, rate)) : t, co = trig(angle, true), si = trig(angle, false);
    const a2 = c.kind === 'ellipse' ? [exact(c.major.x), exact(c.major.y)] : [exact(c.radius), exact(0)],
      b = c.kind === 'ellipse' ? [mul(exact(-c.major.y), exact(c.ratio * c.normal)), mul(exact(c.major.x), exact(c.ratio * c.normal))] : [exact(0), exact(c.radius)],
      radial = plus(scale(a2, co), scale(b, si));
    const v2 = scale(plus(scale(a2, neg(si)), scale(b, co)), rate);
    return [plus([exact(c.center.x), exact(c.center.y)], radial), v2, scale(radial, neg(square(rate))), scale(v2, neg(square(rate)))];
  }
  const [h, dh, ddh, dddh] = s.jet.map(q => polynomial(q, t, side));
  if (s.weights) h[2] = [Math.max(h[2][0], s.weights[0]), Math.min(h[2][1], s.weights[1])];
  const invW = reciprocal(h[2]);
  const p = [mul(h[0], invW), mul(h[1], invW)];
  const v = [mul(sub(dh[0], mul(p[0], dh[2])), invW), mul(sub(dh[1], mul(p[1], dh[2])), invW)];
  const a = p.map((x, axis) => mul(sub(sub(ddh[axis], mul(x, ddh[2])), mul(exact(2), mul(v[axis], dh[2]))), invW));
  const jerk = p.map((x, axis) => mul(sub(sub(sub(dddh[axis], mul(x, dddh[2])), mul(exact(3), mul(v[axis], ddh[2]))), mul(exact(3), mul(a[axis], dh[2]))), invW));
  return [s.origin ? plus(p, s.origin) : p, v, a, jerk];
}
function offset(s, t, distance) {
  const [p, v, a, jerk] = evaluate(s, t);
  if (distance === 0) return [p, v, a];
  const speed = norm(v), inverse = div(exact(1), speed), inverse2 = square(inverse), inverse3 = mul(inverse, inverse2), va = dot(v, a);
  const normalDerivative = rotate(minus(scale(a, inverse), scale(v, mul(va, inverse3))));
  const inverse5 = mul(inverse3, inverse2);
  const normalSecond = rotate(plus(minus(minus(scale(jerk, inverse), scale(a, mul(exact(2), mul(va, inverse3)))), scale(v, mul(add(dot(a, a), dot(v, jerk)), inverse3))), scale(v, mul(exact(3), mul(square(va), inverse5)))));
  return [plus(p, scale(rotate(v), mul(exact(distance), inverse))), plus(v, scale(normalDerivative, exact(distance))), plus(a, scale(normalSecond, exact(distance)))];
}
function certifyOffset(source, candidate, distance, policy, sourceInterval) {
  try {
    if (!Number.isFinite(distance) || !(policy.positionMm > 0) || !(policy.tangentRad > 0) || !Number.isFinite(policy.positionMm + policy.tangentRad) || !Number.isSafeInteger(policy.maxIntervals) || policy.maxIntervals < 1) throw new Error('Invalid verification policy.');
    const a = support(source), b = support(candidate);
    const interval = sourceInterval ?? a.domain;
    if (interval[0] < a.domain[0] || interval[1] > a.domain[1] || interval.some((v, i) => v !== b.domain[i])) throw new Error('Parameter domains do not correspond.');
    const breaks = [...new Set([...interval, ...a.breaks, ...b.breaks].filter(t => t >= interval[0] && t <= interval[1]))].sort((x, y) => x - y);
    const pending = breaks.slice(1).map((t, i) => [breaks[i], t]);
    let work = 0, positionBoundMm = 0, tangentBoundRad = 0;
    while (pending.length) {
      if (++work > policy.maxIntervals) throw new Error('Interval verification work budget exhausted.');
      const interval2 = pending.pop(), [lo, hi] = interval2, mid = lo + (hi - lo) / 2;
      if (!(mid > lo && mid < hi)) throw new Error('Parameter interval cannot be subdivided.');
      let accepted = false;
      try {
        const [, v, acceleration] = offset(a, interval2, distance), [, , ca] = evaluate(b, interval2), [p, mv] = offset(a, exact(mid), distance), [cp, cmv] = evaluate(b, exact(mid));
        const derivativeResidual = plus(minus(cmv, mv), scale(minus(ca, acceleration), [down(lo - mid), up(hi - mid)]));
        const delta = norm(derivativeResidual)[1];
        const position = add(exact(norm(minus(cp, p))[1]), mul(exact(delta), exact(Math.max(mid - lo, hi - mid))))[1];
        const crossResidual = sub(mul(v[0], derivativeResidual[1]), mul(v[1], derivativeResidual[0])), alignment = add(add(square(v[0]), square(v[1])), dot(v, derivativeResidual)), crossBound = Math.max(Math.abs(crossResidual[0]), Math.abs(crossResidual[1]));
        const angle = alignment[0] > 0 ? div(exact(crossBound), exact(alignment[0]))[1] : Infinity;
        if (position <= policy.positionMm && angle <= policy.tangentRad) {
          positionBoundMm = Math.max(positionBoundMm, position);
          tangentBoundRad = Math.max(tangentBoundRad, angle);
          accepted = true;
        }
        if (norm(minus(cp, p))[0] > policy.positionMm) throw new Error('Deviation exceeds the positional budget.');
      } catch (error) {
        if (error instanceof Error && error.message.includes('Deviation exceeds')) throw error;
      }
      if (!accepted) pending.push([lo, mid], [mid, hi]);
    }
    return { status: 'verified', positionBoundMm, tangentBoundRad, intervals: work };
  } catch (error) {
    return { status: 'blocked', reason: error instanceof Error ? error.message : 'Uncertified geometry.' };
  }
}
function reserveWork(work, count, bytes) {
  if (!work.allocation || !count) return;
  try {
    const total = count * bytes;
    if (!Number.isSafeInteger(total) || total < 0) throw Error('Native eligibility allocation overflow.');
    work.allocation(total);
  } catch (error) {
    work.memoryFailed = true;
    work.memoryFailure = error;
    throw error;
  }
}
function ownSupport(c, work) {
  reserveWork(work, 1, c.kind === 'line' ? 8192 : curvedSpanProofAllocation(c));
  return support(c);
}
function pairCapacity(work, needed) {
  if (needed > (work.pairCapacity ?? 0)) {
    reserveWork(work, needed - (work.pairCapacity ?? 0), 8192);
    work.pairCapacity = needed;
  }
}
function spend(work) {
  if (work.memoryFailed) throw work.memoryFailure;
  if (--work.left < 0) throw new Error('Native topology verification work budget exhausted.');
}
function patches(n, work) {
  reserveWork(work, n.spans.length, 2272);
  validateNative(n);
  if (!n.closed) throw new Error('Manufacturing topology requires closed cycles.');
  const result = [];
  for (const span of n.spans) {
    if (span.curve.kind === 'polyline') reserveWork(work, span.curve.vertices.length, 512);
    const supports =
      span.curve.kind === 'polyline'
        ? span.curve.vertices.slice(0, span.curve.closed ? void 0 : -1).map((v, i) => {
            reserveWork(work, 1, v.bulge ? bulgeProofAllocation() : 8192);
            return bulgeSupport(v.point, span.curve.kind === 'polyline' ? span.curve.vertices[(i + 1) % span.curve.vertices.length].point : v.point, v.bulge);
          })
        : [ownSupport(span.curve, work)];
    const pieces = [];
    for (const s of supports) {
      reserveWork(work, s.breaks.length, 2048);
      const [lo, hi] = span.curve.kind === 'polyline' ? s.domain : span.interval, breaks = [lo, ...s.breaks.filter(t => t > lo && t < hi), hi];
      const pending = breaks.slice(1).map((t, i) => [breaks[i], t]);
      while (pending.length) {
        spend(work);
        const interval = pending.shift(), v = evaluate(s, interval)[1];
        if (v.some(x => x[0] > 0 || x[1] < 0)) pieces.push({ support: s, interval, reversed: span.reversed });
        else {
          const [a, b] = interval, mid = a + (b - a) / 2;
          if (!(mid > a && mid < b)) throw new Error('Singular native boundary.');
          reserveWork(work, 2, 2048);
          pending.unshift([a, mid], [mid, b]);
        }
      }
    }
    if (span.reversed) pieces.reverse();
    result.push(...pieces);
  }
  if (result.length === 2) {
    reserveWork(work, 4, 2048);
    result.splice(0, 2, ...result.flatMap(split));
  }
  for (let i = 0; i < result.length; i++) {
    const a = result[i], b = result[(i + 1) % result.length], end = evaluate(a.support, exact(a.interval[a.reversed ? 0 : 1]))[0], start = evaluate(b.support, exact(b.interval[b.reversed ? 1 : 0]))[0];
    if (norm(minus(end, start))[1] > 1e-4) throw new Error('Independent native join/closure bound exceeds 0.0001 mm.');
  }
  return result;
}
function hull(p) {
  const [a, b] = p.interval, mid = a + (b - a) / 2;
  if (!Number.isFinite(mid) || !(a < mid && mid < b)) throw new Error('Native range requires a finite strict interior midpoint.');
  const [position, derivative] = evaluate(p.support, p.interval), center = evaluate(p.support, exact(mid))[0], centered = plus(center, scale(derivative, sub(p.interval, exact(mid))));
  const result = [
    [Math.max(position[0][0], centered[0][0]), Math.min(position[0][1], centered[0][1])],
    [Math.max(position[1][0], centered[1][0]), Math.min(position[1][1], centered[1][1])],
  ];
  if ([position, derivative, center, centered, result].some(v => v.some(([lo, hi]) => !Number.isFinite(lo) || !Number.isFinite(hi) || lo > hi))) throw new Error('Nonfinite or empty native range enclosure.');
  return result;
}
function velocity(p) {
  return scale(evaluate(p.support, p.interval)[1], exact(p.reversed ? -1 : 1));
}
function split(p) {
  const [a, b] = p.interval, mid = a + (b - a) / 2;
  if (!(mid > a && mid < b)) throw new Error('Unresolved native intersection/tangency.');
  const halves = [
    { ...p, interval: [a, mid] },
    { ...p, interval: [mid, b] },
  ];
  return p.reversed ? halves.reverse() : halves;
}
const nativeQueryArithmetic = Object.freeze({ up, down, exact, add, sub, mul, div, neg, square, sqrt, plus, minus, scale, dot, norm, support, arcAngularChart, bulgeSupport, evaluate, hull, split });
function separate(a, b, adjacent, work) {
  pairCapacity(work, 1);
  const pending = [[a, b, adjacent]];
  while (pending.length) {
    spend(work);
    const [a2, b2, join] = pending.pop(), ah = hull(a2), bh = hull(b2);
    if (ah.some((x, i) => x[1] < bh[i][0] || bh[i][1] < x[0])) continue;
    if (join) {
      const av = velocity(a2), bv = velocity(b2), am = av.map(x => (x[0] + x[1]) / 2), bm = bv.map(x => (x[0] + x[1]) / 2), an = Math.hypot(...am), bn = Math.hypot(...bm), witness = am.map((v, i) => exact(v / an + bm[i] / bn));
      if (dot(av, witness)[0] > 0 && dot(bv, witness)[0] > 0) continue;
    }
    const width = p => (p.interval[1] - p.interval[0]) / (p.support.domain[1] - p.support.domain[0]);
    pairCapacity(work, pending.length + 3);
    if (width(a2) >= width(b2)) {
      const [first, last] = split(a2);
      pending.push([first, b2, join === -1 ? -1 : 0], [last, b2, join === 1 ? 1 : 0]);
    } else {
      const [first, last] = split(b2);
      pending.push([a2, first, join === 1 ? 1 : 0], [a2, last, join === -1 ? -1 : 0]);
    }
  }
}
function integral(n, point, work) {
  const all = patches(n, work);
  const bound = p => {
    const [, v0] = evaluate(p.support, p.interval), position = hull(p), v = scale(v0, exact(p.reversed ? -1 : 1)), q = point ? minus(position, point) : position, numerator = sub(mul(q[0], v[1]), mul(q[1], v[0])), value = point ? div(numerator, add(square(q[0]), square(q[1]))) : numerator;
    return mul(value, sub(exact(p.interval[1]), exact(p.interval[0])));
  };
  reserveWork(work, all.length, 1024);
  const terms = all.map(p => ({ p, value: null }));
  while (true) {
    let sum = exact(0), largest = -1, width = -1;
    terms.forEach((term, i) => {
      try {
        term.value ??= bound(term.p);
      } catch {
        term.value = null;
      }
      const w = term.value ? term.value[1] - term.value[0] : Infinity;
      if (w > width) {
        width = w;
        largest = i;
      }
      if (term.value) sum = add(sum, term.value);
    });
    const allBound = terms.every(t => t.value);
    if (allBound && (!point ? sum[0] > 0 || sum[1] < 0 : (sum[0] > -Math.PI && sum[1] < Math.PI) || (sum[0] > Math.PI && sum[1] < 3 * Math.PI) || (sum[1] < -Math.PI && sum[0] > -3 * Math.PI))) return sum;
    spend(work);
    if (largest < 0) throw new Error('Unresolved native winding.');
    reserveWork(work, 2, 3072);
    const halves = split(terms[largest].p);
    terms.splice(largest, 1, ...halves.map(p => ({ p, value: null })));
  }
}
function nativeContourOrientation(n, maxWork = 1e5) {
  return integral(n, null, { left: maxWork })[0] > 0 ? 1 : -1;
}

function hasNoEligibleAnalyticCorners(n, hole, allocation) {
  const work = { left: 1e5, allocation };
  try {
    if (allocation) {
      const frame = sourceProofFrameAllocation([n]);
      if (frame === null) throw Error('Unsupported eligibility allocation family.');
      reserveWork(work, 1, frame);
    }
    if (!n.closed) return false;
    for (const span of n.spans) {
      const c = span.curve;
      if (c.kind !== 'spline') continue;
      for (let i = 0; i < c.knots.length;) {
        let j = i + 1;
        spend(work);
        while (c.knots[j] === c.knots[i]) {
          spend(work);
          j++;
        }
        const t = c.knots[i];
        if (j - i > c.degree && t > c.domain[0] && t < c.domain[1] && t >= span.interval[0] && t <= span.interval[1]) return false;
        i = j;
      }
    }
    const joins = patches(n, work);
    const area = integral(n, null, work);
    if (area[0] <= 0 && area[1] >= 0) return false;
    const orientation = area[0] > 0 ? 1 : -1;
    const tangent = (p, end) => {
      spend(work);
      const [lo, hi] = p.interval;
      const side = lo + (hi - lo) / 2;
      if (!(side > lo && side < hi)) throw Error('Unresolved native span');
      const t = p.interval[Number(end !== p.reversed)];
      return scale(evaluate(p.support, exact(t), side)[1], exact(p.reversed ? -1 : 1));
    };
    for (let i = 0; i < joins.length; i++) {
      const incoming = tangent(joins[i], true), outgoing = tangent(joins[(i + 1) % joins.length], false);
      if (dot(incoming, outgoing)[0] >= 0) continue;
      const turn = mul(sub(mul(incoming[0], outgoing[1]), mul(incoming[1], outgoing[0])), exact(orientation * (hole ? -1 : 1)));
      if (turn[0] <= 0) return false;
    }
    return true;
  } catch {
    if (work.memoryFailed) throw work.memoryFailure;
    return false;
  }
}

function contained(point, n, work) {
  const winding = integral(n, point, work);
  return winding[0] > Math.PI || winding[1] < -Math.PI;
}
function certifyMaterialTopology(parts, maxWork, coordinateLimit, allocation) {
  const work = { left: maxWork, allocation };
  try {
    if (allocation) {
      let borders = 0;
      for (const part of parts) borders += 1 + part.holes.length;
      reserveWork(work, borders, 4096);
      const contours = parts.flatMap(p => [p.outer.contour, ...p.holes.map(h => h.contour)]);
      const frame = sourceProofFrameAllocation(contours);
      if (frame === null) throw Error('Unsupported topology allocation family.');
      reserveWork(work, 1, frame);
    }
    if (!Number.isSafeInteger(maxWork) || maxWork < 1 || !parts.length) throw new Error('Invalid native topology budget/parts.');
    const ids = /* @__PURE__ */ new Set();
    const rings = parts.flatMap(part =>
      [part.outer, ...part.holes].map(border => {
        if (ids.has(border.id)) throw new Error('Native contour ownership is duplicated.');
        ids.add(border.id);
        return { part, border, patches: patches(border.contour, work) };
      }),
    );
    if (coordinateLimit !== void 0 && (!Number.isFinite(coordinateLimit) || coordinateLimit <= 0)) throw new Error('Invalid native coordinate envelope.');
    let patchCount = 0;
    for (const ring of rings) patchCount += ring.patches.length;
    reserveWork(work, patchCount, 2048);
    const ranges = [];
    for (let r = 0; r < rings.length; r++)
      for (let i = 0; i < rings[r].patches.length; i++) {
        spend(work);
        const patch = rings[r].patches[i], box = hull(patch);
        if (coordinateLimit !== void 0 && box.some(([lo, hi]) => lo < -coordinateLimit || hi > coordinateLimit)) throw new Error('Native coordinate envelope exceeds or straddles the bounded pilot range.');
        ranges.push({ ring: r, index: i, patch, box });
      }
    ranges.sort((a, b) => {
      spend(work);
      return a.box[0][0] - b.box[0][0] || a.ring - b.ring || a.index - b.index;
    });
    for (let i = 0; i < ranges.length; i++)
      for (let j = i + 1; j < ranges.length; j++) {
        spend(work);
        let a = ranges[i], b = ranges[j];
        if (b.box[0][0] > a.box[0][1]) break;
        if (a.box[1][1] < b.box[1][0] || b.box[1][1] < a.box[1][0]) continue;
        let adjacent = 0;
        if (a.ring === b.ring) {
          if (a.index > b.index) [a, b] = [b, a];
          adjacent = b.index === a.index + 1 ? 1 : a.index === 0 && b.index === rings[a.ring].patches.length - 1 ? -1 : 0;
        }
        separate(a.patch, b.patch, adjacent, work);
      }
    const point = n => {
      const s = n.spans[0], t = s.interval[s.reversed ? 1 : 0];
      if (s.curve.kind === 'polyline') return [exact(s.curve.vertices[0].point.x), exact(s.curve.vertices[0].point.y)];
      return evaluate(ownSupport(s.curve, work), exact(t))[0];
    };
    for (const part of parts) {
      for (let i = 0; i < part.holes.length; i++) {
        const h = part.holes[i].contour;
        if (!contained(point(h), part.outer.contour, work)) throw new Error('Native counter is outside its owner.');
        for (let j = 0; j < i; j++) if (contained(point(h), part.holes[j].contour, work) || contained(point(part.holes[j].contour), h, work)) throw new Error('Native counters have nested/overlapping ownership.');
      }
    }
    for (let i = 0; i < parts.length; i++)
      for (let j = 0; j < i; j++)
        for (const [a, b] of [
          [parts[i], parts[j]],
          [parts[j], parts[i]],
        ])
          if (contained(point(a.outer.contour), b.outer.contour, work) && !b.holes.some(h => contained(point(a.outer.contour), h.contour, work))) throw new Error('Native material parts overlap.');
    return { status: 'verified' };
  } catch (error) {
    if (work.memoryFailed) throw work.memoryFailure;
    return { status: 'blocked', reason: error instanceof Error ? error.message : 'Uncertified native topology.' };
  }
}
function nativeCircleRoots(c, interval, center, radius, maxWork = 1e5) {
  const s = support(c);
  const value = t => {
    const [p, v] = evaluate(s, t), q = minus(p, [exact(center.x), exact(center.y)]);
    return { f: sub(add(square(q[0]), square(q[1])), square(exact(radius))), df: mul(exact(2), dot(q, v)), speed: norm(v)[1] };
  };
  return isolateNativeRoots(s, interval, value, maxWork);
}
function isolateNativeRoots(s, interval, value, maxWork) {
  const work = { left: maxWork }, out = [], breaks = [interval[0], ...s.breaks.filter(t => t > interval[0] && t < interval[1]), interval[1]], pending = breaks.slice(1).map((t, i) => [breaks[i], t]);
  const sign = x => (x[0] > 0 ? 1 : x[1] < 0 ? -1 : 0);
  while (pending.length) {
    spend(work);
    let [a, b] = pending.pop();
    const bound = value([a, b]);
    if (sign(bound.f)) continue;
    if (sign(bound.df)) {
      const left = sign(value(exact(a)).f), right = sign(value(exact(b)).f);
      if (left && right && left === right) continue;
      if (left && right && left !== right) {
        while (true) {
          spend(work);
          const m = a + (b - a) / 2, whole = value([a, b]);
          if (!(m > a && m < b)) throw new Error('Unresolved native intersection.');
          if (mul(exact(whole.speed), sub(exact(b), exact(a)))[1] <= 2e-5) {
            out.push({ interval: [a, b], parameter: m });
            break;
          }
          const fm = value(exact(m)).f, n = sub(exact(m), div(fm, whole.df)), lo = Math.max(a, n[0]), hi = Math.min(b, n[1]);
          if (lo > hi) throw new Error('Inconsistent native intersection bracket.');
          if (hi - lo < (b - a) * 0.75) {
            a = lo;
            b = hi;
            continue;
          }
          const middle = sign(fm);
          if (!middle) throw new Error('Unresolved native intersection precision.');
          if (middle === left) a = m;
          else b = m;
        }
        continue;
      }
    }
    const mid = a + (b - a) / 2;
    if (!(mid > a && mid < b)) throw new Error('Tangent or ambiguous native intersection.');
    pending.push([a, mid], [mid, b]);
  }
  out.sort((a, b) => a.parameter - b.parameter);
  for (let i = 1; i < out.length; i++) if (out[i].interval[0] <= out[i - 1].interval[1]) throw new Error('Overlapping native intersection brackets.');
  return out;
}
function nativeOutsideDisk(c, t, center, radius) {
  const p = evaluate(support(c), exact(t))[0], q = minus(p, [exact(center.x), exact(center.y)]), f = sub(add(square(q[0]), square(q[1])), square(exact(radius)));
  if (f[0] > 0) return true;
  if (f[1] < 0) return false;
  throw new Error('Native boundary/cutter classification is uncertain.');
}
function nativePointInside(n, c, t, maxWork = 1e5) {
  return contained(evaluate(support(c), exact(t))[0], n, { left: maxWork });
}
function nativeBoundaryContainsPoint(n, p, maxWork = 1e5) {
  const work = { left: maxWork }, target = [exact(p.x), exact(p.y)];
  for (const span of n.spans) {
    const s = support(span.curve), pending = [[...span.interval]];
    while (pending.length) {
      spend(work);
      const interval = pending.pop(), [a, b] = interval, m = a + (b - a) / 2;
      for (const t of [a, m, b]) if (norm(minus(evaluate(s, exact(t))[0], target))[1] <= 1e-4) return true;
      const box = minus(evaluate(s, interval)[0], target);
      if (norm(box)[0] > 1e-4) continue;
      if (!(m > a && m < b)) break;
      pending.push([a, m], [m, b]);
    }
  }
  return false;
}
function nativeContainsCoordinate(n, p, maxWork = 1e5) {
  return contained([exact(p.x), exact(p.y)], n, { left: maxWork });
}
function nativeCurveCrossesSegment(c, interval, a, b, maxWork = 1e5) {
  const s = support(c), origin = [exact(a.x), exact(a.y)], direction = [sub(exact(b.x), exact(a.x)), sub(exact(b.y), exact(a.y))], den = add(square(direction[0]), square(direction[1]));
  if (den[0] <= 0) throw new Error('Degenerate native clearance segment.');
  const cross = v => sub(mul(direction[0], v[1]), mul(direction[1], v[0])), breaks = [interval[0], ...s.breaks.filter(t => t > interval[0] && t < interval[1]), interval[1]], pending = breaks.slice(1).map((t, i) => [breaks[i], t]), work = { left: maxWork };
  while (pending.length) {
    spend(work);
    const interval2 = pending.pop(), box = evaluate(s, interval2)[0];
    if (box.some((v, i) => v[1] < Math.min(i ? a.y : a.x, i ? b.y : b.x) || v[0] > Math.max(i ? a.y : a.x, i ? b.y : b.x))) continue;
    const q = minus(box, origin), side = cross(q), projection = div(dot(q, direction), den);
    if (side[0] > 0 || side[1] < 0 || projection[1] < 0 || projection[0] > 1) continue;
    const [lo, hi] = interval2, mid = lo + (hi - lo) / 2;
    if (!(mid > lo && mid < hi)) return true;
    pending.push([lo, mid], [mid, hi]);
  }
  return false;
}
function nativeCurvePointInsideQuad(c, t, corners) {
  if (corners.length !== 4 || corners.some(p => !Number.isFinite(p.x + p.y))) throw new Error('Invalid native clearance quadrilateral.');
  const point = evaluate(support(c), exact(t))[0];
  const sides = corners.map((a, i) => {
    const b = corners[(i + 1) % 4], u = [sub(exact(b.x), exact(a.x)), sub(exact(b.y), exact(a.y))], v = minus(point, [exact(a.x), exact(a.y)]);
    return sub(mul(u[0], v[1]), mul(u[1], v[0]));
  });
  if (sides.every(v => v[0] > 0) || sides.every(v => v[1] < 0)) return true;
  if (sides.some(v => v[0] > 0) && sides.some(v => v[1] < 0)) return false;
  throw new Error('Uncertain native quadrilateral classification.');
}
export {
  certifyMaterialTopology,
  certifyOffset,
  hasArcDegreeChart,
  nativeBoundaryContainsPoint,
  nativeCircleRoots,
  nativeContainsCoordinate,
  nativeContourOrientation,
  nativeCurveCrossesSegment,
  nativeCurvePointInsideQuad,
  nativeOutsideDisk,
  nativePointInside,
  nativeQueryArithmetic,
  registerDecodedArcDegrees,
  verifyBulgeLocus,
};

export { hasNoEligibleAnalyticCorners };

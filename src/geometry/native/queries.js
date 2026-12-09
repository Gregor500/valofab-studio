// Runtime mathematics and guards retained from Valofab 9e3c7408; type-only declarations removed.
import { bulgeProofAllocation, curvedSpanProofAllocation, sourceProofFrameAllocation } from './queryAllocation.js';
import { degreeEndpoints } from './arcAngles.js';
import { hasArcDegreeChart } from './verification.js';
import { validateNative } from './model.js';
import { nativeQueryArithmetic as a } from './verification.js';
import { engineeringDigest } from '../digest.js';
class Uncertain extends Error {}
class Invalid extends Error {}
class Budget {
  constructor(limit, ceiling = 2e5, allocation) {
    this.limit = limit;
    this.allocation = allocation;
    if (![2e5, 1e6].includes(ceiling) || !Number.isSafeInteger(limit) || limit < 1 || limit > ceiling) throw new Invalid('Invalid source work allowance.');
  }
  limit;
  allocation;
  used = 0;
  pairs = 0;
  memoryFailed = false;
  memoryFailure;
  /** Site-counted records, not a multiplier of the operation allowance. */
  rows(count, bytes) {
    if (!this.allocation || count === 0) return;
    try {
      const total = count * bytes;
      if (!Number.isSafeInteger(total) || total < 0) throw Error('Native source allocation overflow.');
      this.allocation(total);
    } catch (error) {
      this.memoryFailed = true;
      this.memoryFailure = error;
      throw error;
    }
  }
  spend() {
    if (++this.used > this.limit) throw new Uncertain('Native source work budget exhausted.');
  }
}
const finite = v => {
  if (v.some(([lo, hi]) => !Number.isFinite(lo) || !Number.isFinite(hi) || lo > hi)) throw new Uncertain('Nonfinite native query enclosure.');
  return v;
};
const midpoint = p => {
  const [lo, hi] = p.interval, mid = lo + (hi - lo) / 2;
  if (!Number.isFinite(mid) || !(lo < mid && mid < hi)) throw new Uncertain('Native query requires a finite strict interior midpoint on the same polynomial side.');
  return mid;
};
const pointKey = p => `point:${p.x}:${p.y}`;
function keys(c, interval) {
  if (c.kind === 'arc' && c.degreeChart) {
    const ends = degreeEndpoints(c.degreeChart);
    const endpointKey = degrees => {
      if (degrees % 90 !== 0) return void 0;
      const [x, y] = [
        [1, 0],
        [0, 1],
        [-1, 0],
        [0, -1],
      ][(((degrees / 90) % 4) + 4) % 4];
      const sum = (u, v) => {
        const s = u + v, b = s - u;
        return u - (s - b) + (v - b) === 0 ? s : void 0;
      };
      const px = sum(c.center.x, x * c.radius), py = sum(c.center.y, y * c.radius);
      return px === void 0 || py === void 0 ? void 0 : pointKey({ x: px, y: py });
    };
    return [interval[0] === 0 ? endpointKey(ends[0]) : void 0, interval[1] === 1 ? endpointKey(ends[1]) : void 0];
  }
  if (c.kind === 'line') return [interval[0] === 0 ? pointKey(c.a) : void 0, interval[1] === 1 ? pointKey(c.b) : void 0];
  if (c.kind === 'circle') {
    const key = `circle:${c.center.x}:${c.center.y}:${c.radius}`;
    return [interval[0] === 0 ? key : void 0, interval[1] === 2 * Math.PI ? key : void 0];
  }
  if (c.kind === 'ellipse' && c.domain[0] === 0 && c.domain[1] === 2 * Math.PI) {
    const key = `ellipse:${engineeringDigest(c)}`;
    return [interval[0] === 0 ? key : void 0, interval[1] === 2 * Math.PI ? key : void 0];
  }
  if (c.kind === 'spline') {
    const clamped = (t, start) => (start ? c.knots.slice(0, c.degree + 1) : c.knots.slice(-c.degree - 1)).every(k => k === t);
    return [clamped(interval[0], true) ? pointKey(c.controls[0]) : void 0, clamped(interval[1], false) ? pointKey(c.controls.at(-1)) : void 0];
  }
  return [void 0, void 0];
}
function periodic(c) {
  if (!(c.flags & 2)) return false;
  const p = c.degree, m = c.controls.length - p;
  if (m <= p) return false;
  for (let i = 0; i < p; i++) if (c.controls[i].x !== c.controls[m + i].x || c.controls[i].y !== c.controls[m + i].y || (c.weights?.[i] ?? 1) !== (c.weights?.[m + i] ?? 1)) return false;
  const dyadic = x => {
    const b = new DataView(new ArrayBuffer(8));
    b.setFloat64(0, x);
    const bits = b.getBigUint64(0), e = Number((bits >> 52n) & 2047n), f = bits & ((1n << 52n) - 1n);
    return [(bits >> 63n ? -1n : 1n) * (e ? f + (1n << 52n) : f), e ? e - 1075 : -1074];
  };
  const values = c.knots.map(dyadic), exponent = Math.min(...values.map(v => v[1]));
  const k = values.map(([n, e]) => n << BigInt(e - exponent)), delta = k[m] - k[0];
  return delta > 0n && k.slice(0, 2 * p + 1).every((v, i) => k[i + m] - v === delta) && c.domain[0] === c.knots[p] && c.domain[1] === c.knots[c.controls.length];
}
function initial(n, work) {
  if (work.allocation) work.rows(n.spans.length, 2 * 640 + 3 * 160 + 512);
  try {
    validateNative(n);
  } catch (error) {
    throw new Invalid(error instanceof Error ? error.message : String(error));
  }
  const result = [];
  const supports = /* @__PURE__ */ new Map();
  const periodicKeys = /* @__PURE__ */ new Map();
  for (const span of n.spans) {
    const c = span.curve;
    const spanAllocation = curvedSpanProofAllocation(c);
    if (spanAllocation) work.rows(1, spanAllocation);
    midpoint({ interval: span.interval });
    const unitBezier =
      c.kind === 'spline' &&
      c.controls.length === c.degree + 1 &&
      c.knots.length === 2 * (c.degree + 1) &&
      span.interval[0] === c.domain[0] &&
      span.interval[1] === c.domain[1] &&
      c.knots.slice(0, c.degree + 1).every(t => t === c.domain[0]) &&
      c.knots.slice(c.degree + 1).every(t => t === c.domain[1]);
    const queryCurve = unitBezier && c.kind === 'spline' ? { ...c, domain: [0, 1], knots: c.knots.map((_, i) => (i <= c.degree ? 0 : 1)) } : c;
    const queryInterval = unitBezier ? [0, 1] : span.interval;
    const knotCounts = /* @__PURE__ */ new Map();
    if (c.kind === 'spline') {
      for (const t of c.knots) {
        work.spend();
        knotCounts.set(t, (knotCounts.get(t) ?? 0) + 1);
      }
      for (const _control of c.controls) work.spend();
      for (let i = 0; i < c.knots.length;) {
        let j = i + 1;
        while (c.knots[j] === c.knots[i]) j++;
        const t = c.knots[i];
        if (j - i > c.degree && t > c.domain[0] && t < c.domain[1] && t >= span.interval[0] && t <= span.interval[1]) throw new Uncertain('Discontinuous repeated knot has no explicit one-sided native span ownership.');
        i = j;
      }
    }
    let immutableCounts;
    if (c.kind === 'spline') {
      const counts = /* @__PURE__ */ Object.create(null);
      if (unitBezier) {
        work.spend();
        counts[0] = counts[1] = c.degree + 1;
      } else
        for (const [k, v] of knotCounts) {
          work.spend();
          counts[k] = v;
        }
      immutableCounts = Object.freeze(counts);
    }
    const items = [];
    if (c.kind === 'polyline') {
      for (let i = 0; i < c.vertices.length - (c.closed ? 0 : 1); i++) {
        work.spend();
        work.rows(1, c.vertices[i].bulge === 0 ? 8192 : bulgeProofAllocation());
        const v = c.vertices[i], next = c.vertices[(i + 1) % c.vertices.length];
        if (v.point.x === next.point.x && v.point.y === next.point.y) throw new Invalid('Native polyline has an authored zero edge.');
        const curve = { kind: 'line', a: v.point, b: next.point };
        items.push({ support: v.bulge === 0 ? a.support(curve) : a.bulgeSupport(v.point, next.point, v.bulge), interval: [0, 1], reversed: span.reversed, curve: v.bulge === 0 ? curve : c, startKey: pointKey(v.point), endKey: pointKey(next.point) });
      }
    } else {
      work.spend();
      work.rows(1, 8192);
      const identity = `${unitBezier ? 'unit-bezier:' : 'native:'}${engineeringDigest(c)}`;
      let s = hasArcDegreeChart(c) ? void 0 : supports.get(identity);
      if (!s) {
        s = a.support(queryCurve);
        if (!hasArcDegreeChart(c)) supports.set(identity, s);
      }
      if (c.kind !== 'line') work.rows(s.breaks.length, 2048);
      const breaks = [queryInterval[0], ...s.breaks.filter(t => t > queryInterval[0] && t < queryInterval[1]), queryInterval[1]];
      let [startKey, endKey] = keys(c, span.interval);
      if (c.kind === 'spline' && periodic(c)) {
        const seam = periodicKeys.get(identity) ?? /* @__PURE__ */ Symbol('proved-periodic-seam');
        periodicKeys.set(identity, seam);
        if (span.interval[0] === c.domain[0]) startKey = seam;
        if (span.interval[1] === c.domain[1]) endKey = seam;
      }
      const corners = /* @__PURE__ */ new Map();
      if (c.kind === 'spline') {
        for (const t of breaks.slice(1, -1)) if (knotCounts.get(t) === c.degree) corners.set(t, /* @__PURE__ */ Symbol('authored-C0-knot'));
      }
      for (let i = 1; i < breaks.length; i++) {
        work.spend();
        items.push({ support: s, interval: [breaks[i - 1], breaks[i]], reversed: span.reversed, curve: c, knotCounts: immutableCounts, startKey: i === 1 ? startKey : corners.get(breaks[i - 1]), endKey: i === breaks.length - 1 ? endKey : corners.get(breaks[i]) });
      }
    }
    if (span.reversed) items.reverse();
    for (const p of items) {
      midpoint(p);
      result.push(p);
    }
  }
  return result;
}
function split(p, work) {
  work.spend();
  work.rows(2, 2048);
  const mid = midpoint(p);
  const lo = { ...p, interval: [p.interval[0], mid], endKey: void 0 }, hi = { ...p, interval: [mid, p.interval[1]], startKey: void 0 };
  return p.reversed ? [hi, lo] : [lo, hi];
}
function endpoint(p, end, work) {
  work.spend();
  const t = p.interval[Number(end !== p.reversed)];
  return finite(a.evaluate(p.support, a.exact(t), midpoint(p))[0]);
}
function range(p, work) {
  work.spend();
  return finite(a.hull(p));
}
function velocity(p, work) {
  work.spend();
  return finite(a.scale(a.evaluate(p.support, p.interval, midpoint(p))[1], a.exact(p.reversed ? -1 : 1)));
}
function sameJoin(p, q) {
  const t = p.interval[p.reversed ? 0 : 1], u = q.interval[q.reversed ? 1 : 0];
  if (p.support === q.support && t === u) {
    return p.curve.kind !== 'spline' || (p.knotCounts?.[t] ?? 0) <= p.curve.degree;
  }
  const x = p.reversed ? p.startKey : p.endKey, y = q.reversed ? q.endKey : q.startKey;
  return x !== void 0 && x === y;
}
function projection(vectors) {
  const centers = vectors.map(v => v.map(x => x[0] + (x[1] - x[0]) / 2));
  return [a.exact(centers.reduce((sum, v) => sum + v[0] / Math.hypot(...v), 0)), a.exact(centers.reduce((sum, v) => sum + v[1] / Math.hypot(...v), 0))];
}
function cone(vectors) {
  const w = projection(vectors);
  if (!w.every(x => Number.isFinite(x[0]))) return false;
  return vectors.every(v => {
    const forward = a.dot(v, w), sideways = a.sub(a.mul(v[0], w[1]), a.mul(v[1], w[0]));
    return forward[0] > Math.max(Math.abs(sideways[0]), Math.abs(sideways[1]));
  });
}
function integers(values) {
  const bits = new DataView(new ArrayBuffer(8));
  const parts = values.map(x => {
    bits.setFloat64(0, x);
    const b = bits.getBigUint64(0), e = Number((b >> 52n) & 2047n), f = b & ((1n << 52n) - 1n);
    return [(b >> 63n ? -1n : 1n) * (e ? f + (1n << 52n) : f), e ? e - 1075 : -1074];
  });
  const exponent = Math.min(0, ...parts.map(v => v[1]));
  return parts.map(([n, e]) => n << BigInt(e - exponent));
}
const orient = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
const onSegment = (p, q, r) => orient(p, q, r) === 0n && r.every((v, i) => (v - p[i]) * (v - q[i]) <= 0n);
function lineContactFree(p, q, work) {
  if (p.curve.kind !== 'line' || q.curve.kind !== 'line') return void 0;
  work.spend();
  const [unit, ...v] = integers([
    1,
    ...[p, q].flatMap(s => {
      const c2 = s.curve;
      return [c2.a.x, c2.a.y, c2.b.x, c2.b.y, ...s.interval];
    }),
  ]);
  const point = (i, t) => [v[i] * unit + (v[i + 2] - v[i]) * t, v[i + 1] * unit + (v[i + 3] - v[i + 1]) * t];
  const a2 = point(0, v[4]), b = point(0, v[5]), c = point(6, v[10]), d = point(6, v[11]);
  const end = p.reversed ? a2 : b, start = q.reversed ? d : c;
  if (end[0] === start[0] && end[1] === start[1]) return true;
  return !(orient(a2, b, c) * orient(a2, b, d) < 0n && orient(c, d, a2) * orient(c, d, b) < 0n) && !onSegment(a2, b, c) && !onSegment(a2, b, d) && !onSegment(c, d, a2) && !onSegment(c, d, b);
}
function lineArcHalfPlane(p, q, work) {
  const l = p.curve.kind === 'line' ? p : q, r = l === p ? q : p;
  if (l.curve.kind !== 'line' || r.curve.kind !== 'arc' || hasArcDegreeChart(r.curve)) return false;
  work.spend();
  const c = r.curve, line = l.curve;
  const [unit, start, sweep, lo, hi, pi, ax, ay, bx, by, cx, cy, radius] = integers([1, c.start, c.sweep, ...r.interval, Math.PI, line.a.x, line.a.y, line.b.x, line.b.y, c.center.x, c.center.y, c.radius]);
  const angles = [start * unit + sweep * lo, start * unit + sweep * hi], low = angles[0] < angles[1] ? angles[0] : angles[1], high = angles[0] > angles[1] ? angles[0] : angles[1];
  const upper = low >= 0n && high <= pi * unit && ay <= cy && by <= cy, lower = low >= -pi * unit && high <= 0n && ay >= cy && by >= cy;
  if (!upper && !lower) return false;
  if (low > 0n || high < 0n) return true;
  const zero = [cx + radius, cy], a2 = [ax, ay], b = [bx, by];
  if (!onSegment(a2, b, zero)) return true;
  const lineEnd = l === p, arcEnd = r === p, li = Number(lineEnd !== l.reversed), ri = Number(arcEnd !== r.reversed);
  if (l.interval[li] !== li) return false;
  const incident = li ? b : a2;
  return incident[0] === zero[0] && incident[1] === zero[1] && angles[ri] === 0n;
}
function lineInsideArcDisk(p, q, work) {
  const l = p.curve.kind === 'line' ? p : q, r = l === p ? q : p;
  if (l.curve.kind !== 'line' || (r.curve.kind !== 'arc' && r.curve.kind !== 'circle')) return false;
  work.spend();
  const [unit, ax, ay, bx, by, lo, hi, cx, cy, radius] = integers([1, l.curve.a.x, l.curve.a.y, l.curve.b.x, l.curve.b.y, ...l.interval, r.curve.center.x, r.curve.center.y, r.curve.radius]);
  const radiusSquared = (radius * unit) ** 2n;
  return [lo, hi].every(t => {
    const x = (ax - cx) * unit + (bx - ax) * t, y = (ay - cy) * unit + (by - ay) * t;
    return x * x + y * y < radiusSquared;
  });
}
function contactFree(p, q, work) {
  const lines = lineContactFree(p, q, work);
  if (lines !== void 0) {
    if (!lines) throw new Invalid('Native incident LINE branches intersect or overlap.');
    return true;
  }
  if (lineArcHalfPlane(p, q, work) || lineInsideArcDisk(p, q, work)) return true;
  const pending = [[p, q]];
  while (pending.length) {
    work.spend();
    work.pairs++;
    const [x, y] = pending.pop(), hx = range(x, work), hy = range(y, work);
    if (hx.some((v, i) => v[1] < hy[i][0] || hy[i][1] < v[0])) continue;
    const width = h => Math.max(...h.map(([lo, hi]) => hi - lo));
    if (width(hx) >= width(hy)) {
      const [a2, b] = split(x, work);
      pending.push([a2, y], [b, y]);
    } else {
      const [a2, b] = split(y, work);
      pending.push([x, a2], [x, b]);
    }
  }
  return true;
}
function proximityContinuation(p, q, work) {
  const vectors = [velocity(p, work), velocity(q, work)], w = projection(vectors);
  if (!w.every(x => Number.isFinite(x[0]))) return false;
  const gap = a.minus(endpoint(q, false, work), endpoint(p, true, work)), distance = a.norm(gap), overlap = Math.max(0, a.dot(a.scale(gap, a.exact(-1)), w)[1]);
  if (distance[1] > 1e-4) return false;
  for (const v of vectors) {
    const advance = a.dot(v, w);
    if (!(advance[0] > 0)) return false;
    const reach = a.div(a.mul(a.exact(overlap), a.norm(v)), advance);
    if (a.add(distance, reach)[1] > 1e-4) return false;
  }
  if (!(a.dot(gap, w)[0] > 0) && !contactFree(p, q, work)) return false;
  pointClearance(p, endpoint(q, true, work), work);
  pointClearance(q, endpoint(p, false, work), work);
  return true;
}
function pointClearance(p, point, work) {
  const pending = [p];
  while (pending.length) {
    const q = pending.pop(), distance = a.norm(a.minus(range(q, work), point));
    if (distance[0] > 1e-4) continue;
    if (distance[1] <= 1e-4) throw new Invalid('Adjacent authored branches double back within 0.0001 mm.');
    pending.push(...split(q, work));
  }
}
function authoredCorner(p, q, work) {
  const endKey = p.reversed ? p.startKey : p.endKey, startKey = q.reversed ? q.endKey : q.startKey;
  if (!endKey || endKey !== startKey) return false;
  const av = velocity(p, work), bv = velocity(q, work), centers = [av, bv].map(v => v.map(x => x[0] + (x[1] - x[0]) / 2));
  const w = [a.exact(centers.reduce((s, v) => s + v[0] / Math.hypot(...v), 0)), a.exact(centers.reduce((s, v) => s + v[1] / Math.hypot(...v), 0))];
  if (!(a.dot(av, w)[0] > 0 && a.dot(bv, w)[0] > 0)) return false;
  pointClearance(p, endpoint(q, true, work), work);
  pointClearance(q, endpoint(p, false, work), work);
  return true;
}
function regular(all, work) {
  work.rows(all.length, 512);
  const pending = [...all].reverse(), result = [];
  while (pending.length) {
    const p = pending.pop();
    if (cone([velocity(p, work)])) result.push(p);
    else pending.push(...split(p, work).reverse());
  }
  return result.length < 3 ? result.flatMap(p => split(p, work)) : result;
}
function makeLocalCover(all, work, allowWrap, unitTangents = false) {
  const union = (p, q) => [
    [Math.min(p[0][0], q[0][0]), Math.max(p[0][1], q[0][1])],
    [Math.min(p[1][0], q[1][0]), Math.max(p[1][1], q[1][1])],
  ];
  const build = (lo, hi) => {
    work.spend();
    work.rows(1, 1024);
    if (hi - lo === 1) {
      let value = velocity(all[lo], work);
      if (unitTangents) {
        work.spend();
        const speed = a.norm(value);
        if (!(speed[0] > 0)) throw new Uncertain('Directed graph tangent normalization is singular');
        value = a.scale(value, a.div(a.exact(1), speed));
      }
      return { lo, hi, value };
    }
    const mid = (lo + hi) >>> 1, left = build(lo, mid), right = build(mid, hi);
    return { lo, hi, value: union(left.value, right.value), left, right };
  };
  const root = build(0, all.length);
  work.rows(all.length + 1, 160);
  const discontinuities = [0];
  for (let i = 0; i < all.length; i++) {
    work.spend();
    discontinuities.push(discontinuities[i] + Number(!sameJoin(all[i], all[(i + 1) % all.length])));
  }
  const get = (n, lo, hi) => {
    work.spend();
    if (hi <= n.lo || lo >= n.hi) return void 0;
    if (lo <= n.lo && n.hi <= hi) return n.value;
    if (hi <= n.left.hi) return get(n.left, lo, hi);
    if (lo >= n.right.lo) return get(n.right, lo, hi);
    const l = get(n.left, lo, hi), r = get(n.right, lo, hi);
    return l && r ? union(l, r) : (l ?? r);
  };
  return (i, j) => {
    const forward = get(root, i, j + 1);
    if (discontinuities[j] === discontinuities[i] && cone([forward])) return true;
    if (!allowWrap) return false;
    return discontinuities[all.length] - discontinuities[j] + discontinuities[i] === 0 && cone([union(get(root, j, all.length), get(root, 0, i + 1))]);
  };
}
function localCover(all, work) {
  return makeLocalCover(all, work, true);
}
function forwardCover(all, work) {
  return makeLocalCover(all, work, false, true);
}
function certifyJoins(all, work) {
  for (let i = 0; i < all.length; i++) {
    const p = all[i], q = all[(i + 1) % all.length];
    const distance = a.norm(a.minus(endpoint(p, true, work), endpoint(q, false, work)));
    if (distance[0] > 1e-4) throw new Invalid('Native source is open beyond 0.0001 mm.');
    if (distance[1] > 1e-4) throw new Uncertain('Native closure straddles 0.0001 mm.');
    if (!sameJoin(p, q) && !proximityContinuation(p, q, work)) throw new Uncertain('Native proximity seam has no certified local continuation.');
  }
}
function shortLines(all, work) {
  for (const p of all)
    if (p.curve.kind === 'line') {
      const length = a.norm(a.minus(endpoint(p, true, work), endpoint(p, false, work)));
      if (length[1] <= 1e-4) throw new Invalid('Native source has an authored zero or short LINE edge.');
      if (length[0] <= 1e-4) throw new Uncertain('Authored LINE length straddles 0.0001 mm.');
    }
}
function separate(p, q, join, work) {
  const pending = [[p, q, join]];
  while (pending.length) {
    work.spend();
    work.pairs++;
    const [p2, q2, joined] = pending.pop(), ph = range(p2, work), qh = range(q2, work);
    if (a.norm(a.minus(ph, qh))[0] > 1e-4) continue;
    if (joined && sameJoin(p2, q2) && cone([velocity(p2, work), velocity(q2, work)])) continue;
    if (joined && sameJoin(p2, q2) && authoredCorner(p2, q2, work)) continue;
    if (joined && !sameJoin(p2, q2) && proximityContinuation(p2, q2, work)) continue;
    if (!joined && a.norm(a.minus(ph, qh))[1] <= 1e-4) throw new Invalid('Native boundaries contact or approach within 0.0001 mm.');
    const width = h => Math.max(h[0][1] - h[0][0], h[1][1] - h[1][0]);
    if (width(ph) >= width(qh)) {
      const [first, last] = split(p2, work);
      pending.push([first, q2, false], [last, q2, joined]);
    } else {
      const [first, last] = split(q2, work);
      pending.push([p2, first, joined], [p2, last, false]);
    }
  }
}
function boundsTree(all, work) {
  const build = (lo, hi) => {
    work.spend();
    work.rows(1, 1024);
    if (hi - lo === 1) return { lo, hi, bounds: range(all[lo], work) };
    const mid = lo + Math.floor((hi - lo) / 2), left = build(lo, mid), right = build(mid, hi);
    return { lo, hi, bounds: [0, 1].map(axis => [Math.min(left.bounds[axis][0], right.bounds[axis][0]), Math.max(left.bounds[axis][1], right.bounds[axis][1])]), children: [left, right] };
  };
  return build(0, all.length);
}
function separateTrees(left, right, leaf, work) {
  work.spend();
  work.pairs++;
  if (a.norm(a.minus(left.bounds, right.bounds))[0] > 1e-4) return;
  if (!left.children && !right.children) {
    leaf(left.lo, right.lo);
    return;
  }
  if (left.children && (!right.children || left.hi - left.lo >= right.hi - right.lo)) {
    for (const child of left.children) separateTrees(child, right, leaf, work);
  } else {
    for (const child of right.children) separateTrees(left, child, leaf, work);
  }
}
function selfTree(root, leaf, work) {
  work.spend();
  if (!root.children) return;
  const [left, right] = root.children;
  selfTree(left, leaf, work);
  separateTrees(left, right, leaf, work);
  selfTree(right, leaf, work);
}
function integral(all, point, work, maxAreaWidth = Infinity) {
  const origin = point ?? endpoint(all[0], false, work);
  let residual = a.exact(0);
  for (let i = 0; i < all.length; i++) {
    work.spend();
    const p = all[i], q = all[(i + 1) % all.length];
    if (sameJoin(p, q)) continue;
    const end = endpoint(p, true, work), gap = a.norm(a.minus(endpoint(q, false, work), end)), radius = a.norm(a.minus(end, origin));
    let error;
    if (point) {
      const clearance = a.sub(radius, gap);
      if (!(clearance[0] > 0)) throw new Uncertain('Containment intersects a native closure neighborhood.');
      error = a.div(gap, clearance);
    } else error = a.mul(a.exact(0.5), a.mul(a.add(radius, gap), gap));
    residual = a.add(residual, [-error[1], error[1]]);
  }
  const term = p => {
    work.spend();
    if (!point) {
      work.spend();
      const mid = midpoint(p),
        whole = a.evaluate(p.support, p.interval, mid),
        center = a.evaluate(p.support, a.exact(mid), mid),
        cross2 = (u, v2) => a.sub(a.mul(u[0], v2[1]), a.mul(u[1], v2[0])),
        q2 = a.minus(center[0], origin),
        f2 = a.mul(a.exact(0.5), cross2(q2, center[1])),
        df = a.mul(a.exact(0.5), cross2(q2, center[2])),
        ddf = a.mul(a.exact(0.5), a.add(cross2(whole[1], whole[2]), cross2(a.minus(whole[0], origin), whole[3]))),
        left = a.sub(a.exact(mid), a.exact(p.interval[0])),
        right = a.sub(a.exact(p.interval[1]), a.exact(mid)),
        width = a.sub(a.exact(p.interval[1]), a.exact(p.interval[0])),
        moment = a.mul(a.exact(0.5), a.sub(a.square(right), a.square(left))),
        cube = v2 => a.mul(a.square(v2), v2),
        remainder = a.div(a.mul(a.exact(Math.max(Math.abs(ddf[0]), Math.abs(ddf[1]))), a.add(cube(left), cube(right))), a.exact(6)),
        value3 = a.add(a.add(a.mul(f2, width), a.mul(df, moment)), [-remainder[1], remainder[1]]);
      if (value3.some(x => !Number.isFinite(x))) throw new Uncertain('Unbounded native integral.');
      return a.mul(value3, a.exact(p.reversed ? -1 : 1));
    }
    const position = range(p, work), derivative = a.evaluate(p.support, p.interval, midpoint(p))[1], v = a.scale(derivative, a.exact(p.reversed ? -1 : 1)), q = a.minus(position, origin), cross = a.sub(a.mul(q[0], v[1]), a.mul(q[1], v[0]));
    const f = point ? a.div(cross, a.add(a.square(q[0]), a.square(q[1]))) : a.mul(a.exact(0.5), cross);
    const value2 = a.mul(f, a.sub(a.exact(p.interval[1]), a.exact(p.interval[0])));
    if (value2.some(x => !Number.isFinite(x))) throw new Uncertain('Unbounded native integral.');
    return value2;
  };
  const value = p => {
    try {
      return term(p);
    } catch (error) {
      if (point && error instanceof Error && error.message.includes('denominator')) return null;
      throw error;
    }
  };
  work.rows(all.length, 1024);
  const terms = all.map(p => ({ p, value: value(p) }));
  while (true) {
    let sum = [...residual], largest = 0, width = -1;
    for (let i = 0; i < terms.length; i++) {
      work.spend();
      const v = terms[i].value;
      if (v) sum = a.add(sum, v);
      const uncertainty = v ? v[1] - v[0] : Infinity;
      if (uncertainty > width) {
        largest = i;
        width = uncertainty;
      }
    }
    if (
      terms.every(t => t.value) &&
      (point !== null || sum[1] - sum[0] <= maxAreaWidth) &&
      (point ? (sum[0] > -Math.PI && sum[1] < Math.PI) || (sum[0] > Math.PI && sum[1] < 3 * Math.PI) || (sum[0] > -3 * Math.PI && sum[1] < -Math.PI) : sum[0] > 0.01 || sum[1] < -0.01 || (sum[0] >= -0.01 && sum[1] <= 0.01))
    )
      return sum;
    work.rows(2, 1024);
    terms.splice(largest, 1, ...split(terms[largest].p, work).map(p => ({ p, value: value(p) })));
  }
}
function box(all, work) {
  const result = [
    [Infinity, -Infinity],
    [Infinity, -Infinity],
  ];
  for (const p of all) {
    const h = range(p, work);
    for (let i = 0; i < 2; i++) {
      result[i][0] = Math.min(result[i][0], h[i][0]);
      result[i][1] = Math.max(result[i][1], h[i][1]);
    }
  }
  return finite(result);
}
function failure(error, work) {
  const message = error instanceof Error ? error.message : String(error);
  return { status: 'blocked', code: work.used > work.limit ? 'work-budget' : error instanceof Invalid ? 'invalid' : 'inconclusive', message, work: work.used, pairs: work.pairs };
}
function nativeEndpoints(n) {
  try {
    const work = new Budget(2e5), all = initial(n, work);
    return { status: 'verified', start: endpoint(all[0], false, work), end: endpoint(all.at(-1), true, work) };
  } catch (error) {
    return { status: 'blocked', message: String(error) };
  }
}

function queryNativeContour(n, maxWork = 2e5, maxAreaWidth = Infinity) {
  const work = new Budget(maxWork);
  let stage = 'regularity';
  try {
    if (!(maxAreaWidth > 0)) throw new Invalid('Area precision must be positive.');
    if (!n.closed) throw new Invalid('Native area requires a closed source.');
    const all = regular(initial(n, work), work);
    stage = 'closure';
    certifyJoins(all, work);
    stage = 'bounds/area';
    return { status: 'verified', bounds: box(all, work), area: integral(all, null, work, maxAreaWidth), work: work.used };
  } catch (error) {
    const result = failure(error, work);
    return { ...result, message: `${stage}: ${result.message}` };
  }
}
function certifyNativeSource(input, maxWork = 2e5, allocation) {
  const work = new Budget(maxWork, 2e5, allocation);
  let stage = 'inventory';
  try {
    if (allocation) {
      const curved = input.some(item => item.contour.spans.some(({ curve: c }) => c.kind !== 'line' && (c.kind !== 'polyline' || c.vertices.some(v => v.bulge !== 0))));
      if (!curved) work.rows(1, 1048576);
      else {
        work.rows(input.length, 256);
        const frame = sourceProofFrameAllocation(input.map(item => item.contour));
        if (frame === null) throw new Invalid('Unsupported native source allocation family.');
        work.rows(1, frame);
      }
    }
    work.rows(input.length, 4096);
    work.rows(input.length * input.length, 256);
    if (!input.length || input.length > 100 || new Set(input.map(c => c.id)).size !== input.length) throw new Invalid('Invalid native source contour inventory.');
    const rings = input.map((c, index) => {
      stage = `contour ${index} regularity/closure`;
      if (!c.contour.closed) throw new Invalid('Open native source contour.');
      const raw = initial(c.contour, work);
      shortLines(raw, work);
      const all = regular(raw, work);
      certifyJoins(all, work);
      stage = `contour ${index} bounds/area`;
      const bounds = box(all, work), area = integral(all, null, work);
      if (area[0] <= 0.01 && area[1] >= -0.01) throw new Invalid('Native source area is not greater than 0.01 mm\xB2.');
      return { c, all, bounds, area, tree: boundsTree(all, work) };
    });
    for (let k = 0; k < rings.length; k++) {
      const ring = rings[k];
      stage = `contour ${k} self relationships (${ring.all.length} patches)`;
      const local = localCover(ring.all, work);
      selfTree(
        ring.tree,
        (i, j) => {
          if (local(i, j)) return;
          if (i === 0 && j === ring.all.length - 1) separate(ring.all[j], ring.all[i], true, work);
          else separate(ring.all[i], ring.all[j], j === i + 1, work);
        },
        work,
      );
      for (let j = k + 1; j < rings.length; j++) {
        stage = `contours ${k}/${j} separation (${ring.all.length}/${rings[j].all.length} patches)`;
        separateTrees(ring.tree, rings[j].tree, (i, h) => separate(ring.all[i], rings[j].all[h], false, work), work);
      }
    }
    stage = 'containment';
    const owners = rings.map((ring, i) =>
      rings.flatMap((outer, j) => {
        if (i === j) return [];
        work.spend();
        const point = endpoint(ring.all[0], false, work);
        if (a.norm(a.minus(outer.bounds, point))[0] > 1e-4) return [];
        const winding = integral(outer.all, point, work);
        return winding[0] > Math.PI || winding[1] < -Math.PI ? [j] : [];
      }),
    );
    const contours = rings.map((ring, i) => {
      const list = owners[i], parents = list.filter(j => owners[j].length === list.length - 1);
      if (list.length && parents.length !== 1) throw new Uncertain('Ambiguous native containment parent.');
      const role = ring.c.manualRole ?? (list.length % 2 ? 'hole' : 'perimeter');
      if (role !== 'perimeter' && role !== 'hole') throw new Invalid('Invalid native manual source role.');
      return { id: ring.c.id, bounds: ring.bounds, area: ring.area, depth: list.length, parentId: parents.length ? rings[parents[0]].c.id : null, role };
    });
    const total = [
      [Math.min(...contours.map(c => c.bounds[0][0])), Math.max(...contours.map(c => c.bounds[0][1]))],
      [Math.min(...contours.map(c => c.bounds[1][0])), Math.max(...contours.map(c => c.bounds[1][1]))],
    ];
    if (total.some(v => v[0] < -1e5 || v[1] > 1e5 || a.sub(a.exact(v[1]), a.exact(v[0]))[1] > 3e3)) throw new Uncertain('Native source bound exceeds or straddles the 3000 mm / 100000 mm envelope.');
    return { status: 'verified', contours, work: work.used, pairs: work.pairs };
  } catch (error) {
    if (work.memoryFailed) throw work.memoryFailure;
    const result = failure(error, work);
    return { ...result, message: `${stage}: ${result.message}` };
  }
}
function nativeEndpointDistance(p, q) {
  return a.norm(a.minus(p, q));
}
const nativeArrangementPrimitives = Object.freeze({ Budget, Invalid, Uncertain, initial, regular, shortLines, certifyJoins, localCover, forwardCover, separate, boundsTree, endpoint, range, velocity, split, midpoint, sameJoin, integral, box, failure });
export { certifyNativeSource, nativeArrangementPrimitives, nativeEndpointDistance, nativeEndpoints, queryNativeContour };

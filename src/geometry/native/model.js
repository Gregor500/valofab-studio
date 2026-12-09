// Runtime mathematics and guards retained from Valofab 9e3c7408; type-only declarations removed.
import { requireImportBudget, checkImportExpansion, importSum, importProduct } from '../sourceCapacity.js';
import { degreeRadians, withDegreeChart } from './arcAngles.js';
const TAU = Math.PI * 2;
const finite = x => Number.isFinite(x) && Math.abs(x) <= 1e8;
const point = p => p && finite(p.x) && finite(p.y) && Object.keys(p).sort().join(',') === 'x,y';
const fields = (value, expected) => Object.keys(value).sort().join(',') === [...expected].sort().join(',');
function validateCurve(c) {
  const bad = () => {
    throw new Error('Invalid native curve definition.');
  };
  if (!c || typeof c !== 'object') bad();
  const keys = {
    line: ['kind', 'a', 'b'],
    circle: ['kind', 'center', 'radius'],
    arc: ['kind', 'center', 'radius', 'start', 'sweep'],
    ellipse: ['kind', 'center', 'major', 'ratio', 'normal', 'domain'],
    spline: ['kind', 'degree', 'controls', 'knots', 'weights', 'domain', 'flags', 'fit', 'startTangent', 'endTangent', 'tolerances'],
    polyline: ['kind', 'sourceType', 'closed', 'vertices'],
  };
  if (c.kind === 'arc' && c.degreeChart !== void 0) keys.arc.push('degreeChart');
  if (!keys[c.kind] || !fields(c, keys[c.kind])) bad();
  if (c.kind === 'arc' && c.degreeChart !== void 0) {
    const d = c.degreeChart;
    if (!d || !fields(d, ['startDeg', 'endDeg', 'xSign', 'ySign', 'reversed']) || ![d.startDeg, d.endDeg].every(v => Number.isFinite(v) && v >= 0 && v < 360) || d.startDeg === d.endDeg || ![1, -1].includes(d.xSign) || ![1, -1].includes(d.ySign) || typeof d.reversed !== 'boolean') bad();
    const angles = degreeRadians(d);
    if (c.start !== angles.start || c.sweep !== angles.sweep) bad();
  }
  switch (c.kind) {
    case 'line':
      if (!point(c.a) || !point(c.b) || Math.hypot(c.a.x - c.b.x, c.a.y - c.b.y) === 0) bad();
      break;
    case 'circle':
    case 'arc':
      if (!point(c.center) || !finite(c.radius) || c.radius <= 0) bad();
      if (c.kind === 'arc' && (!finite(c.start) || !finite(c.sweep) || !c.sweep || Math.abs(c.sweep) >= TAU)) bad();
      break;
    case 'ellipse':
      if (
        !point(c.center) ||
        !point(c.major) ||
        !finite(c.ratio) ||
        c.ratio <= 0 ||
        c.ratio > 1 ||
        ![-1, 1].includes(c.normal) ||
        Math.hypot(c.major.x, c.major.y) <= 0 ||
        !Array.isArray(c.domain) ||
        c.domain.length !== 2 ||
        !c.domain.every(finite) ||
        c.domain[1] <= c.domain[0] ||
        c.domain[1] - c.domain[0] > TAU
      )
        bad();
      break;
    case 'polyline':
      if (!['LWPOLYLINE', 'POLYLINE'].includes(c.sourceType) || typeof c.closed !== 'boolean' || !Array.isArray(c.vertices) || c.vertices.length < 2 || c.vertices.length > 5e4 || !c.vertices.every(v => fields(v, ['point', 'bulge']) && point(v.point) && finite(v.bulge))) bad();
      break;
    case 'spline': {
      const { degree: p, controls: cp, knots: k, weights: w } = c;
      if (
        !Number.isInteger(p) ||
        p < 1 ||
        p > 25 ||
        !Array.isArray(cp) ||
        cp.length <= p ||
        cp.length > 5e4 ||
        !cp.every(point) ||
        !Array.isArray(k) ||
        k.length !== cp.length + p + 1 ||
        !k.every((v, i) => finite(v) && (i === 0 || v >= k[i - 1])) ||
        k[p] >= k[cp.length] ||
        !Array.isArray(c.domain) ||
        c.domain.length !== 2 ||
        c.domain[0] !== k[p] ||
        c.domain[1] !== k[cp.length] ||
        !Number.isInteger(c.flags) ||
        c.flags < 0 ||
        c.flags > 31 ||
        !Array.isArray(c.fit) ||
        !c.fit.every(point) ||
        (c.startTangent !== null && !point(c.startTangent)) ||
        (c.endTangent !== null && !point(c.endTangent))
      )
        bad();
      if (!Array.isArray(c.tolerances) || c.tolerances.length !== 3 || !c.tolerances.every(v => v === null || (finite(v) && v >= 0))) bad();
      if (w !== null && (!Array.isArray(w) || w.length !== cp.length || !w.every(v => finite(v) && v > 0))) throw new Error('Invalid SPLINE weights: require one positive finite weight per control.');
      if (c.flags & 4 && w === null) throw new Error('Rational SPLINE has no weights.');
      for (let i = 0; i < k.length;) {
        let j = i + 1;
        while (k[j] === k[i]) j++;
        if (j - i > p + 1) bad();
        i = j;
      }
      break;
    }
    default:
      bad();
  }
}
function evaluate(c, t) {
  switch (c.kind) {
    case 'line':
      return { x: c.a.x + (c.b.x - c.a.x) * t, y: c.a.y + (c.b.y - c.a.y) * t };
    case 'circle':
      return { x: c.center.x + c.radius * Math.cos(t), y: c.center.y + c.radius * Math.sin(t) };
    case 'arc':
      return { x: c.center.x + c.radius * Math.cos(c.start + t * c.sweep), y: c.center.y + c.radius * Math.sin(c.start + t * c.sweep) };
    case 'ellipse':
      return { x: c.center.x + c.major.x * Math.cos(t) + -c.major.y * c.ratio * c.normal * Math.sin(t), y: c.center.y + c.major.y * Math.cos(t) + c.major.x * c.ratio * c.normal * Math.sin(t) };
    case 'spline': {
      const p = c.degree, k = c.knots, n = c.controls.length - 1;
      let span = n;
      if (t < c.domain[1]) {
        span = p;
        while (span < n && t >= k[span + 1]) span++;
      }
      const d = Array.from({ length: p + 1 }, (_, j) => {
        const i = span - p + j, w = c.weights?.[i] ?? 1;
        return { x: c.controls[i].x * w, y: c.controls[i].y * w, w };
      });
      for (let r = 1; r <= p; r++)
        for (let j = p; j >= r; j--) {
          const i = span - p + j, den = k[i + p - r + 1] - k[i], a = den === 0 ? 0 : (t - k[i]) / den;
          d[j] = { x: (1 - a) * d[j - 1].x + a * d[j].x, y: (1 - a) * d[j - 1].y + a * d[j].y, w: (1 - a) * d[j - 1].w + a * d[j].w };
        }
      return { x: d[p].x / d[p].w, y: d[p].y / d[p].w };
    }
    case 'polyline':
      throw new Error('Polyline evaluation requires a vertex span.');
  }
}
function domain(c) {
  return c.kind === 'spline' || c.kind === 'ellipse' ? [...c.domain] : c.kind === 'circle' ? [0, TAU] : [0, 1];
}
function sampleCurve(c, interval = domain(c), budget) {
  let admittedPoints = 0;
  if (budget) {
    requireImportBudget(budget);
    budget.check();
  }
  if (c.kind === 'polyline') {
    if (budget) {
      let points = Number(c.closed), clones = Number(c.closed);
      c.vertices.forEach((v, i) => {
        const curved = v.bulge && (c.closed || i < c.vertices.length - 1);
        points = importSum(points, curved ? 1024 : 1);
        if (!curved) clones++;
      });
      admittedPoints = points;
      budget.spend('points', clones);
      budget.reserve({ objects: clones + c.vertices.length * 2 + 2, slots: 2 * points + 16 * c.vertices.length, points: clones });
      budget.spend('scalarWork', 128 * c.vertices.length);
    }
    const result = [];
    c.vertices.forEach((v, i) => {
      const b2 = c.vertices[(i + 1) % c.vertices.length].point, a2 = v.point;
      if (!v.bulge || (!c.closed && i === c.vertices.length - 1)) {
        result.push({ ...a2 });
        return;
      }
      const dx = b2.x - a2.x, dy = b2.y - a2.y, dist = Math.hypot(dx, dy), sweep = 4 * Math.atan(v.bulge), h = dist / (2 * Math.tan(sweep / 2));
      const center = { x: (a2.x + b2.x) / 2 - (dy / dist) * h, y: (a2.y + b2.y) / 2 + (dx / dist) * h };
      const arc = { kind: 'arc', center, radius: Math.hypot(a2.x - center.x, a2.y - center.y), start: Math.atan2(a2.y - center.y, a2.x - center.x), sweep };
      result.push(...sampleCurve(arc, void 0, budget).slice(0, -1));
    });
    if (c.closed) result.push({ ...result[0] });
    if (budget) checkImportExpansion(result.length, admittedPoints, budget);
    return result;
  }
  const [a, b] = interval;
  const steps = c.kind === 'line' ? 1 : c.kind === 'spline' ? Math.min(4096, Math.max(64, c.controls.length * 10)) : Math.min(1024, Math.max(64, Math.ceil((c.kind === 'ellipse' ? Math.hypot(c.major.x, c.major.y) : c.radius) * TAU)));
  if (budget) {
    const knots = c.kind === 'spline' ? c.knots.length : 0;
    const total = importSum(steps, 1, knots ? knots + 2 : 0);
    const degree = c.kind === 'spline' ? c.degree : 0;
    const triangles = (degree * (degree + 1)) / 2;
    admittedPoints = total;
    budget.spend('points', total);
    budget.spend('scalarWork', importProduct(total, 64 * ((c.kind === 'spline' ? c.controls.length : 1) + degree + triangles + 2)));
    budget.reserve({ objects: importSum(16, importProduct(total, degree + triangles + 4)), slots: importSum(importProduct(16, importSum(steps, knots, total, degree, 8)), importProduct(total, 8 * (degree + triangles + 2))), points: total });
  }
  let ts = Array.from({ length: steps + 1 }, (_, i) => a + ((b - a) * i) / steps);
  if (c.kind === 'spline') {
    const protectedParameters = [.../* @__PURE__ */ new Set([a, ...c.knots.filter(t => t > a && t < b), b])].sort((x, y) => {
      budget?.spend('comparisons', 1);
      return x - y;
    });
    ts[steps] = b;
    let next = 0;
    ts = ts.filter(t => {
      while (next < protectedParameters.length && protectedParameters[next] < t) next++;
      const roundoff = 8 * Number.EPSILON * ((protectedParameters[next] ?? b) - (protectedParameters[next - 1] ?? a));
      return ![protectedParameters[next - 1], protectedParameters[next]].some(k => k !== void 0 && Math.abs(t - k) <= roundoff);
    });
    ts.push(...protectedParameters);
  }
  const sampled = [...new Set(ts)]
    .sort((x, y) => {
      budget?.spend('comparisons', 1);
      return x - y;
    })
    .map(t => evaluate(c, t));
  if (budget) checkImportExpansion(sampled.length, admittedPoints, budget);
  return sampled;
}
function nativePoints(n, budget) {
  const points = [];
  n.spans.forEach((s, i) => {
    const p = sampleCurve(s.curve, s.interval, budget);
    budget?.reserve({ objects: 2, slots: 3 * p.length });
    budget?.spend('slotWork', 4 * p.length);
    if (s.reversed) p.reverse();
    points.push(...(i ? p.slice(1) : p));
  });
  if (n.closed && points.length > 1) points.pop();
  return points;
}
function withNative(b, n, budget) {
  const points = nativePoints(n, budget);
  budget?.reserve({ objects: 6, slots: importSum(24, points.length, Number(n.closed) * 3), points: Number(n.closed) });
  budget?.check();
  return { ...b, native: n, polygon: { points }, loop: { segments: [{ type: 'line', points: n.closed ? [...points, { ...points[0] }] : [...points] }] } };
}
function hasCurves(b) {
  return !!b.native?.spans.some(s => s.curve.kind !== 'line' && (s.curve.kind !== 'polyline' || s.curve.vertices.some(v => v.bulge !== 0)));
}
function transformNative(n, sx, sy) {
  const pt = p => ({ x: sx * p.x, y: sy * p.y });
  return {
    ...n,
    spans: n.spans.map(s => {
      const partialCircle = s.curve.kind === 'circle' && (s.interval[0] !== 0 || s.interval[1] !== TAU);
      const c = partialCircle && s.curve.kind === 'circle' ? { kind: 'arc', center: s.curve.center, radius: s.curve.radius, start: s.interval[0], sweep: s.interval[1] - s.interval[0] } : s.curve;
      let curve;
      switch (c.kind) {
        case 'line':
          curve = { ...c, a: pt(c.a), b: pt(c.b) };
          break;
        case 'circle':
          curve = { ...c, center: pt(c.center) };
          break;
        case 'arc':
          curve = c.degreeChart ? withDegreeChart({ ...c, center: pt(c.center) }, { ...c.degreeChart, xSign: c.degreeChart.xSign * sx, ySign: c.degreeChart.ySign * sy }) : { ...c, center: pt(c.center), start: Math.atan2(sy * Math.sin(c.start), sx * Math.cos(c.start)), sweep: c.sweep * sx * sy };
          break;
        case 'ellipse':
          curve = { ...c, center: pt(c.center), major: pt(c.major), normal: c.normal * sx * sy };
          break;
        case 'polyline':
          curve = { ...c, vertices: c.vertices.map(v => ({ ...v, point: pt(v.point), bulge: v.bulge * sx * sy })) };
          break;
        case 'spline':
          curve = { ...c, controls: c.controls.map(pt), fit: c.fit.map(pt), startTangent: c.startTangent ? pt(c.startTangent) : null, endTangent: c.endTangent ? pt(c.endTangent) : null };
          break;
      }
      return { ...s, curve, interval: partialCircle ? [0, 1] : s.interval, reversed: c.kind === 'circle' && sx * sy < 0 ? !s.reversed : s.reversed };
    }),
  };
}

function validateNative(value) {
  const n = value;
  if (!n || n.kind !== 'native-curves-v1' || n.coordinates !== 'editor-y-down-mm' || typeof n.closed !== 'boolean' || !Array.isArray(n.spans) || !n.spans.length || n.spans.length > 5e4 || Object.keys(n).sort().join(',') !== 'closed,coordinates,kind,spans') throw new Error('Invalid native contour.');
  for (const s of n.spans) {
    if (
      !s ||
      typeof s.id !== 'string' ||
      !s.id ||
      s.id.length > 1024 ||
      (s.sourceHandle !== null && typeof s.sourceHandle !== 'string') ||
      typeof s.sourceType !== 'string' ||
      !Array.isArray(s.sourceNormal) ||
      s.sourceNormal.length !== 3 ||
      !s.sourceNormal.every(finite) ||
      typeof s.reversed !== 'boolean' ||
      !['source-exact', 'exact-derived', 'smooth-approximation'].includes(s.fidelity) ||
      !Array.isArray(s.operations) ||
      !s.operations.every(x => typeof x === 'string') ||
      !Array.isArray(s.interval) ||
      s.interval.length !== 2
    )
      throw new Error('Invalid native span.');
    if (!fields(s, ['id', 'sourceHandle', 'sourceType', 'sourceNormal', 'curve', 'interval', 'reversed', 'fidelity', 'operations'])) throw new Error('Unsupported native span fields.');
    validateCurve(s.curve);
    const [lo, hi] = domain(s.curve), [a, b] = s.interval;
    if (!Number.isFinite(a) || !Number.isFinite(b) || a < lo || b > hi || a >= b) throw new Error('Invalid native trimming interval.');
    if ((a !== lo || b !== hi) && (s.curve.kind === 'polyline' || s.fidelity === 'source-exact' || !s.operations.length)) throw new Error('Native trimming requires an explicit derived span and operation.');
  }
  const endpoints = n.spans.map(s => {
    const c = s.curve;
    const p = c.kind === 'polyline' ? [c.vertices[0].point, c.closed ? c.vertices[0].point : c.vertices.at(-1).point] : [evaluate(c, s.interval[0]), evaluate(c, s.interval[1])];
    return s.reversed ? p.reverse() : p;
  });
  for (let i = 1; i < endpoints.length + (n.closed ? 1 : 0); i++) {
    const a = endpoints[i - 1][1], b = endpoints[i % endpoints.length][0];
    if (Math.hypot(a.x - b.x, a.y - b.y) >= 1e-4) throw new Error('Native contour has disconnected spans; no bridge was invented.');
  }
}
function splineTangent(c, t) {
  const degree = c.degree, k = c.knots, n = c.controls.length - 1;
  if (t === c.domain[0] && k.slice(0, degree + 1).every(v2 => v2 === t)) {
    const factor = (degree * (c.weights?.[1] ?? 1)) / ((k[degree + 1] - t) * (c.weights?.[0] ?? 1));
    return { x: factor * (c.controls[1].x - c.controls[0].x), y: factor * (c.controls[1].y - c.controls[0].y) };
  }
  if (t === c.domain[1] && k.slice(-degree - 1).every(v2 => v2 === t)) {
    const factor = (degree * (c.weights?.[n - 1] ?? 1)) / ((t - k[n]) * (c.weights?.[n] ?? 1));
    return { x: factor * (c.controls[n].x - c.controls[n - 1].x), y: factor * (c.controls[n].y - c.controls[n - 1].y) };
  }
  const h = c.controls.map((p2, i) => {
    const w = c.weights?.[i] ?? 1;
    return [p2.x * w, p2.y * w, w];
  });
  const deboor = (p2, k2, controls) => {
    const n2 = controls.length - 1;
    let span = n2;
    if (t < k2[n2 + 1]) {
      span = p2;
      while (span < n2 && t >= k2[span + 1]) span++;
    }
    const d = Array.from({ length: p2 + 1 }, (_, j) => [...controls[span - p2 + j]]);
    for (let r = 1; r <= p2; r++)
      for (let j = p2; j >= r; j--) {
        const i = span - p2 + j, den = k2[i + p2 - r + 1] - k2[i], a = den === 0 ? 0 : (t - k2[i]) / den;
        d[j] = d[j].map((v2, l) => (1 - a) * d[j - 1][l] + a * v2);
      }
    return d[p2];
  };
  const dh = h.slice(0, -1).map((v2, i) => {
    const den = c.knots[i + c.degree + 1] - c.knots[i + 1];
    if (den === 0) throw new Error('Singular native tangent.');
    return v2.map((x, j) => (c.degree * (h[i + 1][j] - x)) / den);
  });
  const p = deboor(c.degree, c.knots, h), v = deboor(c.degree - 1, c.knots.slice(1, -1), dh);
  return { x: (v[0] * p[2] - p[0] * v[2]) / (p[2] * p[2]), y: (v[1] * p[2] - p[1] * v[2]) / (p[2] * p[2]) };
}
function hasNoAcuteNativeJoins(n) {
  const tangent = (s, end) => {
    const c = s.curve, t = s.interval[end !== s.reversed ? 1 : 0];
    let v;
    switch (c.kind) {
      case 'line':
        v = { x: c.b.x - c.a.x, y: c.b.y - c.a.y };
        break;
      case 'circle':
        v = { x: -Math.sin(t), y: Math.cos(t) };
        break;
      case 'arc':
        v = { x: -Math.sin(c.start + t * c.sweep) * c.sweep, y: Math.cos(c.start + t * c.sweep) * c.sweep };
        break;
      case 'ellipse':
        v = { x: -c.major.x * Math.sin(t) + -c.major.y * c.ratio * c.normal * Math.cos(t), y: -c.major.y * Math.sin(t) + c.major.x * c.ratio * c.normal * Math.cos(t) };
        break;
      case 'spline': {
        if (c.knots.some((k, i) => k > c.domain[0] && k < c.domain[1] && c.knots[i + c.degree - 1] === k)) return null;
        try {
          v = splineTangent(c, t);
        } catch {
          return null;
        }
        break;
      }
      case 'polyline': {
        if (c.vertices.some(v2 => v2.bulge)) return null;
        const atEnd = t === domain(c)[1], vs = c.vertices, a = atEnd ? vs[vs.length - 1].point : vs[0].point, b = atEnd ? (c.closed ? vs[0].point : vs[vs.length - 1].point) : vs[1].point;
        if (atEnd && !c.closed) {
          const previous = vs[vs.length - 2].point;
          v = { x: b.x - previous.x, y: b.y - previous.y };
        } else v = { x: b.x - a.x, y: b.y - a.y };
        break;
      }
    }
    if (s.reversed) v = { x: -v.x, y: -v.y };
    return [v.x, v.y].every(Number.isFinite) && Math.hypot(v.x, v.y) > 0 ? v : null;
  };
  if (!n.closed) return false;
  for (const s of n.spans)
    if (s.curve.kind === 'polyline') {
      const c = s.curve, vs = c.vertices;
      if (vs.some(v => v.bulge)) return false;
      for (let i = c.closed ? 0 : 1; i < (c.closed ? vs.length : vs.length - 1); i++) {
        const a = vs[(i + vs.length - 1) % vs.length].point, b = vs[i].point, d = vs[(i + 1) % vs.length].point;
        if ((b.x - a.x) * (d.x - b.x) + (b.y - a.y) * (d.y - b.y) < 0) return false;
      }
    }
  for (let i = 0; i < n.spans.length; i++) {
    const a = tangent(n.spans[i], true), b = tangent(n.spans[(i + 1) % n.spans.length], false);
    if (!a || !b || a.x * b.x + a.y * b.y < 0) return false;
  }
  return true;
}
export { TAU, domain, evaluate, hasCurves, hasNoAcuteNativeJoins, nativePoints, transformNative, validateCurve, validateNative, withNative };

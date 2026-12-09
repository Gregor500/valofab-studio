// Runtime mathematics and guards retained from Valofab 9e3c7408; type-only declarations removed.
import { radianArc } from './arcAngles.js';
import { domain, evaluate, validateCurve } from './model.js';
function splitSpline(c, [a, b]) {
  const p = c.degree;
  const knots = [...c.knots];
  let poles = c.controls.map((v, i) => {
    const w = c.weights?.[i] ?? 1;
    return [v.x * w, v.y * w, w];
  });
  for (const u of [a, b]) {
    let multiplicity = knots.filter(k => k === u).length;
    while (multiplicity < p + 1) {
      const k = knots.findIndex(v => v > u) - 1;
      if (k < 0) throw new Error('Invalid spline insertion interval.');
      const next = new Array(poles.length + 1);
      for (let i = 0; i <= k - p; i++) next[i] = [...poles[i]];
      for (let i = k - multiplicity; i < poles.length; i++) next[i + 1] = [...poles[i]];
      for (let i = k - p + 1; i <= k - multiplicity; i++) {
        const den = knots[i + p] - knots[i];
        if (!(den > 0)) throw new Error('Singular spline insertion interval.');
        const alpha = (u - knots[i]) / den;
        next[i] = poles[i].map((v, j) => (1 - alpha) * poles[i - 1][j] + alpha * v);
      }
      poles = next;
      knots.splice(k + 1, 0, u);
      multiplicity++;
    }
  }
  const first = knots.indexOf(a), last = knots.indexOf(b);
  poles = poles.slice(first, last);
  const out = { ...c, controls: poles.map(([x, y, w]) => ({ x: x / w, y: y / w })), weights: c.weights ? poles.map(v => v[2]) : null, knots: knots.slice(first, last + p + 1), domain: [a, b], flags: c.flags & ~3, fit: [], startTangent: null, endTangent: null };
  validateCurve(out);
  return out;
}
function materializeCurve(c, interval) {
  validateCurve(c);
  const [lo, hi] = domain(c), [a, b] = interval;
  if (!Number.isFinite(a) || !Number.isFinite(b) || a < lo || b > hi || a >= b) throw new Error('Invalid native trim interval.');
  if (a === lo && b === hi) return structuredClone(c);
  switch (c.kind) {
    case 'line':
      return { kind: 'line', a: evaluate(c, a), b: evaluate(c, b) };
    case 'arc':
      return { ...radianArc(c), start: c.start + a * c.sweep, sweep: (b - a) * c.sweep };
    case 'circle':
      return { kind: 'arc', center: { ...c.center }, radius: c.radius, start: a, sweep: b - a };
    case 'ellipse':
      return { ...c, domain: [a, b] };
    case 'spline':
      return splitSpline(c, [a, b]);
    case 'polyline':
      throw new Error('Polyline trimming requires explicit native vertex-span decomposition.');
  }
}
export { materializeCurve };

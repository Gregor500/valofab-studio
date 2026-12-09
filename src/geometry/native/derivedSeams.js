// Runtime mathematics and guards retained from Valofab 9e3c7408; type-only declarations removed.
import { canonicalJSON } from '../digest.js';
import { nativeQueryArithmetic as a } from './verification.js';
function insetDerivedSeams(contour) {
  const spans = contour.spans.map(s => ({ ...s, interval: [...s.interval] }));
  const trim = (span, end) => {
    if (span.fidelity === 'source-exact' || !span.operations.length) throw new Error('Derived seam cannot alter authored source.');
    if (span.curve.kind === 'polyline') throw new Error('Derived seam requires explicit native supports.');
    const support = a.support(span.curve),
      original = [...span.interval],
      index = Number(end !== span.reversed),
      innerKnots = support.breaks.filter(t => t > original[0] && t < original[1]),
      cell = index === 0 ? [original[0], innerKnots[0] ?? original[1]] : [innerKnots.at(-1) ?? original[0], original[1]],
      mid = cell[0] + (cell[1] - cell[0]) / 2;
    if (!(mid > cell[0] && mid < cell[1])) throw new Error('Derived seam has no finite interior.');
    const speed = a.norm(a.evaluate(support, cell, mid)[1])[1];
    if (!(speed > 0 && Number.isFinite(speed))) throw new Error('Derived seam has no bounded speed.');
    const step = Math.min((cell[1] - cell[0]) / 1024, 1e-8 / (4 * speed)), value = original[index] + (index === 0 ? step : -step);
    if (!(value > original[0] && value < original[1])) throw new Error('Derived seam inset is unrepresentable.');
    const distance = a.mul(a.exact(speed), a.norm([a.sub(a.exact(value), a.exact(original[index])), a.exact(0)]));
    if (!(distance[1] <= 1e-8)) throw new Error('Derived seam exceeds its construction allowance.');
    span.interval[index] = value;
  };
  for (let i = 0; i < spans.length; i++) {
    const p = spans[i], q = spans[(i + 1) % spans.length];
    if (canonicalJSON(p.curve) === canonicalJSON(q.curve)) continue;
    if (p.curve.kind === 'line' && q.curve.kind === 'line') continue;
    trim(p, true);
    trim(q, false);
  }
  return { ...contour, spans };
}
export { insetDerivedSeams };

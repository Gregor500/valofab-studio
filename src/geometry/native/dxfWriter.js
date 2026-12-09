// Runtime mathematics and guards retained from Valofab 9e3c7408; type-only declarations removed.
import { degreeEndpoints, withDegreeChart } from './arcAngles.js';
import { validateNative } from './model.js';
import { materializeCurve } from './materialize.js';
const pair = (code, value) => `${String(code).padStart(3, ' ')}
${value}
`;
const polyCoordinate = value => {
  const old = value.toFixed(4);
  return Number(old) === value ? old : String(value);
};
const point = (p, code = 10) => pair(code, p.x) + pair(code + 10, p.y) + pair(code + 20, 0);
const degrees = a => ((((a * 180) / Math.PI) % 360) + 360) % 360;
function entity(c, layer) {
  const header = (type, subclass) => pair(0, type) + pair(100, 'AcDbEntity') + pair(8, layer) + pair(100, subclass);
  switch (c.kind) {
    case 'line':
      return header('LINE', 'AcDbLine') + point(c.a) + point(c.b, 11);
    case 'circle':
      return header('CIRCLE', 'AcDbCircle') + point(c.center) + pair(40, c.radius);
    case 'arc': {
      const start = c.sweep > 0 ? c.start : c.start + c.sweep, end = c.sweep > 0 ? c.start + c.sweep : c.start;
      const exactDegrees = c.degreeChart && degreeEndpoints(c.degreeChart);
      const normalize = d => ((d % 360) + 360) % 360;
      return header('ARC', 'AcDbCircle') + point(c.center) + pair(40, c.radius) + pair(100, 'AcDbArc') + pair(50, exactDegrees ? normalize(exactDegrees[c.sweep > 0 ? 0 : 1]) : degrees(start)) + pair(51, exactDegrees ? normalize(exactDegrees[c.sweep > 0 ? 1 : 0]) : degrees(end));
    }
    case 'ellipse': {
      return header('ELLIPSE', 'AcDbEllipse') + point(c.center) + point(c.major, 11) + pair(210, 0) + pair(220, 0) + pair(230, c.normal) + pair(40, c.ratio) + pair(41, c.domain[0]) + pair(42, c.domain[1]);
    }
    case 'spline':
      return (
        header('SPLINE', 'AcDbSpline') +
        pair(70, c.flags) +
        pair(71, c.degree) +
        pair(72, c.knots.length) +
        pair(73, c.controls.length) +
        pair(74, c.fit.length) +
        c.tolerances.map((v, i) => (v === null ? '' : pair(42 + i, v))).join('') +
        c.knots.map(k => pair(40, k)).join('') +
        (c.weights ?? []).map(w => pair(41, w)).join('') +
        c.controls.map(p => point(p)).join('') +
        c.fit.map(p => point(p, 11)).join('') +
        (c.startTangent ? point(c.startTangent, 12) : '') +
        (c.endTangent ? point(c.endTangent, 13) : '')
      );
    case 'polyline':
      return header('LWPOLYLINE', 'AcDbPolyline') + pair(90, c.vertices.length) + pair(70, c.closed ? 1 : 0) + c.vertices.map(v => pair(10, polyCoordinate(v.point.x)) + pair(20, polyCoordinate(v.point.y)) + (v.bulge ? pair(42, v.bulge) : '')).join('');
  }
}
function reverseCurve(c, negateSplineParameter = false) {
  switch (c.kind) {
    case 'line':
      return { ...c, a: c.b, b: c.a };
    case 'circle':
      return c;
    case 'arc':
      return c.degreeChart ? withDegreeChart(c, { ...c.degreeChart, reversed: !c.degreeChart.reversed }) : { ...c, start: c.start + c.sweep, sweep: -c.sweep };
    case 'ellipse':
      return { ...c, normal: c.normal === 1 ? -1 : 1, domain: [-c.domain[1], -c.domain[0]] };
    case 'spline': {
      const sum = c.domain[0] + c.domain[1], neg = p => (p ? { x: -p.x, y: -p.y } : null);
      return {
        ...c,
        controls: [...c.controls].reverse(),
        // For whole supports v=-u is exact even when lo+hi-k would round.
        // Finite materialized supports retain their existing representation.
        knots: [...c.knots].reverse().map(k => (negateSplineParameter ? (k === 0 ? 0 : -k) : sum - k)),
        domain: negateSplineParameter ? [c.domain[1] === 0 ? 0 : -c.domain[1], c.domain[0] === 0 ? 0 : -c.domain[0]] : c.domain,
        weights: c.weights ? [...c.weights].reverse() : null,
        fit: [...c.fit].reverse(),
        startTangent: neg(c.endTangent),
        endTangent: neg(c.startTangent),
      };
    }
    case 'polyline':
      return { ...c, vertices: [...c.vertices].reverse().map((v, i) => ({ ...v, bulge: !c.closed && i === c.vertices.length - 1 ? 0 : -c.vertices[(c.vertices.length - 2 - i + c.vertices.length) % c.vertices.length].bulge })) };
  }
}
function buildUntrustedNativeEntities(n, layer) {
  validateNative(n);
  if (!n.closed) throw new Error('Open native contour cannot be exported as a manufacturing cut.');
  return n.spans
    .map(s => {
      const c = materializeCurve(s.curve, s.interval);
      const fullSpline = s.curve.kind === 'spline' && s.interval[0] === s.curve.domain[0] && s.interval[1] === s.curve.domain[1];
      return entity(s.reversed ? reverseCurve(c, fullSpline) : c, layer);
    })
    .join('');
}
export { buildUntrustedNativeEntities };

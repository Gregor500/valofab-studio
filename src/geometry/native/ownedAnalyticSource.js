// Runtime mathematics and guards retained from Valofab 9e3c7408; type-only declarations removed.
import { validateNative } from './model.js';
import { materializeCurve } from './materialize.js';
import { verifyBulgeLocus } from './verification.js';
const reversed = s => ({
  ...s,
  sourceReversed: !s.sourceReversed,
  retainedCurve:
    s.retainedCurve?.kind === 'polyline'
      ? {
          ...s.retainedCurve,
          vertices: [
            { point: { ...s.retainedCurve.vertices[1].point }, bulge: -s.retainedCurve.vertices[0].bulge },
            { point: { ...s.retainedCurve.vertices[0].point }, bulge: 0 },
          ],
        }
      : void 0,
  curve: s.curve.kind === 'line' ? { kind: 'line', a: { ...s.curve.b }, b: { ...s.curve.a } } : { kind: 'arc', center: { ...s.curve.center }, radius: s.curve.radius, start: s.curve.start + s.curve.sweep, sweep: -s.curve.sweep },
});
function ownedAnalyticSource(source, inset, hole, work) {
  return sourceTable(source, inset, hole, work, work);
}
function candidateOwnedAnalyticSource(source, inset, hole, work) {
  return sourceTable(source, inset, hole, work);
}
function sourceTable(source, inset, hole, work, certifier) {
  work.spend();
  validateNative(source);
  if (!source.closed || !Number.isFinite(inset) || Math.abs(inset) > 2e3) throw Error('Invalid owned analytic operation source');
  let expanded = 0;
  for (const s of source.spans) {
    expanded += s.curve.kind === 'polyline' ? s.curve.vertices.length - (s.curve.closed ? 0 : 1) : 1;
    if (expanded > 2048) throw Error('Owned analytic border expansion exceeds2048supports');
  }
  let orientation = certifier?.orientation(source);
  let result = [];
  for (const span of source.spans) {
    work.spend();
    const pieces = [];
    const c = span.curve;
    if (c.kind === 'polyline') {
      if (span.interval[0] !== 0 || span.interval[1] !== 1) throw Error('Partial authored polyline requires explicit raw interval coverage');
      for (let i = 0; i < c.vertices.length - (c.closed ? 0 : 1); i++) {
        work.spend();
        const a = c.vertices[i], b = c.vertices[(i + 1) % c.vertices.length], p = a.point, q = b.point;
        let curve;
        if (a.bulge === 0) curve = { kind: 'line', a: { ...p }, b: { ...q } };
        else {
          const dx = q.x - p.x, dy = q.y - p.y, shift = (1 / a.bulge - a.bulge) / 4, center = { x: p.x + dx / 2 - dy * shift, y: p.y + dy / 2 + dx * shift };
          curve = { kind: 'arc', center, radius: (Math.hypot(dx, dy) * (Math.abs(a.bulge) + 1 / Math.abs(a.bulge))) / 4, start: Math.atan2(p.y - center.y, p.x - center.x), sweep: 4 * Math.atan(a.bulge) };
          if (certifier) {
            for (let k = 0; k < 257; k++) work.spend();
            verifyBulgeLocus(p, q, a.bulge, curve);
          }
        }
        pieces.push({
          id: span.id + ':owned-edge:' + i,
          sourceSpanId: span.id,
          edgeIndex: i,
          sourceReversed: false,
          curve,
          distanceMm: inset,
          retainedCurve:
            curve.kind === 'arc'
              ? {
                  kind: 'polyline',
                  sourceType: c.sourceType,
                  closed: false,
                  vertices: [
                    { point: { ...p }, bulge: a.bulge },
                    { point: { ...q }, bulge: 0 },
                  ],
                }
              : curve,
        });
      }
    } else {
      const curve = materializeCurve(c, span.interval);
      if (curve.kind !== 'line' && curve.kind !== 'arc') throw Error('Owned finite analytic source excludes full circles and smooth supports; retain their existing backend');
      pieces.push({ id: span.id, sourceSpanId: span.id, edgeIndex: null, sourceReversed: false, curve, distanceMm: inset });
    }
    result.push(...(span.reversed ? pieces.reverse().map(reversed) : pieces));
  }
  if (orientation === void 0) {
    let area = 0;
    for (const s of result) {
      work.spend();
      const c = s.curve;
      area += c.kind === 'line' ? (c.a.x * c.b.y - c.b.x * c.a.y) / 2 : (c.radius * c.center.x * (Math.sin(c.start + c.sweep) - Math.sin(c.start)) + c.radius * c.center.y * (Math.cos(c.start) - Math.cos(c.start + c.sweep)) + c.radius * c.radius * c.sweep) / 2;
    }
    if (!Number.isFinite(area) || area === 0) throw Error('Candidate source orientation is singular');
    orientation = area > 0 ? 1 : -1;
  }
  if (orientation !== (hole ? -1 : 1)) result = result.reverse().map(reversed);
  if (result.length !== expanded || new Set(result.map(s => s.id)).size !== result.length) throw Error('Owned raw-source support coverage is incomplete or duplicated');
  return result;
}
export { candidateOwnedAnalyticSource, ownedAnalyticSource };

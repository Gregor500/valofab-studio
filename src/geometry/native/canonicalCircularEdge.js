// Runtime mathematics and guards retained from Valofab 9e3c7408; type-only declarations removed.
import { validateCurve } from './model.js';
import { verifyBulgeLocus } from './verification.js';
function canonicalCircularEdge(arc, start, end, work) {
  work.spend();
  validateCurve(arc);
  const bulge = Math.tan(arc.sweep / 4);
  if (!Number.isFinite(bulge) || bulge === 0) throw Error('Unrepresentable canonical circular branch');
  for (let i = 0; i < 256; i++) work.spend();
  verifyBulgeLocus(start, end, bulge, arc);
  return {
    kind: 'polyline',
    sourceType: 'LWPOLYLINE',
    closed: false,
    vertices: [
      { point: { ...start }, bulge },
      { point: { ...end }, bulge: 0 },
    ],
  };
}
export { canonicalCircularEdge };

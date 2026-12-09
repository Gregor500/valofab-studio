// Runtime mathematics and guards retained from Valofab 9e3c7408; type-only declarations removed.
import { validateCurve } from '../model.js';
import { KERNEL_BUILD } from './buildIdentity.js';
const FIT_BUDGET_MM = 1e-3;
class OcctScope {
  values = [];
  own(value) {
    this.values.push(value);
    return value;
  }
  dispose() {
    for (const value of this.values.reverse()) value.delete();
    this.values = [];
  }
}
function splineToOcct(oc, c, scope) {
  validateCurve(c);
  const poles = scope.own(new oc.NCollection_Array1_gp_Pnt2d(1, c.controls.length)),
    weights = scope.own(new oc.NCollection_Array1_double(1, c.controls.length)),
    unique = [...new Set(c.knots)],
    knots = scope.own(new oc.NCollection_Array1_double(1, unique.length)),
    mults = scope.own(new oc.NCollection_Array1_int(1, unique.length));
  c.controls.forEach((p, i) => {
    const value = scope.own(new oc.gp_Pnt2d(p.x, p.y));
    poles.SetValue(i + 1, value);
    weights.SetValue(i + 1, c.weights?.[i] ?? 1);
  });
  unique.forEach((k, i) => {
    knots.SetValue(i + 1, k);
    mults.SetValue(i + 1, c.knots.filter(t => t === k).length);
  });
  return scope.own(new oc.Geom2d_BSplineCurve(poles, weights, knots, mults, c.degree, false));
}
function splineFromOcct(c, scope) {
  const controls = Array.from({ length: c.NbPoles() }, (_, i) => {
    const p = scope.own(c.Pole(i + 1));
    return { x: p.X(), y: p.Y() };
  });
  const knots = Array.from({ length: c.NbKnots() }, (_, i) => Array(c.Multiplicity(i + 1)).fill(c.Knot(i + 1))).flat();
  const weights = c.IsRational() ? controls.map((_, i) => c.Weight(i + 1)) : null;
  const result = { kind: 'spline', degree: c.Degree(), controls, knots, weights, domain: [c.FirstParameter(), c.LastParameter()], flags: weights ? 4 : 0, fit: [], startTangent: null, endTangent: null, tolerances: [null, null, null] };
  validateCurve(result);
  return result;
}
function offsetSpline(oc, c, distance) {
  if (!Number.isFinite(distance)) throw new Error('Nonfinite native offset.');
  const scope = new OcctScope();
  try {
    const source = splineToOcct(oc, c, scope), offset = scope.own(new oc.Geom2d_OffsetCurve(source, -distance, false)), approximation = scope.own(new oc.Geom2dConvert_ApproxCurve(offset, FIT_BUDGET_MM, oc.GeomAbs_Shape.GeomAbs_C2, 128, 8)), error = approximation.MaxError();
    if (!approximation.IsDone() || !approximation.HasResult() || !Number.isFinite(error) || error < 0 || error > FIT_BUDGET_MM) throw new Error('OCCT offset approximation exceeds its fit budget.');
    const result = scope.own(approximation.Curve());
    return { curve: splineFromOcct(result, scope), reportedErrorMm: error };
  } finally {
    scope.dispose();
  }
}
function offsetEllipse(oc, c, distance) {
  const scope = new OcctScope();
  try {
    const r = Math.hypot(c.major.x, c.major.y),
      center = scope.own(new oc.gp_Pnt2d(c.center.x, c.center.y)),
      x = scope.own(new oc.gp_Dir2d(c.major.x / r, c.major.y / r)),
      y = scope.own(new oc.gp_Dir2d((-c.normal * c.major.y) / r, (c.normal * c.major.x) / r)),
      axis = scope.own(new oc.gp_Ax22d(center, x, y)),
      ellipse = scope.own(new oc.Geom2d_Ellipse(axis, r, r * c.ratio)),
      finite = scope.own(new oc.Geom2d_TrimmedCurve(ellipse, c.domain[0], c.domain[1], true, true)),
      offset = scope.own(new oc.Geom2d_OffsetCurve(finite, -distance, false)),
      fit = scope.own(new oc.Geom2dConvert_ApproxCurve(offset, FIT_BUDGET_MM, oc.GeomAbs_Shape.GeomAbs_C2, 128, 8)),
      error = fit.MaxError();
    if (!fit.IsDone() || !fit.HasResult() || !Number.isFinite(error) || error < 0 || error > FIT_BUDGET_MM) throw new Error('Ellipse offset exceeds kernel fit budget.');
    return { curve: splineFromOcct(scope.own(fit.Curve()), scope), reportedErrorMm: error };
  } finally {
    scope.dispose();
  }
}
export { FIT_BUDGET_MM, KERNEL_BUILD, OcctScope, offsetEllipse, offsetSpline, splineFromOcct, splineToOcct };

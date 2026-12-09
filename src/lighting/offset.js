// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
import ClipperLib from 'clipper-lib';
const SCALE = 100000;
export function offsetPolygon(poly, delta) {
  const path = poly.points.map(pt => ({ X: Math.round(pt.x * SCALE), Y: Math.round(pt.y * SCALE) }));
  const co = new ClipperLib.ClipperOffset();
  co.MiterLimit = 100;
  co.AddPath(path, ClipperLib.JoinType.jtMiter, ClipperLib.EndType.etClosedPolygon);
  const solution = new ClipperLib.Paths();
  co.Execute(solution, delta * SCALE);
  const cleanedSolution = ClipperLib.Clipper.CleanPolygons(solution, 1.0);
  return cleanedSolution.map(sol => ({ points: sol.map(pt => ({ x: pt.X / SCALE, y: pt.Y / SCALE })) }));
}

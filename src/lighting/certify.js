// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
import ClipperLib from 'clipper-lib';
import { fits, rectangle, polygonsOverlap } from './geometry.js';
const SCALE = 100000;
const path = ring => ring.map(p => ({ X: Math.round(p.x * SCALE), Y: Math.round(p.y * SCALE) }));
export function coverage(d, seats, alongMm, crossMm, budget) {
  budget?.tick(d.outer.length + d.holes.reduce((n, h) => n + h.length, 0) + seats.length * 4);
  const c = new ClipperLib.Clipper();
  c.AddPath(path(d.outer), ClipperLib.PolyType.ptSubject, true);
  const subtract = [...d.holes, ...seats.map(s => rectangle({ ...s, body: undefined, angle: s.rowAngle ?? s.angle }, { length: alongMm, width: crossMm }))];
  for (const ring of subtract) {
    const p = path(ring);
    if (!ClipperLib.Clipper.Orientation(p)) p.reverse();
    c.AddPath(p, ClipperLib.PolyType.ptClip, true);
  }
  const solution = new ClipperLib.Paths();
  c.Execute(ClipperLib.ClipType.ctDifference, solution, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero);
  const uncoveredAreaMm2 = Math.abs(solution.reduce((sum, ring) => sum + ClipperLib.Clipper.Area(ring), 0)) / (SCALE * SCALE);
  return { uncoveredAreaMm2, uncoveredRings: solution.map(r => r.map(p => ({ x: p.X / SCALE, y: p.Y / SCALE }))) };
}
export function certify(domains, seats, body, alongMm, crossMm, reserve = 2, gap = 2, budget) {
  return domains.map(d => {
    const local = seats.filter(s => s.componentId === d.id);
    budget?.tick(local.length * local.length + local.length * (d.outer.length + d.holes.reduce((n, h) => n + h.length, 0)), true);
    const bodyValid = local.every(s => fits(s, body, d, reserve)) && !local.some((s, i) => local.slice(i + 1).some(t => polygonsOverlap(rectangle(s, body, gap / 2), rectangle(t, body, gap / 2))));
    const report = coverage(d, local, alongMm, crossMm);
    return { componentId: d.id, bodyValid, ...report, status: !local.length ? 'component-unserved' : !bodyValid ? 'blocked-lock' : report.uncoveredAreaMm2 > 0 ? 'coverage-gap' : 'draft-feasible' };
  });
}
export function coverageGain(report, seat, alongMm, crossMm, budget) {
  budget?.tick(report.uncoveredRings.reduce((n, r) => n + r.length, 0) + 4);
  const c = new ClipperLib.Clipper();
  for (const r of report.uncoveredRings) c.AddPath(path(r), ClipperLib.PolyType.ptSubject, true);
  const p = path(rectangle({ ...seat, body: undefined, angle: seat.rowAngle ?? seat.angle }, { length: alongMm, width: crossMm }));
  if (!ClipperLib.Clipper.Orientation(p)) p.reverse();
  c.AddPath(p, ClipperLib.PolyType.ptClip, true);
  const out = new ClipperLib.Paths();
  c.Execute(ClipperLib.ClipType.ctDifference, out, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero);
  return report.uncoveredAreaMm2 - Math.abs(out.reduce((n, r) => n + ClipperLib.Clipper.Area(r), 0)) / (SCALE * SCALE);
}

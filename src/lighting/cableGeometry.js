// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
import ClipperLib from 'clipper-lib';
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export function filletRoute(path, radiusMm, budget) {
  if (path.length < 2 || !Number.isFinite(radiusMm) || radiusMm <= 0 || path.some(p => ![p.x, p.y].every(Number.isFinite))) throw new Error('invalid-cable-path');
  const corners = new Map();
  for (let i = 1; i < path.length - 1; i++) {
    budget?.tick();
    const a = path[i - 1], p = path[i], b = path[i + 1], l1 = dist(a, p), l2 = dist(p, b);
    if (l1 < 0.01 || l2 < 0.01) throw new Error('short-cable-segment');
    const u = { x: (p.x - a.x) / l1, y: (p.y - a.y) / l1 }, v = { x: (b.x - p.x) / l2, y: (b.y - p.y) / l2 }, dot = Math.max(-1, Math.min(1, u.x * v.x + u.y * v.y)), theta = Math.acos(dot), sign = Math.sign(u.x * v.y - u.y * v.x);
    if (theta < 1e-8) continue;
    if (!sign || Math.PI - theta < 1e-6) throw new Error('blocked-bend');
    const setback = radiusMm * Math.tan(theta / 2);
    if (setback >= l1 || setback >= l2) throw new Error('blocked-bend');
    const start = { x: p.x - u.x * setback, y: p.y - u.y * setback }, end = { x: p.x + v.x * setback, y: p.y + v.y * setback }, centre = { x: start.x - u.y * sign * radiusMm, y: start.y + u.x * sign * radiusMm };
    corners.set(i, { start, end, centre, turn: sign * theta, setback });
  }
  for (let i = 0; i < path.length - 1; i++) if ((corners.get(i)?.setback ?? 0) + (corners.get(i + 1)?.setback ?? 0) >= dist(path[i], path[i + 1])) throw new Error('adjacent-bend-setbacks');
  const points = [path[0]], arcs = [];
  let lengthMm = 0;
  for (let i = 1; i < path.length - 1; i++) {
    const f = corners.get(i);
    if (!f) {
      lengthMm += dist(points[points.length - 1], path[i]);
      points.push(path[i]);
      continue;
    }
    lengthMm += dist(points[points.length - 1], f.start);
    points.push(f.start);
    const startAngle = Math.atan2(f.start.y - f.centre.y, f.start.x - f.centre.x), step = 2 * Math.acos(Math.max(-1, 1 - 0.005 / radiusMm)), n = Math.max(1, Math.ceil(Math.abs(f.turn) / Math.max(step, 0.001)));
    if (n > 10000) throw new Error('search-exhausted-arc');
    for (let j = 1; j <= n; j++) {
      budget?.tick();
      const angle = startAngle + (f.turn * j) / n;
      points.push({ x: f.centre.x + radiusMm * Math.cos(angle), y: f.centre.y + radiusMm * Math.sin(angle) });
    }
    lengthMm += radiusMm * Math.abs(f.turn);
    arcs.push({ centre: f.centre, radiusMm, start: f.start, end: f.end, turnRad: f.turn });
  }
  lengthMm += dist(points[points.length - 1], path[path.length - 1]);
  points.push(path[path.length - 1]);
  return { points, lengthMm, arcs };
}
export function sweptRouteClear(route, domain, cableRadiusMm, extraObstacles = [], budget) {
  if (!Number.isFinite(cableRadiusMm) || cableRadiusMm <= 0) throw new Error('invalid-cable-radius');
  budget?.tick(route.points.length + domain.outer.length + domain.holes.reduce((n, h) => n + h.length, 0), true);
  const scale = 100000, p = r => r.map(pt => ({ X: Math.round(pt.x * scale), Y: Math.round(pt.y * scale) }));
  const offset = new ClipperLib.ClipperOffset(2, 0.001 * scale);
  offset.AddPath(p(route.points), ClipperLib.JoinType.jtRound, ClipperLib.EndType.etOpenRound);
  const tubes = new ClipperLib.Paths();
  offset.Execute(tubes, (cableRadiusMm + 0.01) * scale);
  const c = new ClipperLib.Clipper();
  c.AddPaths(tubes, ClipperLib.PolyType.ptSubject, true);
  c.AddPath(p(domain.outer), ClipperLib.PolyType.ptClip, true);
  const outside = new ClipperLib.Paths();
  c.Execute(ClipperLib.ClipType.ctDifference, outside, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero);
  if (outside.some(r => Math.abs(ClipperLib.Clipper.Area(r)) > 0)) return false;
  const holes = [...domain.holes, ...(domain.obstacles ?? []), ...extraObstacles];
  if (!holes.length) return true;
  const audit = new ClipperLib.Clipper();
  audit.AddPaths(tubes, ClipperLib.PolyType.ptSubject, true);
  for (const h of holes) {
    const q = p(h);
    if (!ClipperLib.Clipper.Orientation(q)) q.reverse();
    audit.AddPath(q, ClipperLib.PolyType.ptClip, true);
  }
  const hit = new ClipperLib.Paths();
  audit.Execute(ClipperLib.ClipType.ctIntersection, hit, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero);
  return !hit.some(r => Math.abs(ClipperLib.Clipper.Area(r)) > 0);
}
export function sweptRoutesOverlap(a, b, radiusMm, junction) {
  const scale = 100000;
  const tube = route => {
    const offset = new ClipperLib.ClipperOffset(2, 0.001 * scale);
    offset.AddPath(
      route.points.map(p => ({ X: Math.round(p.x * scale), Y: Math.round(p.y * scale) })),
      ClipperLib.JoinType.jtRound,
      ClipperLib.EndType.etOpenRound,
    );
    const out = new ClipperLib.Paths();
    offset.Execute(out, (radiusMm + 0.01) * scale);
    return out;
  };
  const clip = new ClipperLib.Clipper();
  clip.AddPaths(tube(a), ClipperLib.PolyType.ptSubject, true);
  clip.AddPaths(tube(b), ClipperLib.PolyType.ptClip, true);
  const hit = new ClipperLib.Paths();
  clip.Execute(ClipperLib.ClipType.ctIntersection, hit, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero);
  if (junction) {
    const clearance = radiusMm + 0.02;
    const permitted = Array.from({ length: 64 }, (_, i) => ({ X: Math.round((junction.x + clearance * Math.cos((i * 2 * Math.PI) / 64)) * scale), Y: Math.round((junction.y + clearance * Math.sin((i * 2 * Math.PI) / 64)) * scale) }));
    const audit = new ClipperLib.Clipper();
    audit.AddPaths(hit, ClipperLib.PolyType.ptSubject, true);
    audit.AddPath(permitted, ClipperLib.PolyType.ptClip, true);
    const outside = new ClipperLib.Paths();
    audit.Execute(ClipperLib.ClipType.ctDifference, outside, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero);
    return outside.some(r => Math.abs(ClipperLib.Clipper.Area(r)) > 0);
  }
  return hit.some(r => Math.abs(ClipperLib.Clipper.Area(r)) > 0);
}

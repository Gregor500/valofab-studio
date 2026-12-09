// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
import ClipperLib from 'clipper-lib';
import { rectangle, inside } from './geometry.js';
import { canonicalDomain } from './frame.js';
const SCALE = 100000, path = r => r.map(p => ({ X: Math.round(p.x * SCALE), Y: Math.round(p.y * SCALE) }));
const positive = r => {
  const p = path(r);
  return ClipperLib.Clipper.Orientation(p) ? p : p.reverse();
};
function hull(points) {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y),
    cross = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x),
    half = a => {
      const out = [];
      for (const p of a) {
        while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop();
        out.push(p);
      }
      return out;
    };
  const lo = half(sorted), hi = half([...sorted].reverse());
  return [...lo.slice(0, -1), ...hi.slice(0, -1)];
}
export function feasibleCentres(domain, body, angle, reserve, budget) {
  const pattern = rectangle({ key: 'pattern', componentId: domain.id, x: 0, y: 0, angle }, body, reserve), blocked = [...domain.holes, ...(domain.obstacles ?? [])];
  const material = new ClipperLib.Clipper();
  material.AddPath(positive(domain.outer), ClipperLib.PolyType.ptSubject, true);
  for (const r of blocked) material.AddPath(positive(r), ClipperLib.PolyType.ptClip, true);
  const materialPaths = new ClipperLib.Paths();
  material.Execute(ClipperLib.ClipType.ctDifference, materialPaths, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero);
  const clip = new ClipperLib.Clipper();
  clip.AddPaths(materialPaths, ClipperLib.PolyType.ptSubject, true);
  for (const ring of [domain.outer, ...blocked])
    for (let i = 0; i < ring.length; i++) {
      budget.tick(8);
      const a = ring[i],
        b = ring[(i + 1) % ring.length],
        sweep = hull(
          pattern.flatMap(p => [
            { x: a.x - p.x, y: a.y - p.y },
            { x: b.x - p.x, y: b.y - p.y },
          ]),
        );
      clip.AddPath(positive(sweep), ClipperLib.PolyType.ptClip, true);
    }
  const tree = new ClipperLib.PolyTree();
  clip.Execute(ClipperLib.ClipType.ctDifference, tree, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero);
  const result = [];
  const visit = node => {
    for (const child of node.Childs()) {
      budget.tick();
      if (!child.IsHole()) {
        const outer = child.Contour().map(p => ({ x: p.X / SCALE, y: p.Y / SCALE })),
          holes = child
            .Childs()
            .filter(n => n.IsHole())
            .map(n => n.Contour().map(p => ({ x: p.X / SCALE, y: p.Y / SCALE })));
        if (outer.length >= 3) result.push(canonicalDomain({ id: domain.id, outer, holes }));
      }
      visit(child);
    }
  };
  visit(tree);
  return result.sort((a, b) => JSON.stringify(a.outer).localeCompare(JSON.stringify(b.outer)));
}
export function centreIn(centres, point) {
  return centres.some(f => inside(point, f.outer) && !f.holes.some(h => inside(point, h)));
}
export function interiorRepresentative(domain, budget) {
  const ys = [
      ...new Set(
        domain.outer.map(p => {
          budget?.tick();
          return p.y;
        }),
      ),
    ].sort((a, b) => {
      budget?.tick();
      return a - b;
    }),
    rings = [domain.outer, ...domain.holes];
  for (let i = 0; i < ys.length - 1; i++) {
    const y = (ys[i] + ys[i + 1]) / 2, xs = [];
    for (const r of rings)
      for (let j = 0; j < r.length; j++) {
        budget?.tick();
        const a = r[j], b = r[(j + 1) % r.length];
        if (a.y > y !== b.y > y) xs.push(a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y));
      }
    xs.sort((a, b) => {
      budget?.tick();
      return a - b;
    });
    for (let j = 0; j < xs.length - 1; j++) {
      const p = { x: (xs[j] + xs[j + 1]) / 2, y };
      budget?.tick(rings.reduce((n, r) => n + r.length, 0));
      if (inside(p, domain.outer) && !domain.holes.some(h => inside(p, h))) return p;
    }
  }
  return null;
}

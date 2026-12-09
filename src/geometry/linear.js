import ClipperLib from 'clipper-lib';
import { nativePoints } from './native/model.js';
import { certifyNativeSource } from './native/queries.js';
import { nativeFromPoints } from './dxf.js';
import { signedArea, GeometryError } from './math.js';

const SCALE = 100000;
const path = points => points.map(p => ({ X: Math.round(p.x * SCALE), Y: Math.round(p.y * SCALE) }));
const points = polygon => polygon.map(p => ({ x: p.X / SCALE, y: p.Y / SCALE }));
const fail = message => {
  throw new GeometryError('linear_offset', message);
};

/** Original Clipper scale, cleanup, high-miter offset and complete material difference. */
export function offsetLinearMaterial(part, inset) {
  const rings = [part.outer, ...part.holes].map(b => nativePoints(b.contour));
  if (rings.reduce((sum, ring) => sum + ring.length, 0) > 2000) fail('Authored linear offset exceeds its 2,000-vertex work budget.');
  const offset = (ring, delta) => {
    const kernel = new ClipperLib.ClipperOffset();
    kernel.MiterLimit = 100;
    kernel.AddPath(path(ring), ClipperLib.JoinType.jtMiter, ClipperLib.EndType.etClosedPolygon);
    const output = new ClipperLib.Paths();
    kernel.Execute(output, delta * SCALE);
    return ClipperLib.Clipper.CleanPolygons(output, 1);
  };
  const holes = rings.slice(1).flatMap(ring => offset(ring, inset));
  const materials = [];
  for (const outer of offset(rings[0], -inset)) {
    const kernel = new ClipperLib.Clipper(), tree = new ClipperLib.PolyTree();
    kernel.AddPath(outer, ClipperLib.PolyType.ptSubject, true);
    holes.forEach(hole => kernel.AddPath(hole, ClipperLib.PolyType.ptClip, true));
    kernel.Execute(ClipperLib.ClipType.ctDifference, tree, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero);
    for (const node of tree.Childs()) {
      const perimeter = node.Contour();
      if (!ClipperLib.Clipper.Orientation(perimeter)) perimeter.reverse();
      const counters = node.Childs().map(child => {
        const contour = child.Contour();
        if (ClipperLib.Clipper.Orientation(contour)) contour.reverse();
        return points(contour);
      });
      materials.push({ outer: points(perimeter), holes: counters });
    }
  }
  if (!materials.length) fail('The offset leaves no usable material. Reduce its inset.');
  if (materials.length > 128) fail('The offset exceeds the bounded material-fragment count.');
  // Every final straight segment must remain on an original displaced support;
  // this guards the Clipper result independently of its topology/tree output.
  const supports = rings.flatMap((ring, hole) =>
    ring.map((a, i) => {
      const b = ring[(i + 1) % ring.length], length = Math.hypot(b.x - a.x, b.y - a.y), ux = (b.x - a.x) / length, uy = (b.y - a.y) / length, d = (hole ? -inset : inset) * Math.sign(signedArea(ring));
      return { x: a.x - uy * d, y: a.y + ux * d, ux, uy };
    }),
  );
  let work = 0;
  for (const material of materials)
    for (const ring of [material.outer, ...material.holes])
      for (let i = 0; i < ring.length; i++) {
        const ends = [ring[i], ring[(i + 1) % ring.length]];
        if (
          !supports.some(s => {
            if (++work > 8000000) fail('Linear offset correspondence work budget exceeded.');
            return ends.every(p => Math.abs((p.x - s.x) * s.uy - (p.y - s.y) * s.ux) <= 0.0001);
          })
        )
          fail('An offset edge does not correspond to an original displaced support.');
      }
  const border = (id, vertices) => {
    const contour = nativeFromPoints(vertices, id, 'linear-offset-result');
    contour.spans.forEach(s => {
      s.fidelity = 'exact-derived';
      s.operations = [`linear-material-inset:${inset}`, `input:${part.id}`];
    });
    return { id, contour };
  };
  const output = materials.map((m, i) => {
    const id = materials.length === 1 ? part.id : `${part.id}_piece_${i}`, outerId = materials.length === 1 ? part.outer.id : `${part.outer.id}_piece_${i}`;
    return { id, outer: border(outerId, m.outer), holes: m.holes.map((h, j) => border(`${id}_hole_${j}`, h)) };
  });
  const proof = certifyNativeSource(output.flatMap(p => [{ id: p.outer.id, contour: p.outer.contour, manualRole: 'perimeter' }, ...p.holes.map(h => ({ id: h.id, contour: h.contour, manualRole: 'hole' }))]));
  if (proof.status !== 'verified') fail('The complete linear material topology could not be verified: ' + proof.message);
  return output;
}

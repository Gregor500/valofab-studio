// Runtime mathematics and guards retained from Valofab 9e3c7408; type-only declarations removed.
import { operationContour } from './decompose.js';
import { certifyMaterialTopology, nativeCircleRoots, nativeContainsCoordinate, nativeOutsideDisk, nativeCurveCrossesSegment, nativeCurvePointInsideQuad } from './verification.js';
function nativeMaterialClearance(element) {
  let failure;
  const outer = element.perimeter.native, holes = element.holes.map(h => h.native);
  const part = outer && holes.every(h => h) ? { id: element.id, outer: { id: element.perimeter.id, contour: operationContour(outer) }, holes: element.holes.map((b, i) => ({ id: b.id, contour: operationContour(holes[i]) })) } : null;
  if (!part) failure = 'Native clearance requires complete curve authority.';
  else {
    const topology = certifyMaterialTopology([part], 2e5);
    if (topology.status !== 'verified') failure = topology.reason;
  }
  const run = work => {
    try {
      if (failure) throw new Error(failure);
      work();
      return { status: 'verified' };
    } catch (error) {
      return { status: 'blocked', reason: error instanceof Error ? error.message : 'Uncertain native clearance.' };
    }
  };
  const inside = p => part && nativeContainsCoordinate(part.outer.contour, p) && !part.holes.some(h => nativeContainsCoordinate(h.contour, p));
  return {
    disk: (center, radius) =>
      run(() => {
        if (!Number.isFinite(center.x + center.y) || !Number.isFinite(radius) || radius <= 0 || !inside(center)) throw new Error('Native feature envelope is outside material.');
        for (const border of [part.outer, ...part.holes])
          for (const s of border.contour.spans) if (nativeCircleRoots(s.curve, s.interval, center, radius).length || !nativeOutsideDisk(s.curve, (s.interval[0] + s.interval[1]) / 2, center, radius)) throw new Error('Native feature touches a boundary or counter.');
      }),
    rectangle: corners =>
      run(() => {
        if (corners.length !== 4 || corners.some(p => !Number.isFinite(p.x + p.y))) throw new Error('Invalid native rectangular envelope.');
        const signs = corners.map((a, i) => {
          const b = corners[(i + 1) % 4], c = corners[(i + 2) % 4];
          return Math.sign((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x));
        });
        if (!signs[0] || signs.some(s => s !== signs[0])) throw new Error('Native envelope must be a convex rectangle.');
        if (!corners.every(inside)) throw new Error('Native footprint corner is outside material.');
        for (const border of [part.outer, ...part.holes])
          for (const s of border.contour.spans) {
            for (let i = 0; i < 4; i++) if (nativeCurveCrossesSegment(s.curve, s.interval, corners[i], corners[(i + 1) % 4])) throw new Error('Native footprint crosses or touches a boundary.');
            if (nativeCurvePointInsideQuad(s.curve, (s.interval[0] + s.interval[1]) / 2, corners)) throw new Error('Native footprint encloses an excluded boundary.');
          }
      }),
  };
}
export { nativeMaterialClearance };

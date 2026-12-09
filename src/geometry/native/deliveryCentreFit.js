// Runtime mathematics and guards retained from Valofab 9e3c7408; type-only declarations removed.
import { nativeArrangementPrimitives as query } from './queries.js';
import { nativeQueryArithmetic as a } from './verification.js';
function backingCentreFitFailure(centres, axes, boundaries, contours, openings, ledger) {
  const owners = /* @__PURE__ */ new Map();
  const rings = /* @__PURE__ */ new Map();
  for (const [i, boundary] of boundaries.entries()) {
    ledger.spend();
    const indices = owners.get(boundary.ownerId) ?? [];
    indices.push(i);
    owners.set(boundary.ownerId, indices);
  }
  const ids = /* @__PURE__ */ new Set();
  for (const [i, centre] of centres.entries()) {
    const { id, partId, x, y } = centre;
    const context = `Backing LED centre ${id} on part ${partId} at (${x}, ${y}) mm`;
    const target = typeof id === 'string' && id.length > 0 && id.length <= 512 && typeof partId === 'string' && partId.length > 0 && partId.length <= 512 && !ids.has(id) ? { kind: 'led-centre', centreId: id, partId } : void 0;
    const indices = owners.get(partId);
    if (!indices || !id || !partId || ids.has(id)) return { code: 'invalid', message: `${context}: ${!indices ? 'backing part is missing' : 'invalid centre identity'}.`, ...(target ? { target } : {}) };
    ids.add(id);
    const work = new query.Budget(ledger.localQueryAllowance());
    try {
      const arms = axes.slice(2 * i, 2 * i + 2).map(curve => ({ curve, support: a.support(curve), interval: [0, 1], reversed: false }));
      const point = [a.exact(x), a.exact(-y)];
      let outerCount = 0;
      for (const index of indices) {
        const boundary = boundaries[index];
        work.spend();
        if (boundary.operationId !== 'backing:' + partId) throw new query.Invalid('Backing operation and part disagree.');
        if (!boundary.hole) outerCount++;
        const ring = rings.get(index) ?? query.initial(contours[index], work);
        rings.set(index, ring);
        for (const edge of ring) for (const arm of arms) query.separate(edge, arm, false, work);
        const winding = query.integral(ring, point, work);
        const inside = winding[0] > Math.PI || winding[1] < -Math.PI;
        if (inside === !!boundary.hole) throw new query.Invalid(`Cross is outside backing material at ${boundary.borderId}.`);
      }
      if (outerCount !== 1) throw new query.Invalid('Backing perimeter is ambiguous.');
      for (const arm of arms) {
        const box = [
          [Math.min(arm.curve.a.x, arm.curve.b.x), Math.max(arm.curve.a.x, arm.curve.b.x)],
          [Math.min(arm.curve.a.y, arm.curve.b.y), Math.max(arm.curve.a.y, arm.curve.b.y)],
        ];
        for (const { center, radius } of openings) {
          work.spend();
          if (a.norm(a.minus(box, [a.exact(center.x), a.exact(center.y)]))[0] <= radius) throw new query.Invalid('Cross touches or enters a backing aperture.');
        }
      }
    } catch (error) {
      const { code, message } = query.failure(error, work);
      return { code, message: `${context}: ${message}`, ...(target ? { target } : {}) };
    } finally {
      ledger.spend(work.used);
    }
  }
}
export { backingCentreFitFailure };

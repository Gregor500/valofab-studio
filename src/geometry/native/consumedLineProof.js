// Runtime mathematics and guards retained from Valofab 9e3c7408; type-only declarations removed.
import { canonicalOwnedLineJoin, verifyOwnedLineJoin } from './ownedSupportJoins.js';
import { nativeQueryArithmetic as a } from './verification.js';
function proveConsumedConvexLine(previous, consumed, next, work) {
  work.spend();
  const same = (x, y) => x.x === y.x && x.y === y.y;
  const distance = consumed.distanceMm;
  if (!(distance > 0) || previous.distanceMm !== distance || next.distanceMm !== distance || /* @__PURE__ */ new Set([previous.id, consumed.id, next.id]).size !== 3 || !same(previous.curve.b, consumed.curve.a) || !same(consumed.curve.b, next.curve.a))
    throw Error('Consumed support lacks exact ordered source adjacency/sign');
  const v = s => [a.sub(a.exact(s.curve.b.x), a.exact(s.curve.a.x)), a.sub(a.exact(s.curve.b.y), a.exact(s.curve.a.y))], cross = (x, y) => a.sub(a.mul(x[0], y[1]), a.mul(x[1], y[0]));
  work.spend();
  if (cross(v(previous), v(consumed))[0] <= 0 || cross(v(consumed), v(next))[0] <= 0) throw Error('Consumed support is not a strict convex material chain');
  const left = verifyOwnedLineJoin(previous, consumed, canonicalOwnedLineJoin(previous, consumed), work),
    right = verifyOwnedLineJoin(consumed, next, canonicalOwnedLineJoin(consumed, next), work),
    replacement = verifyOwnedLineJoin(previous, next, canonicalOwnedLineJoin(previous, next), work).pointBounds;
  work.spend();
  const length = a.sub(right.stationBounds[0], left.stationBounds[1]);
  if (!(length[1] < 0)) throw Error('Consumed support still has nonnegative directed extent');
  work.spend();
  const rate = a.div(a.sub(length, a.exact(1)), a.exact(distance)), collapseDistance = a.div(a.exact(-1), rate);
  if (!(collapseDistance[0] > 0 && collapseDistance[1] < distance)) throw Error('Consumed support collapse event is not isolated inside the requested operation');
  work.spend();
  const direction = v(consumed), normal = a.scale([a.neg(direction[1]), direction[0]], a.div(a.exact(distance), a.norm(direction))), origin = a.plus([a.exact(consumed.curve.a.x), a.exact(consumed.curve.a.y)], normal);
  work.spend();
  if (cross(direction, a.minus(replacement, origin))[0] <= 0) throw Error('Removed support is not redundant on the replacement material side');
  const side = (s, point) => {
    work.spend();
    const d = v(s), shift = a.scale([a.neg(d[1]), d[0]], a.div(a.exact(distance), a.norm(d))), base = a.plus([a.exact(s.curve.a.x), a.exact(s.curve.a.y)], shift);
    return cross(d, a.minus(point, base));
  };
  if (side(next, left.pointBounds)[1] >= 0 || side(previous, right.pointBounds)[1] >= 0) throw Error('Consumed local cell exterior halfplanes are not separated');
  return { collapseDistance, replacement, cell: [replacement, left.pointBounds, right.pointBounds] };
}
export { proveConsumedConvexLine };

// Runtime mathematics and guards retained from Valofab 9e3c7408; type-only declarations removed.
import { canonicalOwnedLineJoin } from './ownedSupportJoins.js';
import { canonicalOwnedLineArcJoin } from './ownedArcJoins.js';
import { canonicalCircularEdge } from './canonicalCircularEdge.js';
function reconstructOwnedAnalyticWire(source, order, work) {
  work.spend();
  if (source.length > 4096 || order.length < 2 || order.length > 4096 || new Set(source.map(s => s.id)).size !== source.length || new Set(order).size !== order.length || order.some(i => !Number.isInteger(i) || i < 0 || i >= source.length)) throw Error('Invalid owned wire candidate inventory');
  const starts = new Array(order.length), ends = new Array(order.length), stations = order.map(() => [NaN, NaN]), joins = [];
  for (let i = 0; i < order.length; i++) {
    work.spend();
    const j = (i + 1) % order.length, l = source[order[i]], r = source[order[j]];
    let point, from, to;
    if (l.curve.kind === 'line' && r.curve.kind === 'line') {
      const left = { ...l, curve: l.curve }, right = { ...r, curve: r.curve }, join = canonicalOwnedLineJoin(left, right);
      joins.push(join);
      point = join.point;
      [from, to] = join.stations;
    } else if (l.curve.kind === 'line' && r.curve.kind === 'arc') {
      const left = { ...l, curve: l.curve }, right = { ...r, curve: r.curve }, join = canonicalOwnedLineArcJoin(left, right, 1, 0);
      joins.push(join);
      point = join.point;
      [from, to] = join.stations;
    } else if (l.curve.kind === 'arc' && r.curve.kind === 'line') {
      const line = { ...r, curve: r.curve }, arc = { ...l, curve: l.curve }, join = canonicalOwnedLineArcJoin(line, arc, 0, 1);
      joins.push(join);
      point = join.point;
      [to, from] = join.stations;
    } else throw Error('Owned ARC ARC reconstruction requires a separate continuation certificate');
    ends[i] = point;
    starts[j] = point;
    stations[i][1] = from;
    stations[j][0] = to;
  }
  const curves = order.map((index, i) => {
    work.spend();
    const c = source[index].curve, [lo, hi] = stations[i];
    if (!(Number.isFinite(lo) && Number.isFinite(hi) && hi > lo)) throw Error('Owned output support is reversed or consumed');
    if (c.kind === 'line') return { kind: 'line', a: { ...starts[i] }, b: { ...ends[i] } };
    const arc = { ...c, radius: c.radius - Math.sign(c.sweep) * source[index].distanceMm, start: c.start + c.sweep * lo, sweep: c.sweep * (hi - lo) };
    return canonicalCircularEdge(arc, starts[i], ends[i], work);
  });
  return { curves, joins, stations, order: [...order] };
}
export { reconstructOwnedAnalyticWire };

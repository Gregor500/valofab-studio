// Runtime mathematics and guards retained from Valofab 9e3c7408; type-only declarations removed.
import { verifyOwnedLineJoin } from './ownedSupportJoins.js';
import { verifyOwnedLineArcJoin } from './ownedArcJoins.js';
import { proveConsumedConvexLine } from './consumedLineProof.js';
import { nativeQueryArithmetic as a, verifyBulgeLocus } from './verification.js';
import { nativeArrangementPrimitives as q } from './queries.js';
import { validateCurve } from './model.js';
const same = (a2, b) => a2.x === b.x && a2.y === b.y;
const endpoints = c => {
  if (c.kind === 'line') return [c.a, c.b];
  if (c.kind === 'polyline' && !c.closed && c.vertices.length === 2 && c.vertices[0].bulge !== 0 && c.vertices[1].bulge === 0) return [c.vertices[0].point, c.vertices[1].point];
  throw Error('Owned output is not a canonical LINE or finite circular edge');
};
function verifyOwnedAnalyticWire(source, candidate, work) {
  work.spend();
  const n = source.length, m = candidate.order.length;
  if (n < 2 || n > 4096 || m < 2 || m > n || candidate.curves.length !== m || candidate.joins.length !== m || candidate.stations.length !== m || new Set(source.map(s => s.id)).size !== n || new Set(candidate.order).size !== m || candidate.order.some(i => !Number.isInteger(i) || i < 0 || i >= n))
    throw Error('Owned source/output partition inventory mismatch');
  const consumed = [];
  let covered = 0;
  for (let i = 0; i < m; i++) {
    work.spend();
    const next = (i + 1) % m, si = candidate.order[i], sj = candidate.order[next], step = (sj - si + n) % n;
    covered += step;
    if (step > 2) throw Error('Multiple adjacent consumed supports require a complete arrangement cell certificate');
    if (step === 2) {
      const missing = (si + 1) % n, l = source[si], c = source[missing], r = source[sj];
      if (l.curve.kind !== 'line' || c.curve.kind !== 'line' || r.curve.kind !== 'line') throw Error('Unsupported consumed curved support');
      const certificate = proveConsumedConvexLine({ ...l, curve: l.curve }, { ...c, curve: c.curve }, { ...r, curve: r.curve }, work);
      consumed.push({ source: missing, incidentOutputs: [i, next], certificate });
    }
  }
  if (covered !== n) throw Error('Owned output order does not partition one complete source cycle');
  for (let i = 0; i < m; i++) {
    const j = (i + 1) % m, l = source[candidate.order[i]], r = source[candidate.order[j]], join = candidate.joins[i];
    let from, to;
    if (l.curve.kind === 'line' && r.curve.kind === 'line' && join.kind === 'owned-line-intersection-v1') {
      verifyOwnedLineJoin({ ...l, curve: l.curve }, { ...r, curve: r.curve }, join, work);
      [from, to] = join.stations;
    } else if (l.curve.kind === 'line' && r.curve.kind === 'arc' && join.kind === 'owned-line-arc-continuation-v1' && join.ends[0] === 1 && join.ends[1] === 0) {
      verifyOwnedLineArcJoin({ ...l, curve: l.curve }, { ...r, curve: r.curve }, join, work);
      [from, to] = join.stations;
    } else if (l.curve.kind === 'arc' && r.curve.kind === 'line' && join.kind === 'owned-line-arc-continuation-v1' && join.ends[0] === 0 && join.ends[1] === 1) {
      verifyOwnedLineArcJoin({ ...r, curve: r.curve }, { ...l, curve: l.curve }, join, work);
      [to, from] = join.stations;
    } else throw Error('Owned join kind/adjacency certificate mismatch');
    work.spend();
    if (candidate.stations[i][1] !== from || candidate.stations[j][0] !== to || !same(endpoints(candidate.curves[i])[1], join.point) || !same(endpoints(candidate.curves[j])[0], join.point)) throw Error('Owned interval partition or shared endpoint changed');
  }
  const retained = candidate.order.map((index, i) => {
    work.spend();
    const s = source[index], c = candidate.curves[i], [lo, hi] = candidate.stations[i];
    validateCurve(c);
    if (!(Number.isFinite(lo) && Number.isFinite(hi) && hi > lo && hi > 0 && lo < 1)) throw Error('Owned retained support has empty/reversed source coverage');
    if (s.curve.kind === 'line') {
      if (c.kind !== 'line') throw Error('Owned LINE support changed type');
    } else {
      if (c.kind !== 'polyline' || c.vertices.length !== 2) throw Error('Owned circular support changed type');
      const arc = { ...s.curve, radius: s.curve.radius - Math.sign(s.curve.sweep) * s.distanceMm, start: s.curve.start + s.curve.sweep * lo, sweep: s.curve.sweep * (hi - lo) };
      for (let k = 0; k < 257; k++) work.spend();
      verifyBulgeLocus(c.vertices[0].point, c.vertices[1].point, c.vertices[0].bulge, arc);
    }
    const a2 = Math.max(0, lo), b = Math.min(1, hi), sourcePieces = [];
    if (a2 > 0) sourcePieces.push({ kind: 'trimmed', interval: [0, a2] });
    sourcePieces.push({ kind: 'retained', interval: [a2, b] });
    if (b < 1) sourcePieces.push({ kind: 'trimmed', interval: [b, 1] });
    return { source: index, output: i, interval: [lo, hi], sourcePieces };
  });
  const result = { retained, consumed };
  return result;
}
function verifyConsumptionCells(partitions, wires, sources, work) {
  if (partitions.length !== wires.length || sources.length !== wires.length) throw Error('Consumed cell owner inventory mismatch');
  const cells = partitions.flatMap((partition, owner) => partition.consumed.map(event => ({ owner, event, box: [0, 1].map(axis => [Math.min(...event.certificate.cell.map(v => v[axis][0])), Math.max(...event.certificate.cell.map(v => v[axis][1]))]) })));
  for (let i = 0; i < cells.length; i++)
    for (let j = 0; j < i; j++) {
      work.spend();
      if (!cells[i].box.some((v, k) => v[1] < cells[j].box[k][0] || cells[j].box[k][1] < v[0])) throw Error('Consumed events are not independently disjoint');
    }
  for (const { owner, event, box } of cells) {
    const incident = event.incidentOutputs.map(output => partitions[owner].retained.find(r => r.output === output)?.source);
    if (incident.some(i => i === void 0)) throw Error('Consumed source correspondence missing');
    for (let ring = 0; ring < sources.length; ring++)
      for (let index = 0; index < sources[ring].length; index++) {
        work.spend();
        if (ring === owner && (index === event.source || incident.includes(index))) continue;
        const s = sources[ring][index], c = s.curve;
        validateCurve(c);
        const support = a.support(c), pending = [[0, 1]];
        while (pending.length) {
          work.spend();
          const interval = pending.pop(), base = a.hull({ support, interval, reversed: false });
          let bounds;
          if (c.kind === 'line') {
            const v = [a.sub(a.exact(c.b.x), a.exact(c.a.x)), a.sub(a.exact(c.b.y), a.exact(c.a.y))];
            bounds = a.plus(base, a.scale([a.neg(v[1]), v[0]], a.div(a.exact(s.distanceMm), a.norm(v))));
          } else {
            const center = [a.exact(c.center.x), a.exact(c.center.y)], radius = a.sub(a.exact(c.radius), a.exact(Math.sign(c.sweep) * s.distanceMm));
            if (!(radius[0] > 0)) throw Error('Consumed cell source radius collapsed');
            bounds = a.plus(center, a.scale(a.minus(base, center), a.div(radius, a.exact(c.radius))));
          }
          if (bounds.some((v, k) => v[1] < box[k][0] || box[k][1] < v[0])) continue;
          if (bounds.every((v, k) => v[0] >= box[k][0] && v[1] <= box[k][1])) throw Error('Unrelated source branch cannot be excluded from consumed cell');
          const mid = interval[0] + (interval[1] - interval[0]) / 2;
          if (!(mid > interval[0] && mid < interval[1]) || pending.length >= 4096) throw Error('Consumed source cell exclusion unresolved');
          pending.push([interval[0], mid], [mid, interval[1]]);
        }
      }
  }
  for (let owner = 0; owner < partitions.length; owner++)
    for (const event of partitions[owner].consumed) {
      const box = [0, 1].map(axis => [Math.min(...event.certificate.cell.map(v => v[axis][0])), Math.max(...event.certificate.cell.map(v => v[axis][1]))]);
      for (let ring = 0; ring < wires.length; ring++)
        for (let index = 0; index < wires[ring].length; index++) {
          work.spend();
          if (ring === owner && event.incidentOutputs.includes(index)) continue;
          const contour = {
            kind: 'native-curves-v1',
            coordinates: 'editor-y-down-mm',
            closed: false,
            spans: [{ id: 'cell:' + ring + ':' + index, sourceHandle: null, sourceType: 'candidate', sourceNormal: [0, 0, 1], interval: [0, 1], reversed: false, fidelity: 'exact-derived', operations: [], curve: wires[ring][index] }],
          };
          const pending = q.initial(contour, work);
          while (pending.length) {
            work.spend();
            const p = pending.pop(), bounds = q.range(p, work);
            if (bounds.some((v, i) => v[1] < box[i][0] || box[i][1] < v[0])) continue;
            if (pending.length >= 4096) throw Error('Consumed cell proof scratch budget exceeded');
            const children = q.split(p, work);
            pending.push(...children);
          }
        }
    }
}
export { verifyConsumptionCells, verifyOwnedAnalyticWire };

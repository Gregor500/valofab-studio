// Runtime mathematics and guards retained from Valofab 9e3c7408; type-only declarations removed.
import { canonicalCircularEdge } from './canonicalCircularEdge.js';
import { evaluate } from './model.js';
const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y });
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
const mul = (a, t) => ({ x: a.x * t, y: a.y * t });
const dot = (a, b) => a.x * b.x + a.y * b.y;
const cross = (a, b) => a.x * b.y - a.y * b.x;
const norm = a => Math.hypot(a.x, a.y);
const unit = a => mul(a, 1 / norm(a));
const left = a => ({ x: -a.y, y: a.x });
const tangent = (c, t) => (c.kind === 'line' ? unit(sub(c.b, c.a)) : mul({ x: -Math.sin(c.start + c.sweep * t), y: Math.cos(c.start + c.sweep * t) }, Math.sign(c.sweep)));
function chainPair(source, corner, work) {
  const n = source.length, P = evaluate(source[corner].curve, 0), bisector = unit(add(mul(tangent(source[(corner + n - 1) % n].curve, 1), -1), tangent(source[corner].curve, 0)));
  const walk = sign => {
    let h = 0;
    const chain = [];
    for (let step = 0; step < n - 1; step++) {
      work.spend();
      const edge = ((sign === 1 ? corner + step : corner - 1 - step) + 2 * n) % n, c = source[edge].curve;
      if (c.kind !== 'line') break;
      const a = sign === 1 ? c.a : c.b, b = sign === 1 ? c.b : c.a, high = dot(sub(b, P), bisector);
      if (!(high > h)) break;
      chain.push({ edge, a, b, u: unit(sub(b, a)), length: norm(sub(b, a)), h0: h, h1: high, step, sign });
      h = high;
    }
    return chain;
  };
  return { bisector, l: walk(-1), r: walk(1) };
}
function atHeight(chain, height, work) {
  let lo = 0, hi = chain.length;
  while (lo < hi) {
    work.spend();
    const mid = lo + Math.floor((hi - lo) / 2);
    if (chain[mid].h1 < height) lo = mid + 1;
    else hi = mid;
  }
  const s = chain[lo];
  if (!s) throw Error('Finite chain height is outside its domain');
  const t = (height - s.h0) / (s.h1 - s.h0);
  return { point: add(s.a, mul(sub(s.b, s.a), t)), edge: s.edge, t: s.sign === 1 ? t : 1 - t, step: s.step };
}
function lineHit(a, u, b, v) {
  const d = cross(u, v);
  return d ? add(a, mul(u, cross(sub(b, a), v) / d)) : null;
}
function solve(source, corner, kind, sizeMm, work) {
  const { bisector, l, r } = chainPair(source, corner, work);
  if (!l.length || !r.length) throw Error('Curved finite treatment endpoint is unsupported');
  const solutions = [];
  let bestRadiusHeight = Infinity;
  if (kind === 'chamfer') {
    const limit = Math.min(l.at(-1).h1, r.at(-1).h1), breaks = [.../* @__PURE__ */ new Set([0, limit, ...[...l, ...r].map(s => s.h1).filter(h => h < limit)])];
    for (let i2 = 0; i2 < breaks.length * Math.ceil(Math.log2(breaks.length + 1)); i2++) work.spend();
    breaks.sort((a, b) => a - b);
    for (let i2 = 1; i2 < breaks.length; i2++) {
      work.spend();
      const lo = breaks[i2 - 1],
        hi = breaks[i2],
        A = sub(atHeight(r, lo, work).point, atHeight(l, lo, work).point),
        B = mul(sub(sub(atHeight(r, hi, work).point, atHeight(l, hi, work).point), A), 1 / (hi - lo)),
        qa = dot(B, B),
        qb = 2 * dot(A, B),
        qc = dot(A, A) - sizeMm * sizeMm,
        disc = qb * qb - 4 * qa * qc;
      if (qa === 0 && qc === 0) throw Error('Constant-width treatment cell has nonunique roots');
      if (!(qa > 0 && disc >= 0)) continue;
      for (const x of [(-qb - Math.sqrt(disc)) / (2 * qa), (-qb + Math.sqrt(disc)) / (2 * qa)])
        if (x >= 0 && x <= hi - lo) {
          const height = lo + x, begin = atHeight(l, height, work), end = atHeight(r, height, work);
          if (solutions.some(s => s.height === height)) continue;
          solutions.push({ corner, kind, sizeMm, begin, end, generated: { kind: 'line', a: begin.point, b: end.point }, consumed: [], bisector, height });
        }
      if (solutions.length) break;
    }
  } else {
    for (const a of l)
      for (const b of r) {
        work.spend();
        if (a.h0 > bestRadiusHeight + sizeMm || b.h0 > bestRadiusHeight + sizeMm) break;
        const sign = 1, center = lineHit(add(a.a, mul(left(a.u), sign * sizeMm)), a.u, add(b.a, mul(left(b.u), -sign * sizeMm)), b.u);
        if (!center) continue;
        const x = dot(sub(center, a.a), a.u), y = dot(sub(center, b.a), b.u);
        if (x < 0 || x > a.length || y < 0 || y > b.length) continue;
        const A = add(a.a, mul(a.u, x)), B = add(b.a, mul(b.u, y)), start = Math.atan2(A.y - center.y, A.x - center.x);
        let sweep = Math.atan2(B.y - center.y, B.x - center.x) - start;
        while (sweep > 0) sweep -= 2 * Math.PI;
        while (sweep <= -2 * Math.PI) sweep += 2 * Math.PI;
        if (Math.abs(sweep) >= Math.PI) continue;
        const distance = (p, a2, b2) => {
          const v = sub(b2, a2), t = Math.max(0, Math.min(1, dot(sub(p, a2), v) / dot(v, v)));
          return norm(sub(p, add(a2, mul(v, t))));
        };
        let blocked = false;
        for (const s of [...l.slice(0, a.step + 1), ...r.slice(0, b.step + 1)]) {
          work.spend();
          if (distance(center, s.a, s.b) < sizeMm - 1e-8) {
            blocked = true;
            break;
          }
        }
        if (blocked) continue;
        const centerHeight = dot(sub(center, evaluate(source[corner].curve, 0)), bisector);
        if (!(centerHeight > 0)) continue;
        bestRadiusHeight = Math.min(bestRadiusHeight, centerHeight);
        solutions.push({
          corner,
          kind,
          sizeMm,
          begin: { point: A, edge: a.edge, t: 1 - x / a.length, step: a.step },
          end: { point: B, edge: b.edge, t: y / b.length, step: b.step },
          generated: { kind: 'arc', center, radius: sizeMm, start, sweep },
          consumed: [],
          bisector,
          height: dot(sub(center, evaluate(source[corner].curve, 0)), bisector),
        });
      }
  }
  let chosen;
  for (const solution of solutions) {
    work.spend();
    if (solution.height > 0 && (!chosen || solution.height < chosen.height)) chosen = solution;
  }
  if (!chosen) throw Error('Finite treatment has no admissible first local root');
  let i = (chosen.begin.edge + 1) % source.length;
  while (i !== chosen.end.edge) {
    work.spend();
    chosen.consumed.push(i);
    i = (i + 1) % source.length;
    if (chosen.consumed.length >= source.length) throw Error('Cyclic treatment consumption');
  }
  return chosen;
}
function buildFiniteChainTreatment(source, kind, sizeMm, work) {
  work.spend();
  if (!source.length || source.length > 2048 || !Number.isFinite(sizeMm) || sizeMm < 0 || sizeMm > 2e3 || !['chamfer', 'fillet'].includes(kind)) throw Error('Invalid finite treatment domain/dimension');
  const corners = [];
  if (sizeMm)
    for (let k = 0; k < source.length; k++) {
      work.spend();
      const u = tangent(source[(k + source.length - 1) % source.length].curve, 1), v = tangent(source[k].curve, 0);
      if (cross(u, v) < 0 && dot(u, v) < 0) corners.push(k);
    }
  const treatments = corners.map(k => solve(source, k, kind, sizeMm, work)), trims = source.map(() => [0, 1]), ends = source.map(s => [evaluate(s.curve, 0), evaluate(s.curve, 1)]), removed = /* @__PURE__ */ new Set(), insert = /* @__PURE__ */ new Map();
  for (const [index, t] of treatments.entries()) {
    work.spend();
    trims[t.begin.edge][1] = Math.min(trims[t.begin.edge][1], t.begin.t);
    trims[t.end.edge][0] = Math.max(trims[t.end.edge][0], t.end.t);
    ends[t.begin.edge][1] = t.begin.point;
    ends[t.end.edge][0] = t.end.point;
    for (const i of t.consumed) {
      work.spend();
      if (removed.has(i)) throw Error('Overlapping consumed treatment chains');
      removed.add(i);
    }
    if (insert.has(t.begin.edge)) throw Error('Overlapping treatment insertion');
    insert.set(t.begin.edge, index);
  }
  const output = [], pieces = [];
  for (let i = 0; i < source.length; i++) {
    work.spend();
    if (removed.has(i)) {
      if (insert.has(i) || trims[i][0] !== 0 || trims[i][1] !== 1) throw Error('Treatment consumes another trim boundary');
      continue;
    }
    const [lo, hi] = trims[i], c = source[i].curve;
    if (!(hi > lo && lo >= 0 && hi <= 1)) throw Error('Finite treatment exhausts its support');
    if (lo === 0 && hi === 1) output.push(structuredClone(source[i].retainedCurve ?? c));
    else {
      if (c.kind !== 'line') throw Error('Curved finite endpoint treatment is unsupported');
      output.push({ kind: 'line', a: { ...ends[i][0] }, b: { ...ends[i][1] } });
    }
    pieces.push({ source: i, interval: [lo, hi], treatment: null });
    const treatment = insert.get(i);
    if (treatment !== void 0) {
      const t = treatments[treatment];
      output.push(t.generated.kind === 'line' ? structuredClone(t.generated) : canonicalCircularEdge(t.generated, t.begin.point, t.end.point, work));
      pieces.push({ source: null, interval: [0, 1], treatment });
    }
  }
  return { output, pieces, treatments, sourceCount: source.length, kind, sizeMm };
}
export { buildFiniteChainTreatment };

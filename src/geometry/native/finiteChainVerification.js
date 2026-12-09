// Runtime mathematics and guards retained from Valofab 9e3c7408; type-only declarations removed.
import { nativeQueryArithmetic as a, verifyBulgeLocus } from './verification.js';
import { validateCurve } from './model.js';
import { encloseOwnedLineIntersection } from './ownedSupportJoins.js';
import { canonicalJSON } from '../digest.js';
const point = p => [a.exact(p.x), a.exact(p.y)];
const cross = (u, v) => a.sub(a.mul(u[0], v[1]), a.mul(u[1], v[0]));
const absMax = v => Math.max(Math.abs(v[0]), Math.abs(v[1]));
const same = (p, q) => p.x === q.x && p.y === q.y;
const view = new DataView(new ArrayBuffer(8));
function integer(x) {
  view.setFloat64(0, x);
  const bits = view.getBigUint64(0), e = Number((bits >> 52n) & 2047n), m = bits & ((1n << 52n) - 1n), v = e ? (m + (1n << 52n)) << BigInt(e - 1) : m;
  return bits >> 63n ? -v : v;
}
function eligible(l, r, w) {
  w.spend();
  if (l.curve.kind === 'line' && r.curve.kind === 'line') {
    for (let k = 0; k < 4; k++) w.spend();
    const u2 = [integer(l.curve.b.x) - integer(l.curve.a.x), integer(l.curve.b.y) - integer(l.curve.a.y)], v2 = [integer(r.curve.b.x) - integer(r.curve.a.x), integer(r.curve.b.y) - integer(r.curve.a.y)];
    return u2[0] * v2[1] - u2[1] * v2[0] < 0n && u2[0] * v2[0] + u2[1] * v2[1] < 0n;
  }
  const u = a.evaluate(a.support(l.curve), [1, 1])[1], v = a.evaluate(a.support(r.curve), [0, 0])[1], turn = cross(u, v), dot = a.dot(u, v);
  if (turn[0] >= 0 || dot[0] >= 0) return false;
  if (turn[1] < 0 && dot[1] < 0) return true;
  throw Error('Finite treatment corner eligibility is uncertain');
}
function frame(source, corner, w) {
  w.spend();
  const l = source[(corner + source.length - 1) % source.length].curve, r = source[corner].curve;
  const P = a.evaluate(a.support(r), [0, 0])[0], lv = a.evaluate(a.support(l), [1, 1])[1], rv = a.evaluate(a.support(r), [0, 0])[1], u = a.scale(lv, a.div(a.exact(-1), a.norm(lv))), v = a.scale(rv, a.div(a.exact(1), a.norm(rv))), sum = a.plus(u, v), b = a.scale(sum, a.div(a.exact(1), a.norm(sum)));
  if (!(cross(u, v)[0] > 0 && a.dot(u, v)[0] > 0)) throw Error('Finite treatment void opening is not certified acute');
  return { P, b, e: [a.neg(b[1]), b[0]] };
}
function chains(source, corner, f, sign, w, stopEdge, cutoff) {
  const out = [];
  for (let k = 0; k < source.length - 1; k++) {
    w.spend();
    const edge = ((sign === 1 ? corner + k : corner - 1 - k) + 2 * source.length) % source.length, c = source[edge].curve;
    if (c.kind !== 'line') {
      if (stopEdge !== void 0) throw Error('Finite treatment crosses an unsupported curved source domain');
      break;
    }
    const A = point(sign === 1 ? c.a : c.b), B = point(sign === 1 ? c.b : c.a), v = a.minus(B, A), h0 = k === 0 ? a.exact(0) : a.dot(a.minus(A, f.P), f.b), h1 = a.dot(a.minus(B, f.P), f.b), advance = a.dot(v, f.b);
    if (cutoff !== void 0 && h0[0] > cutoff) break;
    if (advance[1] <= 0) {
      if (stopEdge !== void 0) throw Error('Finite treatment crosses a nonmonotone domain');
      break;
    }
    if (!(advance[0] > 0)) throw Error('Finite chain height monotonicity is uncertain');
    out.push({ edge, sign, A, B, v, h0, h1, advance });
    if (edge === stopEdge) return out;
  }
  if (stopEdge !== void 0) throw Error('Finite endpoint is not in its source-owned local chain');
  return out;
}
function atHeight(s, h, w) {
  w.spend();
  return a.plus(s.A, a.scale(s.v, a.div(a.sub(h, s.h0), s.advance)));
}
function station(source, s, w) {
  w.spend();
  const c = source[s.edge]?.curve;
  if (!c || c.kind !== 'line' || !Number.isFinite(s.t) || !(s.t > 0 && s.t < 1) || ![s.point.x, s.point.y].every(Number.isFinite)) throw Error('Finite treatment endpoint is not strictly inside a LINE domain');
  const expected = a.plus(point(c.a), a.scale(a.minus(point(c.b), point(c.a)), a.exact(s.t)));
  if (a.norm(a.minus(point(s.point), expected))[1] > 1e-8) throw Error('Finite treatment source station/endpoint mismatch');
  return expected;
}
function pointMatches(p, bounds) {
  if (a.norm(a.minus(point(p), bounds))[1] > 1e-8) throw Error('Finite root endpoint exceeds independent enclosure');
}
function proveChamfer(source, t, size, w) {
  const f = frame(source, t.corner, w), L = chains(source, t.corner, f, -1, w, t.begin.edge), R = chains(source, t.corner, f, 1, w, t.end.edge), l = L.at(-1), r = R.at(-1);
  if (L.length * R.length > 2e5 - w.used) throw Error('Finite flat cell budget exhausted');
  const width = (x, y, h) => a.dot(a.minus(atHeight(y, h, w), atHeight(x, h, w)), f.e), slope = a.dot(a.minus(a.scale(r.v, a.div(a.exact(1), r.advance)), a.scale(l.v, a.div(a.exact(1), l.advance))), f.e);
  if (!(slope[0] > 0)) throw Error('Finite flat selected height root is not simple/increasing');
  const intercept = width(l, r, [0, 0]), root = a.div(a.sub(a.exact(size), intercept), slope), lo = Math.max(l.h0[1], r.h0[1]), hi = Math.min(l.h1[0], r.h1[0]);
  if (!(root[0] > lo && root[1] < hi && root[0] > 0)) throw Error('Finite flat root straddles a chain breakpoint or lies outside its finite cell');
  for (const x of L)
    for (const y of R) {
      w.spend();
      if (x === l && y === r) continue;
      const lo2 = Math.max(0, x.h0[0], y.h0[0]), hi2 = Math.min(x.h1[1], y.h1[1]);
      if (hi2 < lo2) continue;
      if (!(hi2 < root[0])) throw Error('Finite flat earlier height cell is not ordered');
      for (const h of [lo2, hi2]) {
        const value = h === 0 && x === L[0] && y === R[0] ? a.exact(0) : width(x, y, a.exact(h));
        if (!(value[0] >= 0 && value[1] < size)) throw Error('Finite flat has an earlier or uncertain local root');
      }
    }
  pointMatches(t.begin.point, atHeight(l, root, w));
  pointMatches(t.end.point, atHeight(r, root, w));
  if (t.generated.kind !== 'line' || !same(t.generated.a, t.begin.point) || !same(t.generated.b, t.end.point)) throw Error('Finite flat generated endpoint mismatch');
  w.spend();
  if (absMax(a.sub(a.norm(a.minus(point(t.end.point), point(t.begin.point))), a.exact(size))) > 1e-8) throw Error('Finished flat does not have the requested length');
}
function diskDistance(center, curve, w) {
  w.spend();
  const A = point(curve.a), v = a.minus(point(curve.b), A), projection = a.div(a.dot(a.minus(center, A), v), a.dot(v, v)), finite = [Math.max(0, Math.min(1, projection[0])), Math.max(0, Math.min(1, projection[1]))];
  return a.norm(a.minus(center, a.plus(A, a.scale(v, finite))));
}
function radiusPair(source, left, right, radius, w) {
  const l = source[left], r = source[right];
  if (l.curve.kind !== 'line' || r.curve.kind !== 'line') throw Error('Curved fillet endpoint is unsupported');
  return encloseOwnedLineIntersection({ ...l, curve: l.curve, distanceMm: -radius }, { ...r, curve: r.curve, distanceMm: -radius }, w);
}
function proveFillet(source, t, size, w) {
  if (t.generated.kind !== 'arc' || t.generated.radius !== size || !(t.generated.sweep < 0 && t.generated.sweep > -Math.PI)) throw Error('Finite fillet radius/directed minor branch changed');
  const circle = t.generated, f = frame(source, t.corner, w), selected = radiusPair(source, t.begin.edge, t.end.edge, size, w), H = a.dot(a.minus(selected.pointBounds, f.P), f.b);
  if (!(H[0] > 0)) throw Error('Finite fillet centre is not in the local void');
  pointMatches(circle.center, selected.pointBounds);
  const cutoff = a.add(H, a.exact(size))[1], L = chains(source, t.corner, f, -1, w, void 0, cutoff), R = chains(source, t.corner, f, 1, w, void 0, cutoff);
  if (!L.some(s => s.edge === t.begin.edge) || !R.some(s => s.edge === t.end.edge) || L.length * R.length > 2e5 - w.used) throw Error('Finite fillet pruned source domain/budget invalid');
  const admissiblePrefix = (center, left, right, penetration) => {
    for (const s of [...L.slice(0, L.indexOf(left)), ...R.slice(0, R.indexOf(right))]) {
      const c = source[s.edge].curve;
      if (c.kind !== 'line') throw Error('Unexpected curved consumed prefix');
      const d = diskDistance(center, c, w);
      if (penetration && d[1] < size) return true;
      if (!penetration && !(d[0] >= size)) throw Error('Finite fillet disk penetrates or cannot clear a consumed source prefix');
    }
    return false;
  };
  const ls = L.find(s => s.edge === t.begin.edge), rs = R.find(s => s.edge === t.end.edge);
  admissiblePrefix(selected.pointBounds, ls, rs, false);
  for (const [i, endpoint] of [t.begin, t.end].entries()) {
    w.spend();
    const curve = source[endpoint.edge].curve;
    if (curve.kind !== 'line') throw Error('Expected finite LINE');
    const v = a.minus(point(curve.b), point(curve.a)), unit = a.scale(v, a.div(a.exact(1), a.norm(v))), radial = a.minus(point(endpoint.point), point(circle.center));
    if (absMax(a.dot(radial, unit)) > 1e-8 || absMax(a.sub(a.norm(radial), a.exact(size))) > 1e-8) throw Error('Finite fillet requested tangency/radius is unproved');
    const expected = a.plus(point(curve.a), a.scale(v, selected.stationBounds[i]));
    pointMatches(endpoint.point, expected);
    const arcPoint = a.evaluate(a.support(circle), a.exact(i))[0];
    pointMatches(endpoint.point, arcPoint);
    const directed = [radial[1], a.neg(radial[0])];
    if (!(a.dot(directed, v)[0] > 0)) throw Error('Finite fillet tangent direction reversed');
  }
  for (const left of L)
    for (const right of R) {
      w.spend();
      if (left.edge === t.begin.edge && right.edge === t.end.edge) continue;
      const other = radiusPair(source, left.edge, right.edge, size, w);
      if (other.stationBounds.some(v => v[1] < 0 || v[0] > 1)) continue;
      const height = a.dot(a.minus(other.pointBounds, f.P), f.b);
      if (height[1] <= 0 || height[0] > H[1]) continue;
      if (admissiblePrefix(other.pointBounds, left, right, true)) continue;
      throw Error('Finite fillet has an earlier/equal or uncertain competing centre');
    }
}
function verifyFiniteChainTreatment(source, kind, size, c, w) {
  w.spend();
  if (!source.length || source.length > 2048 || !Number.isFinite(size) || size < 0 || size > 2e3 || c.kind !== kind || c.sizeMm !== size || c.sourceCount !== source.length || c.treatments.length > source.length || c.output.length !== c.pieces.length || c.output.length > 4096)
    throw Error('Finite treatment recipe/inventory mismatch');
  for (const s of source) {
    w.spend();
    validateCurve(s.curve);
  }
  const corners = [];
  if (size) {
    for (let k = 0; k < source.length; k++) if (eligible(source[(k + source.length - 1) % source.length], source[k], w)) corners.push(k);
  }
  if (canonicalJSON(corners) !== canonicalJSON(c.treatments.map(t => t.corner))) throw Error('Finite treatment omitted/duplicated an eligible source corner');
  const trims = source.map(() => [0, 1]), endpoints = source.map(s => (s.curve.kind === 'line' ? [s.curve.a, s.curve.b] : [null, null])), removed = /* @__PURE__ */ new Set(), inserts = /* @__PURE__ */ new Map(), claims = source.map(() => []);
  const consume = (edge, lo, hi) => {
    w.spend();
    if (!(hi > lo && lo >= 0 && hi <= 1) || claims[edge].some(([a2, b]) => lo < b && a2 < hi)) throw Error('Overlapping finite treatment source ownership');
    claims[edge].push([lo, hi]);
  };
  for (const [index, t] of c.treatments.entries()) {
    if (t.kind !== kind || t.sizeMm !== size || t.begin.edge === t.end.edge) throw Error('Finite treatment kind/dimension/domain mismatch');
    station(source, t.begin, w);
    station(source, t.end, w);
    const expected = [];
    let edge = (t.begin.edge + 1) % source.length;
    while (edge !== t.end.edge) {
      w.spend();
      expected.push(edge);
      if (expected.length >= source.length) throw Error('Cyclic finite treatment domain');
      edge = (edge + 1) % source.length;
    }
    if (canonicalJSON(expected) !== canonicalJSON(t.consumed) || expected.some(i => source[i].curve.kind !== 'line')) throw Error('Finite treatment consumed interval inventory mismatch');
    consume(t.begin.edge, t.begin.t, 1);
    consume(t.end.edge, 0, t.end.t);
    for (const i of expected) {
      consume(i, 0, 1);
      removed.add(i);
    }
    trims[t.begin.edge][1] = Math.min(trims[t.begin.edge][1], t.begin.t);
    trims[t.end.edge][0] = Math.max(trims[t.end.edge][0], t.end.t);
    endpoints[t.begin.edge][1] = t.begin.point;
    endpoints[t.end.edge][0] = t.end.point;
    if (inserts.has(t.begin.edge)) throw Error('Duplicate treatment output ownership');
    inserts.set(t.begin.edge, index);
    if (kind === 'chamfer') proveChamfer(source, t, size, w);
    else proveFillet(source, t, size, w);
  }
  let output = 0;
  for (let i = 0; i < source.length; i++) {
    w.spend();
    if (removed.has(i)) {
      if (trims[i][0] !== 0 || trims[i][1] !== 1 || inserts.has(i)) throw Error('Finite treatment consumed another endpoint domain');
      continue;
    }
    const [lo, hi] = trims[i];
    if (!(hi > lo)) throw Error('Finite treatments exhaust a shared source support');
    const p = c.pieces[output], curve = c.output[output++];
    if (!p || !curve || p.source !== i || p.treatment !== null || p.interval[0] !== lo || p.interval[1] !== hi) throw Error('Finite retained output/source partition mismatch');
    validateCurve(curve);
    if (lo === 0 && hi === 1) {
      if (canonicalJSON(curve) !== canonicalJSON(source[i].retainedCurve ?? source[i].curve)) throw Error('Untouched finite source geometry changed');
    } else if (curve.kind !== 'line' || !endpoints[i][0] || !endpoints[i][1] || !same(curve.a, endpoints[i][0]) || !same(curve.b, endpoints[i][1])) throw Error('Finite retained trim endpoint changed');
    const index = inserts.get(i);
    if (index !== void 0) {
      const t = c.treatments[index], p2 = c.pieces[output], curve2 = c.output[output++];
      if (!p2 || !curve2 || p2.source !== null || p2.treatment !== index || p2.interval[0] !== 0 || p2.interval[1] !== 1) throw Error('Finite generated edge inventory mismatch');
      validateCurve(curve2);
      if (t.generated.kind === 'line') {
        if (canonicalJSON(curve2) !== canonicalJSON(t.generated)) throw Error('Generated flat changed');
      } else {
        if (curve2.kind !== 'polyline' || curve2.closed || curve2.vertices.length !== 2 || curve2.vertices[1].bulge !== 0 || !same(curve2.vertices[0].point, t.begin.point) || !same(curve2.vertices[1].point, t.end.point)) throw Error('Generated circular edge changed');
        for (let k = 0; k < 257; k++) w.spend();
        verifyBulgeLocus(t.begin.point, t.end.point, curve2.vertices[0].bulge, t.generated);
      }
    }
  }
  if (output !== c.output.length) throw Error('Finite output contains extra source or treatment intervals');
}
export { verifyFiniteChainTreatment };

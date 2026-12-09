// Runtime mathematics and guards retained from Valofab 9e3c7408; type-only declarations removed.
import { DIAGNOSTIC_WORK_LIMIT } from './diagnosticWorkPolicy.js';
import { canonicalJSON } from '../digest.js';
import { nativeArrangementPrimitives as p } from './queries.js';
import { nativeQueryArithmetic as a } from './verification.js';
import { validateNative } from './model.js';
const sourcePatch = /* @__PURE__ */ Symbol('native-private-source-patch');
function lineKey(p2) {
  if (p2.curve.kind !== 'line' || p2.interval[0] !== 0 || p2.interval[1] !== 1) return null;
  const ends = [
    [p2.curve.a.x, p2.curve.a.y],
    [p2.curve.b.x, p2.curve.b.y],
  ];
  if (ends[0][0] > ends[1][0] || (ends[0][0] === ends[1][0] && ends[0][1] > ends[1][1])) ends.reverse();
  return canonicalJSON(ends);
}
function exactLineEnd(p2, end) {
  if (p2.curve.kind !== 'line' || p2.interval[0] !== 0 || p2.interval[1] !== 1) return null;
  return end !== p2.reversed ? p2.curve.b : p2.curve.a;
}
function exactBoundaryShapeKey(n, work) {
  validateNative(n);
  const reverse = v => (v.kind === 'line' ? { kind: 'line', a: v.b, b: v.a } : v.kind === 'bulge' ? { kind: 'bulge', a: v.b, b: v.a, bulge: -v.bulge } : { ...v, reversed: !v.reversed });
  const atoms = [];
  for (const span of n.spans) {
    work.spend();
    const c = span.curve, part = [];
    if (c.kind === 'polyline' && span.interval[0] === 0 && span.interval[1] === 1) {
      for (let i = 0; i < c.vertices.length - (c.closed ? 0 : 1); i++) {
        work.spend();
        const p2 = c.vertices[i], q = c.vertices[(i + 1) % c.vertices.length];
        part.push(p2.bulge === 0 ? { kind: 'line', a: p2.point, b: q.point } : { kind: 'bulge', a: p2.point, b: q.point, bulge: p2.bulge });
      }
    } else if (c.kind === 'line' && span.interval[0] === 0 && span.interval[1] === 1) part.push({ kind: 'line', a: c.a, b: c.b });
    else {
      if (c.kind === 'spline') for (const values of [c.controls, c.knots, c.weights ?? [], c.fit]) for (const _value of values) work.spend();
      part.push({ kind: 'curve', curve: c, interval: [...span.interval], reversed: false });
    }
    atoms.push(...(span.reversed ? part.reverse().map(reverse) : part));
  }
  if (!atoms.length) throw Error('Empty native cycle identity');
  const minimal = rows => {
    let i = 0, j = 1, k = 0;
    const n2 = rows.length;
    while (i < n2 && j < n2 && k < n2) {
      work.spend();
      const a2 = rows[(i + k) % n2], b = rows[(j + k) % n2];
      if (a2 === b) {
        k++;
        continue;
      }
      if (a2 > b) {
        i += k + 1;
        if (i === j) i++;
      } else {
        j += k + 1;
        if (i === j) j++;
      }
      k = 0;
    }
    const start = Math.min(i, j);
    return canonicalJSON([...rows.slice(start), ...rows.slice(0, start)]);
  };
  const forward = minimal(atoms.map(v => canonicalJSON(v))), backward = minimal([...atoms].reverse().map(v => canonicalJSON(reverse(v))));
  return canonicalJSON({ closed: n.closed, coordinates: n.coordinates, atoms: forward < backward ? forward : backward });
}
class NativeMaterialProofLedger extends p.Budget {
  started = performance.now();
  cacheHits = 0;
  pairCoverage = 0;
  boundsExcludedPairs = 0;
  residentPatches = 0;
  cache = /* @__PURE__ */ new Map();
  shapeCache = /* @__PURE__ */ new Map();
  lineEvidence = /* @__PURE__ */ new Map();
  pairEvidence = /* @__PURE__ */ new Set();
  lineHits = 0;
  pairHits = 0;
  get reuseDiagnostics() {
    return Object.freeze({ lineHits: this.lineHits, pairHits: this.pairHits });
  }
  prepare(raw) {
    const known = /* @__PURE__ */ new Map(), unknown = [], keys = [];
    raw.forEach((p2, i) => {
      this.spend();
      const key = lineKey(p2);
      keys.push(key);
      const bounds = key ? this.lineEvidence.get(key) : void 0;
      if (bounds) {
        this.lineHits++;
        known.set(i, bounds);
      } else unknown.push({ ...p2, [sourcePatch]: i });
    });
    p.shortLines(unknown, this);
    const refined = unknown.length ? p.regular(unknown, this) : [];
    const groups = /* @__PURE__ */ new Map();
    for (const patch of refined) {
      this.spend();
      const index = patch[sourcePatch];
      if (!Number.isInteger(index) || index < 0 || index >= raw.length || known.has(index)) throw Error('Native refinement provenance mismatch');
      const group = groups.get(index) ?? [];
      group.push(patch);
      groups.set(index, group);
    }
    const all = [], boxes = [];
    raw.forEach((patch, index) => {
      const cached = known.get(index);
      if (cached) {
        all.push(patch);
        boxes.push(cached);
        return;
      }
      const group = groups.get(index);
      if (!group?.length) throw Error('Native refinement lost a source patch');
      for (const refined2 of group) {
        const bounds = p.range(refined2, this);
        all.push(refined2);
        boxes.push(bounds);
        const key = lineKey(refined2);
        if (key) {
          if (this.lineEvidence.size >= 8192 && !this.lineEvidence.has(key)) throw Error('Native local proof storage budget exceeded');
          this.lineEvidence.set(key, bounds);
        }
      }
    });
    if (all.length < 3) {
      const expanded = p.regular(all, this);
      return { all: expanded, boxes: expanded.map(patch => p.range(patch, this)) };
    }
    return { all, boxes };
  }
  adjacent(left, right) {
    this.spend();
    const l = lineKey(left), r = lineKey(right), a2 = exactLineEnd(left, true), b = exactLineEnd(right, false);
    const key = l && r && a2 && b && a2.x === b.x && a2.y === b.y && p.sameJoin(left, right) ? canonicalJSON([l < r ? [l, r] : [r, l], [a2.x, a2.y]]) : null;
    if (key && this.pairEvidence.has(key)) {
      this.pairHits++;
      return;
    }
    p.separate(left, right, true, this);
    if (key) {
      if (this.pairEvidence.size >= 8192 && !this.pairEvidence.has(key)) throw Error('Native adjacency proof storage budget exceeded');
      this.pairEvidence.add(key);
    }
  }
  tree(boxes, lo = 0, hi = boxes.length) {
    this.spend();
    if (hi - lo === 1) return { lo, hi, bounds: boxes[lo] };
    const mid = lo + Math.floor((hi - lo) / 2), left = this.tree(boxes, lo, mid), right = this.tree(boxes, mid, hi);
    return { lo, hi, bounds: [0, 1].map(i => [Math.min(left.bounds[i][0], right.bounds[i][0]), Math.max(left.bounds[i][1], right.bounds[i][1])]), children: [left, right] };
  }
  localDurationMs;
  continuationDeadline;
  constructor(mode, continuation) {
    if (mode !== void 0 && mode !== 'machining-diagnostic-9653') throw Error('Invalid machining diagnostic mode');
    super(mode === 'machining-diagnostic-9653' ? DIAGNOSTIC_WORK_LIMIT : 2e5, mode === 'machining-diagnostic-9653' ? DIAGNOSTIC_WORK_LIMIT : 2e5);
    this.localDurationMs = mode === 'machining-diagnostic-9653' ? 12e4 : 9e4;
    if (continuation) {
      if (
        mode !== 'machining-diagnostic-9653' ||
        !['placement', 'full'].includes(continuation.phase) ||
        !Number.isSafeInteger(continuation.used) ||
        continuation.used < 0 ||
        continuation.used >= DIAGNOSTIC_WORK_LIMIT ||
        !Number.isFinite(continuation.remainingMs) ||
        continuation.remainingMs <= 0 ||
        continuation.remainingMs > 12e4 ||
        !Number.isFinite(continuation.wallDeadlineAt) ||
        !Number.isFinite(continuation.monoDeadlineEpochMs) ||
        continuation.monoDeadlineEpochMs > performance.timeOrigin + performance.now() + 12e4
      )
        throw Error('Invalid arrangement continuation');
      this.used = continuation.used;
      this.continuationDeadline = { mono: Math.min(performance.now() + continuation.remainingMs, continuation.monoDeadlineEpochMs - performance.timeOrigin), wall: continuation.wallDeadlineAt };
    }
  }
  spend() {
    super.spend();
    if (performance.now() - this.started > this.localDurationMs || (this.continuationDeadline && (performance.now() >= this.continuationDeadline.mono || Date.now() >= this.continuationDeadline.wall))) throw Error('Native complete-owner deadline exceeded');
  }
  verify(parts) {
    verifyIndexedMaterialBody(parts, this, c => this.ring(c));
  }
  enclosedArea(contour) {
    return [...this.ring(contour).area];
  }
  orientation(contour) {
    const area = this.ring(contour).area;
    if (area[0] > 0) return 1;
    if (area[1] < 0) return -1;
    throw Error('Uncertain owned source orientation');
  }
  lineArea(all) {
    this.spend();
    const start = exactLineEnd(all[0], false);
    const origin = [a.exact(start.x), a.exact(start.y)];
    let sum = a.exact(0);
    for (const patch of all) {
      this.spend();
      const p2 = exactLineEnd(patch, false), q = exactLineEnd(patch, true);
      const u = a.minus([a.exact(p2.x), a.exact(p2.y)], origin), v = a.minus([a.exact(q.x), a.exact(q.y)], origin);
      sum = a.add(sum, a.mul(a.exact(0.5), a.sub(a.mul(u[0], v[1]), a.mul(u[1], v[0]))));
    }
    return sum;
  }
  /** Internal arrangement evidence, never a runtime admission capability.
   * Whole-cycle reversal/rotation preserves shape, not signed orientation.
   * Source orientation must continue to use orientation(), not this view. */
  boundaryShape(contour) {
    const key = exactBoundaryShapeKey(contour, this), old = this.shapeCache.get(key);
    if (old) {
      this.spend();
      this.cacheHits++;
      return old;
    }
    const proof = this.ring(contour);
    this.shapeCache.set(key, proof);
    return proof;
  }
  ring(contour) {
    this.spend();
    validateNative(contour);
    if (!contour.closed) throw Error('Native material requires a closed contour');
    let supports = 0;
    for (const s of contour.spans) {
      this.spend();
      const n = s.curve.kind === 'polyline' ? s.curve.vertices.length : s.curve.kind === 'spline' ? s.curve.controls.length : 1;
      supports += n;
      if (supports > 4096) throw Error('Native ring proof allocation budget exceeded');
      for (let i = 0; i < n; i++) this.spend();
    }
    const key = canonicalJSON({ closed: contour.closed, spans: contour.spans.map(s => ({ curve: s.curve, interval: s.interval, reversed: s.reversed })) });
    const old = this.cache.get(key);
    if (old) {
      this.spend();
      this.cacheHits++;
      this.pairCoverage += old.selfPairs;
      return old;
    }
    const snapshot = structuredClone(contour), raw = p.initial(snapshot, this);
    const { all, boxes } = this.prepare(raw);
    let exact = false;
    if (all.every(patch => lineKey(patch) !== null)) {
      exact = true;
      for (let i = 0; i < all.length; i++) {
        this.spend();
        const a2 = exactLineEnd(all[i], true), b = exactLineEnd(all[(i + 1) % all.length], false);
        if (a2.x !== b.x || a2.y !== b.y || !p.sameJoin(all[i], all[(i + 1) % all.length])) {
          exact = false;
          break;
        }
      }
    }
    if (!exact) p.certifyJoins(all, this);
    if (this.residentPatches + all.length > 8192) throw Error('Native immutable proof storage budget exceeded');
    const tree = this.tree(boxes), bounds = tree.bounds, area = exact ? this.lineArea(all) : p.integral(all, null, this);
    if (bounds.some(v => v[0] < -1e5 || v[1] > 1e5) || (area[0] <= 0.01 && area[1] >= -0.01)) throw Error('Native material coordinate/area envelope is unqualified');
    let local;
    const prior = this.pairCoverage, priorBounds = this.boundsExcludedPairs;
    const forward = p.forwardCover(all, this);
    selfTree(
      tree,
      (i, j) => {
        if (j === i + 1) this.adjacent(all[i], all[j]);
        else if (i === 0 && j === all.length - 1) this.adjacent(all[j], all[i]);
        else {
          local ??= p.localCover(all, this);
          if (!local(i, j)) p.separate(all[i], all[j], false, this);
        }
      },
      this,
      forward,
    );
    const expected = (all.length * (all.length - 1)) / 2;
    if (this.pairCoverage - prior !== expected) throw Error('Native self Cartesian coverage mismatch');
    const result = { all, bounds, area, tree, boxes, selfPairs: expected, selfBoundsExcluded: this.boundsExcludedPairs - priorBounds };
    const seen = /* @__PURE__ */ new WeakSet();
    const freeze = value => {
      if (!value || typeof value !== 'object' || seen.has(value)) return;
      seen.add(value);
      for (const entry of Object.values(value)) freeze(entry);
      Object.freeze(value);
    };
    freeze(result);
    this.residentPatches += all.length;
    this.cache.set(key, result);
    return result;
  }
}
const exactView = new DataView(new ArrayBuffer(8));
function dyadicInteger(x) {
  exactView.setFloat64(0, x);
  const bits = exactView.getBigUint64(0), e = Number((bits >> 52n) & 2047n), m = bits & ((1n << 52n) - 1n), v = e ? (m + (1n << 52n)) << BigInt(e - 1) : m;
  return bits >> 63n ? -v : v;
}
function exactRayInside(point, outer, work) {
  let winding = 0;
  for (let i = 0; i < outer.all.length; i++) {
    work.spend();
    const patch = outer.all[i], A = exactLineEnd(patch, false), B = exactLineEnd(patch, true);
    if (!A || !B) {
      const box = outer.boxes[i];
      if (box[1][1] < point.y || box[1][0] > point.y || box[0][1] < point.x) continue;
      return null;
    }
    if ((A.x === point.x && A.y === point.y) || (B.x === point.x && B.y === point.y) || (A.y === B.y && A.y === point.y && point.x >= Math.min(A.x, B.x) && point.x <= Math.max(A.x, B.x))) throw Error('Native containment point contacts a boundary');
    const up = A.y <= point.y && B.y > point.y, down = B.y <= point.y && A.y > point.y;
    if (!up && !down) continue;
    work.spend();
    const ax = dyadicInteger(A.x), ay = dyadicInteger(A.y), orient = (dyadicInteger(B.x) - ax) * (dyadicInteger(point.y) - ay) - (dyadicInteger(B.y) - ay) * (dyadicInteger(point.x) - ax);
    if (orient === 0n) throw Error('Native containment point lies on a LINE');
    if (up && orient > 0n) winding++;
    if (down && orient < 0n) winding--;
  }
  if (Math.abs(winding) > 1) throw Error('Native simple-owner winding is inconsistent');
  return winding !== 0;
}
function pairs(left, right, leaf, work, forward) {
  work.spend();
  work.pairs++;
  if (a.norm(a.minus(left.bounds, right.bounds))[0] > 1e-4) {
    work.boundsExcludedPairs += (left.hi - left.lo) * (right.hi - right.lo);
    work.pairCoverage += (left.hi - left.lo) * (right.hi - right.lo);
    return;
  }
  if (forward && left.hi <= right.lo && forward(left.lo, right.hi - 1)) {
    work.pairCoverage += (left.hi - left.lo) * (right.hi - right.lo);
    return;
  }
  if (!left.children && !right.children) {
    work.pairCoverage++;
    leaf(left.lo, right.lo);
    return;
  }
  if (left.children && (!right.children || left.hi - left.lo >= right.hi - right.lo)) {
    pairs(left.children[0], right, leaf, work, forward);
    pairs(left.children[1], right, leaf, work, forward);
  } else {
    pairs(left, right.children[0], leaf, work, forward);
    pairs(left, right.children[1], leaf, work, forward);
  }
}
function selfTree(root, leaf, work, forward) {
  work.spend();
  if (!root.children) return;
  if (forward?.(root.lo, root.hi - 1)) {
    work.pairs++;
    const count = root.hi - root.lo;
    work.pairCoverage += (count * (count - 1)) / 2;
    return;
  }
  const [l, r] = root.children;
  selfTree(l, leaf, work, forward);
  pairs(l, r, leaf, work, forward);
  selfTree(r, leaf, work, forward);
}
function verifyIndexedMaterial(parts, ledger) {
  ledger.verify(parts);
}
function verifyIndexedMaterialBody(parts, ledger, getRing) {
  ledger.spend();
  if (!parts.length || parts.length > 128) throw Error('Invalid native material inventory');
  const ids = /* @__PURE__ */ new Set(), partIds = /* @__PURE__ */ new Set();
  let inputSupports = 0;
  const rings = parts.flatMap(part => {
    if (partIds.has(part.id)) throw Error('Duplicate material owner');
    partIds.add(part.id);
    return [part.outer, ...part.holes].map(border => {
      ledger.spend();
      if (ids.has(border.id)) throw Error('Duplicate native boundary inventory');
      ids.add(border.id);
      for (const s of border.contour.spans) {
        inputSupports += s.curve.kind === 'polyline' ? s.curve.vertices.length - (s.curve.closed ? 0 : 1) : 1;
        if (inputSupports > 4096) throw Error('Native material support allocation budget exceeded');
      }
      return { part, border, proof: getRing(border.contour) };
    });
  });
  for (let i = 0; i < rings.length; i++)
    for (let j = 0; j < i; j++) {
      const l = rings[i].proof, r = rings[j].proof, before = ledger.pairCoverage;
      pairs(l.tree, r.tree, (x, y) => p.separate(l.all[x], r.all[y], false, ledger), ledger);
      if (ledger.pairCoverage - before !== l.all.length * r.all.length) throw Error('Native whole Cartesian coverage mismatch');
    }
  const inside = (inner, outer) => {
    ledger.spend();
    const literal = exactLineEnd(inner.all[0], false);
    const point = literal ? [a.exact(literal.x), a.exact(literal.y)] : p.endpoint(inner.all[0], false, ledger);
    if (literal) ledger.spend();
    if (a.norm(a.minus(outer.bounds, point))[0] > 1e-4) return false;
    if (literal) {
      const crossing = exactRayInside(literal, outer, ledger);
      if (crossing !== null) return crossing;
    }
    const winding = p.integral(outer.all, point, ledger);
    return winding[0] > Math.PI || winding[1] < -Math.PI;
  };
  const owned = parts.map(part => ({ part, outer: rings.find(r => r.border === part.outer).proof, holes: part.holes.map(h => rings.find(r => r.border === h).proof) }));
  for (const owner of owned) {
    for (let i = 0; i < owner.holes.length; i++) {
      const hole = owner.holes[i];
      if (!inside(hole, owner.outer)) throw Error('Native counter containment is outside its owner');
      for (let j = 0; j < i; j++) if (inside(hole, owner.holes[j]) || inside(owner.holes[j], hole)) throw Error('Native counter ownership overlaps or nests');
    }
  }
  for (let i = 0; i < owned.length; i++)
    for (let j = 0; j < i; j++)
      for (const [l, r] of [
        [owned[i], owned[j]],
        [owned[j], owned[i]],
      ])
        if (inside(l.outer, r.outer) && !r.holes.some(h => inside(l.outer, h))) throw Error('Native material owners overlap');
}
export { NativeMaterialProofLedger, exactBoundaryShapeKey, verifyIndexedMaterial };

// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
import { segmentsCross, distanceSegment } from './geometry.js';
const U = Number.EPSILON / 2;
const exactNumber = n => (Object.is(n, -0) ? '-0' : String(n));
const padding = (...v) => 64 * U * (1 + v.reduce((n, x) => n + Math.abs(x), 0));
// First-key proof and nearest projection use this same literal projection formula.
function projection(raw, rep, { a, b }) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((raw.x - a.x) * dx + (raw.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  const q = { x: a.x + t * dx, y: a.y + t * dy };
  return { x: q.x + (rep.x - q.x) * 1e-4, y: q.y + (rep.y - q.y) * 1e-4 };
}
function contenderBounds(n, rep, rawMagnitude) {
  const e = 128 * Number.EPSILON * (1 + Math.abs(n.x0) + Math.abs(n.x1) + Math.abs(n.y0) + Math.abs(n.y1) + Math.abs(rep.x) + Math.abs(rep.y) + 2 * rawMagnitude);
  return { x0: n.x0 + (rep.x - n.x0) * 1e-4 - e, x1: n.x1 + (rep.x - n.x1) * 1e-4 + e, y0: n.y0 + (rep.y - n.y0) * 1e-4 - e, y1: n.y1 + (rep.y - n.y1) * 1e-4 + e };
}
export class DomainIndex {
  materialSegmentCache = new Map();
  membershipCache = new Map();
  projectionCache = new Map();
  nodeCount = 0;
  beginMaterialServicePhase() {
    this.budget.tick(1 + this.membershipCache.size + this.materialSegmentCache.size + this.projectionCache.size);
    this.membershipCache.clear();
    this.materialSegmentCache.clear();
    this.projectionCache.clear();
  }
  get retainedRecords() {
    return 3 * this.edgeCount + this.nodeCount + this.membershipCache.size + this.projectionCache.size + this.materialSegmentCache.size;
  }
  materialEdgesInBox(box) {
    const stack = [...this.roots], edges = [];
    while (stack.length) {
      this.budget.tick();
      const n = stack.pop(), e = padding(n.x0, n.x1, n.y0, n.y1, box.x0, box.x1, box.y0, box.y1);
      if (n.x1 + e < box.x0 || n.x0 - e > box.x1 || n.y1 + e < box.y0 || n.y0 - e > box.y1) continue;
      if (n.edges) {
        for (const edge of n.edges) {
          this.budget.tick();
          if (edge.x1 + e >= box.x0 && edge.x0 - e <= box.x1 && edge.y1 + e >= box.y0 && edge.y0 - e <= box.y1) edges.push(edge);
        }
      } else stack.push(n.left, n.right);
    }
    return edges.sort((a, b) => {
      this.budget.tick();
      return a.ordinal - b.ordinal;
    });
  }
  roots = [];
  constructor(domain, budget, withParity = true, sourceOnly = false, cacheEnabled = true) {
    this.budget = budget;
    this.withParity = withParity;
    this.sourceOnly = sourceOnly;
    this.cacheEnabled = cacheEnabled;
    let ordinal = 0;
    const all = [];
    for (const [ring, points] of [domain.outer, ...domain.holes].entries()) {
      const edges = [];
      for (let i = 0; i < points.length; i++) {
        budget.tick();
        const a = { ...points[i] }, b = { ...points[(i + 1) % points.length] };
        const e = { a, b, ordinal: ordinal++, ring, edge: i, x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), y0: Math.min(a.y, b.y), y1: Math.max(a.y, b.y) };
        edges.push(e);
        all.push(e);
      }
      this.roots.push(this.build(edges));
    }
    this.edgeCount = all.length;
    this.root = this.roots[0];
    budget.count('indexVerticesBuilt', all.length);
    budget.count('indexFragmentsBuilt');
    budget.counters.maxSingleIndexRecords = Math.max(budget.counters.maxSingleIndexRecords ?? 0, this.retainedRecords);
  }
  originalEdgeCandidates(a, c, tolerance = 1e-8, certifiedExclusion = false) {
    const result = [], stack = [...this.roots], x0 = Math.min(a.x, c.x) - tolerance, x1 = Math.max(a.x, c.x) + tolerance, y0 = Math.min(a.y, c.y) - tolerance, y1 = Math.max(a.y, c.y) + tolerance;
    while (stack.length) {
      this.budget.tick();
      const n = stack.pop(), err = padding(n.x0, n.x1, n.y0, n.y1, x0, x1, y0, y1);
      if (certifiedExclusion && (n.x1 < x0 - err || n.x0 > x1 + err || n.y1 < y0 - err || n.y0 > y1 + err)) continue;
      if (n.edges) {
        for (const edge of n.edges) {
          this.budget.tick();
          if (!certifiedExclusion || (edge.x1 >= x0 - err && edge.x0 <= x1 + err && edge.y1 >= y0 - err && edge.y0 <= y1 + err)) result.push(edge);
        }
      } else {
        if (n.right) stack.push(n.right);
        if (n.left) stack.push(n.left);
      }
    }
    return result.sort((a, c) => {
      this.budget.tick();
      return a.ordinal - c.ordinal;
    });
  }
  build(edges) {
    if (!edges.length) return { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity, edges: [] };
    const sort = axis =>
      [...edges].sort((a, b) => {
        this.budget.tick();
        return axis === 'x' ? a.x0 + a.x1 - (b.x0 + b.x1) || a.ordinal - b.ordinal : a.y0 + a.y1 - (b.y0 + b.y1) || a.ordinal - b.ordinal;
      });
    const build = (xs, ys, depth) => {
      this.budget.tick(xs.length);
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const e of xs) {
        x0 = Math.min(x0, e.x0);
        x1 = Math.max(x1, e.x1);
        y0 = Math.min(y0, e.y0);
        y1 = Math.max(y1, e.y1);
      }
      this.nodeCount++;
      this.budget.count('indexNodesBuilt');
      const n = { x0, x1, y0, y1 };
      if (xs.length <= 8 || depth >= 32) {
        n.edges = xs;
        if (this.withParity)
          n.endpointYs = xs
            .flatMap(e => [e.a.y, e.b.y])
            .sort((a, b) => {
              this.budget.tick();
              return a - b;
            });
        if (this.withParity) this.budget.tick(xs.length * 2);
        return n;
      }
      const order = this.sourceOnly || x1 - x0 >= y1 - y0 ? xs : ys, mid = order.length >>> 1, leftSet = this.sourceOnly ? null : new Set(order.slice(0, mid));
      this.budget.tick(order.length);
      const xl = this.sourceOnly ? xs.slice(0, mid) : [], xr = this.sourceOnly ? xs.slice(mid) : [], yl = [], yr = [];
      if (!this.sourceOnly) {
        for (const e of xs) {
          this.budget.tick();
          (leftSet.has(e) ? xl : xr).push(e);
        }
        for (const e of ys) {
          this.budget.tick();
          (leftSet.has(e) ? yl : yr).push(e);
        }
      }
      n.left = build(xl, yl, depth + 1);
      n.right = build(xr, yr, depth + 1);
      if (!this.withParity) return n;
      const left = n.left.endpointYs, right = n.right.endpointYs, merged = [];
      let i = 0, j = 0;
      while (i < left.length || j < right.length) {
        this.budget.tick();
        merged.push(j === right.length || (i < left.length && left[i] <= right[j]) ? left[i++] : right[j++]);
      }
      n.endpointYs = merged;
      return n;
    };
    return build(sort('x'), this.sourceOnly ? [] : sort('y'), 0);
  }
  ringInside(p, root) {
    let hit = false;
    const stack = [root];
    while (stack.length) {
      this.budget.tick();
      const n = stack.pop();
      const err = padding(n.x0, n.x1, n.y0, n.y1, p.x, p.y);
      if (p.y < n.y0 - err || p.y > n.y1 + err || p.x > n.x1 + err) continue;
      if (p.x < n.x0 - err && n.endpointYs) {
        let lo = 0, hi = n.endpointYs.length;
        while (lo < hi) {
          this.budget.tick();
          const mid = (lo + hi) >>> 1;
          if (n.endpointYs[mid] <= p.y) lo = mid + 1;
          else hi = mid;
        }
        if ((n.endpointYs.length - lo) % 2) hit = !hit;
        continue;
      }
      if (n.edges) {
        for (const e of n.edges) {
          this.budget.tick();
          const a = e.b, b = e.a;
          if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
        }
      } else {
        stack.push(n.left, n.right);
      }
    }
    return hit;
  }
  inside(p) {
    this.budget.tick(2);
    const key = exactNumber(p.x) + ':' + exactNumber(p.y);
    if (this.membershipCache.has(key)) {
      this.budget.count('membershipCacheHits');
      return this.membershipCache.get(key);
    }
    let result = this.ringInside(p, this.roots[0]);
    if (result) {
      for (let i = 1; i < this.roots.length; i++)
        if (this.ringInside(p, this.roots[i])) {
          result = false;
          break;
        }
    }
    if (this.cacheEnabled && this.membershipCache.size < 4096) {
      this.membershipCache.set(key, result);
      this.budget.count('membershipRecordsCreated');
      this.budget.counters.maxMembershipCacheRecords = Math.max(this.budget.counters.maxMembershipCacheRecords ?? 0, this.membershipCache.size);
    }
    return result;
  }

  noMaterialBoundaryInBox(box) {
    return this.noBoundaryInBox(box, this.roots);
  }
  noBoundaryInBox(box, roots) {
    const stack = [...roots];
    while (stack.length) {
      this.budget.tick();
      const n = stack.pop(), e = padding(n.x0, n.x1, n.y0, n.y1, box.x0, box.x1, box.y0, box.y1);
      if (n.x1 + e < box.x0 || n.x0 - e > box.x1 || n.y1 + e < box.y0 || n.y0 - e > box.y1) continue;
      if (n.edges) {
        for (const edge of n.edges) {
          this.budget.tick();
          if (edge.x1 + e >= box.x0 && edge.x0 - e <= box.x1 && edge.y1 + e >= box.y0 && edge.y0 - e <= box.y1) return false;
        }
      } else stack.push(n.left, n.right);
    }
    return true;
  }
  materialSegment(a, b) {
    this.budget.tick(2);
    const ka = exactNumber(a.x) + ':' + exactNumber(a.y), kb = exactNumber(b.x) + ':' + exactNumber(b.y), key = ka < kb ? ka + '>' + kb : kb + '>' + ka;
    if (this.materialSegmentCache.has(key)) {
      this.budget.count('materialSegmentCacheHits');
      return this.materialSegmentCache.get(key);
    }
    const result = this.computeMaterialSegment(a, b);
    if (this.cacheEnabled && this.materialSegmentCache.size < 8192) this.materialSegmentCache.set(key, result);
    return result;
  }
  computeMaterialSegment(a, b) {
    if (!this.inside(a) || !this.inside(b)) return false;
    const x0 = Math.min(a.x, b.x) - 1e-8, x1 = Math.max(a.x, b.x) + 1e-8, y0 = Math.min(a.y, b.y) - 1e-8, y1 = Math.max(a.y, b.y) + 1e-8, stack = [...this.roots];
    while (stack.length) {
      this.budget.tick();
      const n = stack.pop();
      if (n.x1 < x0 || n.x0 > x1 || n.y1 < y0 || n.y0 > y1) continue;
      if (n.edges) {
        for (const e of n.edges) {
          this.budget.tick(3);
          if (distanceSegment(a, e.a, e.b) <= 1e-8 || distanceSegment(b, e.a, e.b) <= 1e-8 || segmentsCross(a, b, e.a, e.b)) return false;
        }
      } else stack.push(n.left, n.right);
    }
    return this.inside({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  }
  candidate(raw, rep) {
    this.budget.tick(4);
    const key = exactNumber(raw.x) + ':' + exactNumber(raw.y) + ':' + exactNumber(rep.x) + ':' + exactNumber(rep.y);
    if (this.projectionCache.has(key)) {
      this.budget.count('projectionCacheHits');
      return this.projectionCache.get(key);
    }
    const result = this.inside(raw) ? raw : this.nearestAdmissible(raw, rep);
    if (this.cacheEnabled && this.projectionCache.size < 4096) {
      this.projectionCache.set(key, result);
      this.budget.count('projectionRecordsCreated');
      this.budget.counters.maxProjectionCacheRecords = Math.max(this.budget.counters.maxProjectionCacheRecords ?? 0, this.projectionCache.size);
    }
    return result;
  }
  outerBoundary(p) {
    const stack = [this.roots[0]];
    while (stack.length) {
      this.budget.tick();
      const n = stack.pop(), e = 1e-8 + padding(n.x0, n.x1, n.y0, n.y1, p.x, p.y);
      if (p.x < n.x0 - e || p.x > n.x1 + e || p.y < n.y0 - e || p.y > n.y1 + e) continue;
      if (n.edges) {
        for (const edge of n.edges) {
          this.budget.tick();
          if (distanceSegment(p, edge.a, edge.b) <= 1e-8) return true;
        }
      } else stack.push(n.left, n.right);
    }
    return false;
  }
  outerCrosses(a, b) {
    const box = { x0: Math.min(a.x, b.x) - 1e-8, x1: Math.max(a.x, b.x) + 1e-8, y0: Math.min(a.y, b.y) - 1e-8, y1: Math.max(a.y, b.y) + 1e-8 }, stack = [this.roots[0]];
    while (stack.length) {
      this.budget.tick();
      const n = stack.pop();
      if (n.x1 + 1e-8 < box.x0 || n.x0 - 1e-8 > box.x1 || n.y1 + 1e-8 < box.y0 || n.y0 - 1e-8 > box.y1) continue;
      if (n.edges) {
        for (const e of n.edges) {
          this.budget.tick();
          if (segmentsCross(a, b, e.a, e.b)) return true;
        }
      } else stack.push(n.left, n.right);
    }
    return false;
  }
  keyContenders(cell, rep, rawMagnitude, maxEdges = 4096) {
    if (!Number.isFinite(rawMagnitude) || rawMagnitude < 0 || rawMagnitude > 1e6 || !Number.isInteger(maxEdges) || maxEdges < 0 || ![rep.x, rep.y].every(n => Number.isFinite(n) && Math.abs(n) <= 1e6)) return null;
    const edges = [];
    const stack = [...this.roots];
    while (stack.length) {
      this.budget.tick();
      this.budget.count('firstKeyProofNodes');
      const n = stack.pop();
      if (![n.x0, n.x1, n.y0, n.y1].every(v => Number.isFinite(v) && Math.abs(v) <= 1e6)) return null;
      const { x0, x1, y0, y1 } = contenderBounds(n, rep, rawMagnitude);
      if (x1 < cell.x0 || x0 > cell.x1 || y1 < cell.y0 || y0 > cell.y1) continue;
      if (n.edges) {
        for (const edge of n.edges) {
          this.budget.tick();
          const { x0: xa, x1: xb, y0: ya, y1: yb } = contenderBounds(edge, rep, rawMagnitude);
          if (!(xb < cell.x0 || xa > cell.x1 || yb < cell.y0 || ya > cell.y1)) {
            if (edges.length >= maxEdges) return null;
            this.budget.tick();
            edges.push(edge);
          }
        }
      } else stack.push(n.left, n.right);
    }
    return {
      edgeCount: edges.length,
      mayWrite: (raw, key) => {
        if (![raw.x, raw.y].every(v => Number.isFinite(v) && Math.abs(v) <= rawMagnitude)) return null;
        for (const edge of edges) {
          this.budget.tick();
          this.budget.count('keyContenderProjections');
          const p = projection(raw, rep, edge);
          if (![p.x, p.y].every(Number.isFinite)) return null;
          if (p.x.toFixed(5) + ':' + p.y.toFixed(5) === key) return true;
        }
        return false;
      },
    };
  }

  noOuterBoundaryIn(box) {
    return this.noBoundaryInBox(box, [this.roots[0]]);
  }
  integerOuterInside(p) {
    let hit = false;
    const stack = [this.roots[0]];
    while (stack.length) {
      this.budget.tick();
      const n = stack.pop(), e = padding(n.x0, n.x1, n.y0, n.y1, p.x, p.y);
      if (p.y < n.y0 - e || p.y > n.y1 + e || p.x > n.x1 + e) continue;
      if (n.edges) {
        for (const edge of n.edges) {
          this.budget.tick();
          const a = edge.a, b = edge.b;
          if (a.y > p.y !== b.y > p.y) {
            const dy = BigInt(b.y) - BigInt(a.y), cross = (BigInt(b.x) - BigInt(a.x)) * (BigInt(p.y) - BigInt(a.y)) - (BigInt(p.x) - BigInt(a.x)) * dy;
            if (dy > 0n ? cross > 0n : cross < 0n) hit = !hit;
          }
        }
      } else stack.push(n.left, n.right);
    }
    return hit;
  }
  nearestAdmissible(raw, rep) {
    const lower = n => {
      const e = padding(n.x0, n.x1, n.y0, n.y1, rep.x, rep.y, raw.x, raw.y);
      const xa = n.x0 + (rep.x - n.x0) * 1e-4, xb = n.x1 + (rep.x - n.x1) * 1e-4, ya = n.y0 + (rep.y - n.y0) * 1e-4, yb = n.y1 + (rep.y - n.y1) * 1e-4;
      const dx = Math.max(0, Math.min(xa, xb) - e - raw.x, raw.x - Math.max(xa, xb) - e), dy = Math.max(0, Math.min(ya, yb) - e - raw.y, raw.y - Math.max(ya, yb) - e);
      return Math.max(0, Math.hypot(dx, dy) - e);
    };
    const heap = [];
    const push = node => {
      this.budget.tick();
      const v = { node, bound: lower(node) };
      let i = heap.length;
      heap.push(v);
      while (i) {
        this.budget.tick();
        const parent = (i - 1) >>> 1;
        if (heap[parent].bound <= v.bound) break;
        heap[i] = heap[parent];
        i = parent;
        heap[i] = v;
      }
    };
    const pop = () => {
      this.budget.tick();
      const first = heap[0], last = heap.pop();
      if (heap.length) {
        let i = 0;
        heap[0] = last;
        while (true) {
          this.budget.tick();
          let child = i * 2 + 1;
          if (child >= heap.length) break;
          if (child + 1 < heap.length && heap[child + 1].bound < heap[child].bound) child++;
          if (last.bound <= heap[child].bound) break;
          heap[i] = heap[child];
          i = child;
          heap[i] = last;
        }
      }
      return first;
    };
    for (const root of this.roots) push(root);
    let best = null, distance = Infinity, ordinal = Infinity;
    while (heap.length) {
      const { node, bound } = pop();
      if (bound > distance) break;
      if (node.edges) {
        for (const edge of node.edges) {
          this.budget.tick();
          const p = projection(raw, rep, edge), d = Math.hypot(p.x - raw.x, p.y - raw.y);
          if ((d < distance || (d === distance && edge.ordinal < ordinal)) && this.inside(p)) {
            best = p;
            distance = d;
            ordinal = edge.ordinal;
          }
        }
      } else {
        push(node.left);
        push(node.right);
      }
    }
    return best;
  }
}
export function ringBounds(r, budget) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of r) {
    budget?.tick();
    x0 = Math.min(x0, p.x);
    x1 = Math.max(x1, p.x);
    y0 = Math.min(y0, p.y);
    y1 = Math.max(y1, p.y);
  }
  return { x0, x1, y0, y1 };
}

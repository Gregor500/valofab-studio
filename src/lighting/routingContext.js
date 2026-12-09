// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
import { DomainIndex, ringBounds } from './spatialIndex.js';
import { inside, onBoundary, segmentsCross, rectangle } from './geometry.js';
const coord = v => (Object.is(v, -0) ? '-0' : String(v));
const pointKey = p => coord(p.x) + ':' + coord(p.y);
const intersects = (a, b) => {
  const values = [a.x0, a.x1, a.y0, a.y1, b.x0, b.x1, b.y0, b.y1];
  if (values.some(v => !Number.isFinite(v))) return true;
  const e = 1e-8 + 64 * Number.EPSILON * (1 + values.reduce((n, v) => n + Math.abs(v), 0));
  return a.x0 <= b.x1 + e && a.x1 >= b.x0 - e && a.y0 <= b.y1 + e && a.y1 >= b.y0 - e;
};
export class PreparedRouting {
  legalMemo = new Map();
  segmentMemo = new Map();
  pointModules = new Map();
  segmentModules = new Map();
  blockerRecords = 0;
  constructor(domain, seats, body, budget) {
    this.budget = budget;
    budget.tick([domain.outer, ...domain.holes, ...(domain.obstacles ?? [])].reduce((n, r) => n + r.length, 0) + seats.length * 4);
    this.domain = structuredClone(domain);
    this.indexes = [this.domain.outer, ...this.domain.holes, ...(this.domain.obstacles ?? [])].map(r => new DomainIndex({ id: domain.id, outer: r, holes: [] }, budget, true, true));
    this.modules = seats.map(s => {
      const ring = rectangle(structuredClone(s), body);
      return { key: s.key, ring, box: ringBounds(ring, budget) };
    });
    this.root = this.build(this.modules.map((_, i) => i));
    budget.count('routingContexts');
  }
  build(ids) {
    if (!ids.length) return null;
    this.budget.tick(ids.length);
    const box = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
    for (const i of ids) {
      const b = this.modules[i].box;
      box.x0 = Math.min(box.x0, b.x0);
      box.x1 = Math.max(box.x1, b.x1);
      box.y0 = Math.min(box.y0, b.y0);
      box.y1 = Math.max(box.y1, b.y1);
    }
    if (ids.length <= 8) return { box, ids };
    const axis = box.x1 - box.x0 >= box.y1 - box.y0 ? 'x' : 'y';
    ids.sort((i, j) => {
      this.budget.tick();
      const a = this.modules[i].box, b = this.modules[j].box;
      return axis === 'x' ? a.x0 + a.x1 - (b.x0 + b.x1) || i - j : a.y0 + a.y1 - (b.y0 + b.y1) || i - j;
    });
    const mid = ids.length >>> 1;
    return { box, left: this.build(ids.slice(0, mid)), right: this.build(ids.slice(mid)) };
  }
  candidates(box) {
    const out = [], stack = this.root ? [this.root] : [];
    while (stack.length) {
      this.budget.tick();
      const n = stack.pop();
      if (!intersects(box, n.box)) continue;
      if (n.ids) {
        for (const i of n.ids) {
          this.budget.tick();
          if (intersects(box, this.modules[i].box)) out.push(i);
        }
      } else stack.push(n.left, n.right);
    }
    return out;
  }
  remember(memo, key, value) {
    if (memo.size < 4096) memo.set(key, value);
    this.budget.counters.maxRoutingMemoEntries = Math.max(this.budget.counters.maxRoutingMemoEntries ?? 0, memo.size);
  }
  baseLegal(p) {
    this.budget.tick();
    const key = pointKey(p);
    const cached = this.legalMemo.get(key);
    if (cached !== undefined) {
      this.budget.count('routeBaseLegalHits');
      return cached;
    }
    let legal = this.indexes[0].inside(p) && !this.indexes[0].outerBoundary(p);
    if (legal)
      for (let i = 1; i < this.indexes.length; i++) {
        this.budget.tick();
        if (this.indexes[i].inside(p) || this.indexes[i].outerBoundary(p)) {
          legal = false;
          break;
        }
      }
    this.remember(this.legalMemo, key, legal);
    return legal;
  }
  blockers(a, b) {
    this.budget.tick();
    const memo = b ? this.segmentModules : this.pointModules, key = pointKey(a) + (b ? '>' + pointKey(b) : '');
    const cached = memo.get(key);
    if (cached) {
      this.budget.count('routeBlockerHits');
      return cached;
    }
    const box = b ? { x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), y0: Math.min(a.y, b.y), y1: Math.max(a.y, b.y) } : { x0: a.x, x1: a.x, y0: a.y, y1: a.y };
    const out = [];
    for (const i of this.candidates(box)) {
      const ring = this.modules[i].ring;
      this.budget.tick(ring.length);
      if (b ? ring.some((p, j) => segmentsCross(a, b, p, ring[(j + 1) % ring.length])) : inside(a, ring) || onBoundary(a, ring, 1e-8)) out.push(i);
    }
    if (this.blockerRecords + out.length <= 32768 && memo.size < 4096) {
      this.blockerRecords += out.length;
      this.remember(memo, key, out);
      this.budget.counters.maxRoutingBlockerRecords = Math.max(this.budget.counters.maxRoutingBlockerRecords ?? 0, this.blockerRecords);
    }
    return out;
  }
  allowed(ids, excluded) {
    for (const id of ids) {
      this.budget.tick();
      if (!excluded.includes(this.modules[id].key)) return false;
    }
    return true;
  }
  legal(p, excluded) {
    this.budget.tick();
    return this.baseLegal(p) && this.allowed(this.blockers(p), excluded);
  }
  clear(a, b, excluded) {
    this.budget.tick();
    if (!this.legal(a, excluded) || !this.legal(b, excluded)) return false;
    if (a.x === b.x && a.y === b.y) return true;
    const key = pointKey(a) + '>' + pointKey(b);
    let base = this.segmentMemo.get(key);
    if (base === undefined) {
      base = !this.indexes.some(i => {
        this.budget.tick();
        return i.outerCrosses(a, b);
      });
      this.remember(this.segmentMemo, key, base);
    } else this.budget.count('routeDirectedVisibilityHits');
    return base && this.allowed(this.blockers(a, b), excluded) && this.legal({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, excluded);
  }
  *corners(excluded, sourceOnly = false) {
    const rings = [
      this.domain.outer,
      ...this.domain.holes,
      ...(sourceOnly
        ? []
        : this.modules
            .filter(m => {
              this.budget.tick();
              return !excluded.includes(m.key);
            })
            .map(m => m.ring)),
      ...(this.domain.obstacles ?? []),
    ];
    for (const ring of rings)
      for (const p of ring)
        for (const dx of [-0.02, 0.02])
          for (const dy of [-0.02, 0.02]) {
            this.budget.tick();
            const q = { x: p.x + dx, y: p.y + dy };
            if (this.legal(q, excluded)) yield q;
          }
  }
  oversizedWitness() {
    this.budget.tick();
    if (this.oversized !== undefined) return this.oversized;
    let count = 0;
    for (const _ of this.corners([], true))
      if (++count > 998) {
        this.oversized = true;
        this.budget.count('routeOversizedWitnesses');
        return true;
      }
    this.oversized = false;
    return false;
  }
}

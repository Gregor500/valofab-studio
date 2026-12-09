// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
import { DomainIndex } from '../spatialIndex.js';
const compare = (a, b) => a.x - b.x || a.y - b.y;
export function canonicalRing(r) {
  let start = 0;
  for (let i = 1; i < r.length; i++) if (compare(r[i], r[start]) < 0) start = i;
  const forward = r.map((_, i) => r[(start + i) % r.length]), reverse = r.map((_, i) => r[(start - i + r.length) % r.length]);
  for (let i = 1; i < r.length; i++) {
    const c = compare(forward[i], reverse[i]);
    if (c) return c < 0 ? forward : reverse;
  }
  return forward;
}
export class AdaptiveIndex {
  constructor(original, budget, cacheEnabled = true) {
    this.budget = budget;
    this.origin = { x: Math.min(...original.outer.map(p => p.x)), y: Math.min(...original.outer.map(p => p.y)) };
    const local = r => canonicalRing(r.map(p => ({ x: p.x - this.origin.x, y: p.y - this.origin.y })));
    const holes = [...original.holes, ...(original.obstacles ?? [])].map(local).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
    this.domain = { id: original.id, outer: local(original.outer), holes };
    this.materialOrientations = Object.freeze(
      [this.domain.outer, ...this.domain.holes].map((ring, i) => {
        let a = 0;
        for (let j = 0; j < ring.length; j++) {
          budget.tick();
          a += ring[j].x * ring[(j + 1) % ring.length].y - ring[(j + 1) % ring.length].x * ring[j].y;
        }
        return Math.sign(a) === (i === 0 ? 1 : -1) ? 1 : -1;
      }),
    );
    this.index = new DomainIndex(this.domain, budget, true, false, cacheEnabled);
  }
  inside(p) {
    return this.index.inside(p);
  }
  world(p) {
    return { x: p.x + this.origin.x, y: p.y + this.origin.y };
  }
  nearest(p, mustExceed) {
    let best = Infinity, point = { x: 0, y: 0 }, angle = 0, key = '';
    const lower = n => Math.hypot(Math.max(0, n.x0 - p.x, p.x - n.x1), Math.max(0, n.y0 - p.y, p.y - n.y1));
    const stack = [...this.index.roots];
    while (stack.length) {
      this.budget.tick();
      const n = stack.pop();
      if (lower(n) > best + 1e-9) continue;
      if (n.edges) {
        for (const e of n.edges) {
          this.budget.tick(8);
          const dx = e.b.x - e.a.x, dy = e.b.y - e.a.y, t = Math.max(0, Math.min(1, ((p.x - e.a.x) * dx + (p.y - e.a.y) * dy) / (dx * dx + dy * dy || 1))), q = { x: e.a.x + t * dx, y: e.a.y + t * dy }, d = Math.hypot(q.x - p.x, q.y - p.y), k = [e.a.x, e.a.y, e.b.x, e.b.y].join(':');
          if (mustExceed !== undefined && d + 1e-8 < mustExceed) return { distance: -Infinity, point: p, angle: 0 };
          if (d < best - 1e-9 || (Math.abs(d - best) <= 1e-9 && k < key)) {
            best = d;
            point = q;
            angle = ((Math.atan2(dy, dx) * 180) / Math.PI + 180) % 180;
            key = k;
          }
        }
      } else {
        const a = n.left, b = n.right;
        if (lower(a) < lower(b)) stack.push(b, a);
        else stack.push(a, b);
      }
    }
    return { distance: best, point, angle };
  }
}

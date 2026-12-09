// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
import ClipperLib from 'clipper-lib';
import { rectangle } from './geometry.js';
import { coverageGain } from './certify.js';
const U = 2 ** -53, SCALE2 = 1e10;
const up = n => n + Math.abs(n) * 8 * U + Number.MIN_VALUE;
const gamma = k => {
  const ku = k * U;
  return ku < 0.5 ? up(ku / (1 - ku)) : Infinity;
};
const overlap = (a, b) => a.x0 <= b.x1 && b.x0 <= a.x1 && a.y0 <= b.y1 && b.y0 <= a.y1;
const empty = () => ({ x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity });
const extend = (a, b) => {
  a.x0 = Math.min(a.x0, b.x0);
  a.x1 = Math.max(a.x1, b.x1);
  a.y0 = Math.min(a.y0, b.y0);
  a.y1 = Math.max(a.y1, b.y1);
};
function info(path, budget) {
  let twice = 0n, absolute = 0n;
  const bounds = empty();
  for (let i = 0, j = path.length - 1; i < path.length; j = i++) {
    budget.tick();
    const a = path[j], b = path[i], term = (BigInt(a.X) + BigInt(b.X)) * (BigInt(a.Y) - BigInt(b.Y));
    twice -= term;
    absolute += term < 0n ? -term : term;
    extend(bounds, { x0: b.X, x1: b.X, y0: b.Y, y1: b.Y });
  }
  return { path, twice, absoluteTerms: up(Number(absolute)), vertices: path.length, bounds };
}
export class CoverageQuery {
  cache = new Map();
  constructor(report, along, cross, budget) {
    this.along = along;
    this.cross = cross;
    this.budget = budget;
    const rings = report.uncoveredRings.map(r => {
      const p = r.map(v => {
        budget.tick();
        return { X: Math.round(v.x * 100000), Y: Math.round(v.y * 100000) };
      });
      return info(p, budget);
    });
    this.all = rings;
    this.snapshot = {
      uncoveredAreaMm2: report.uncoveredAreaMm2,
      uncoveredRings: report.uncoveredRings.map(r =>
        r.map(p => {
          budget.tick();
          return { ...p };
        }),
      ),
    };
    const parents = rings.map((_, i) => i),
      root = i => {
        while (parents[i] !== i) {
          budget.tick();
          i = parents[i];
        }
        return i;
      };
    const order = rings
      .map((r, i) => ({ r, i }))
      .sort((a, b) => {
        budget.tick();
        return a.r.bounds.x0 - b.r.bounds.x0 || a.i - b.i;
      });
    for (let i = 0; i < order.length; i++)
      for (let j = i + 1; j < order.length && order[j].r.bounds.x0 <= order[i].r.bounds.x1; j++) {
        budget.tick();
        if (overlap(order[i].r.bounds, order[j].r.bounds)) {
          const a = root(order[i].i), b = root(order[j].i);
          if (a !== b) parents[b] = a;
        }
      }
    const groups = new Map();
    for (let i = 0; i < rings.length; i++) {
      budget.tick();
      const key = root(i);
      let g = groups.get(key);
      if (!g) {
        g = { rings: [], bounds: empty(), twice: 0n };
        groups.set(key, g);
      }
      g.rings.push(rings[i]);
      g.twice += rings[i].twice;
      extend(g.bounds, rings[i].bounds);
    }
    this.groups = [...groups.values()];
    const normalize = new ClipperLib.Clipper();
    for (const ring of rings) {
      budget.tick(ring.vertices);
      normalize.AddPath(ring.path, ClipperLib.PolyType.ptSubject, true);
    }
    const normal = new ClipperLib.Paths();
    budget.tick(0);
    normalize.Execute(ClipperLib.ClipType.ctUnion, normal, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero);
    budget.tick(0);
    const canonical = path => {
      let first = 0;
      for (let i = 0; i < path.length; i++) {
        budget.tick();
        if (path[i].X < path[first].X || (path[i].X === path[first].X && path[i].Y < path[first].Y)) first = i;
      }
      return path
        .map((_, i) => {
          budget.tick();
          const p = path[(i + first) % path.length];
          return p.X + ':' + p.Y;
        })
        .join('|');
    };
    const originals = new Map();
    for (const ring of rings) {
      const key = canonical(ring.path);
      originals.set(key, (originals.get(key) ?? 0) + 1);
    }
    let qualified = normal.length === rings.length;
    for (const path of normal) {
      const key = canonical(path), n = originals.get(key) ?? 0;
      if (!n) qualified = false;
      else originals.set(key, n - 1);
    }
    this.qualified = qualified && rings.every(r => Math.abs(Number(r.twice)) / 2 > (gamma(8 * r.vertices + 16) * r.absoluteTerms) / 2);
    let stable = true;
    for (const ring of rings)
      for (let i = 0; i < ring.path.length; i++) {
        budget.tick();
        const a = ring.path[i], b = ring.path[(i + 1) % ring.path.length], dx = b.X - a.X, dy = b.Y - a.Y, mx = Math.max(Math.abs(a.X), Math.abs(b.X)), my = Math.max(Math.abs(a.Y), Math.abs(b.Y));
        if (dx && dy) {
          const xError = gamma(128) * (Math.abs(dx / dy) * my + mx + 1), yError = gamma(128) * (Math.abs(dy / dx) * mx + my + 1);
          if (xError >= 0.25 || yError >= 0.25) stable = false;
        }
      }
    this.axisIntersectionsStable = stable;
    budget.count(
      'coveragePreparedVertices',
      rings.reduce((n, r) => n + r.vertices, 0),
    );
    budget.count('coverageGroups', this.groups.length);
    budget.count('coverageQualified', this.qualified ? 1 : 0);
  }
  potentialUpper(_seat) {
    this.budget.tick();
    return this.snapshot.uncoveredAreaMm2;
  }
  memoScore(seat, key, lo = -Infinity, hi = Infinity, estimate = 0) {
    const frozenSeat = { ...seat };
    this.budget.tick(6);
    const fallback = {
      lo,
      hi,
      estimate,
      legacy: () => {
        if (fallback.exact === undefined) {
          this.budget.count('gainLegacyFallbacks');
          fallback.exact = this.budget.measure('gain-legacy', () => coverageGain(this.snapshot, frozenSeat, this.along, this.cross, this.budget));
          fallback.lo = fallback.hi = fallback.estimate = fallback.exact;
        }
        return fallback.exact;
      },
    };
    if (this.cache.size < 20000) {
      this.cache.set(key, fallback);
      this.budget.counters.maxGainCacheRecords = Math.max(this.budget.counters.maxGainCacheRecords ?? 0, this.cache.size);
    }
    return fallback;
  }
  score(seat) {
    this.budget.tick(8);
    const footprint = rectangle({ ...seat, body: undefined, angle: seat.rowAngle ?? seat.angle }, { length: this.along, width: this.cross }).map(p => ({ X: Math.round(p.x * 100000), Y: Math.round(p.y * 100000) }));
    if (!ClipperLib.Clipper.Orientation(footprint)) footprint.reverse();
    const key = footprint.map(p => p.X + ':' + p.Y).join('|');
    this.budget.tick(4);
    const cached = this.cache.get(key);
    if (cached) {
      this.budget.count('gainMemoHits');
      return cached;
    }
    this.budget.count('gainQueries');
    const box = empty();
    for (const p of footprint) extend(box, { x0: p.X, x1: p.X, y0: p.Y, y1: p.Y });
    if (!this.qualified) return this.memoScore(seat, key);
    const high = b => Math.max(Math.abs(b.x0), Math.abs(b.x1), Math.abs(b.y0), Math.abs(b.y1)) > ClipperLib.ClipperBase.loRange;
    const globalHigh = high(box) || this.all.some(r => high(r.bounds));
    const affected = this.groups.filter(g => {
      this.budget.tick();
      return overlap(g.bounds, box);
    });
    const axisAligned = footprint.every((p, i) => {
      this.budget.tick();
      const q = footprint[(i + 1) % footprint.length];
      return p.X === q.X || p.Y === q.Y;
    });
    const full = affected.length === this.groups.length;
    if (!full && (!axisAligned || !this.axisIntersectionsStable)) {
      this.budget.count('gainTopologyFallbacks');
      return this.memoScore(seat, key);
    }
    const queries = full ? [{ rings: this.all, bounds: box, twice: 0n }] : this.groups;
    const output = [];
    for (const group of queries) {
      this.budget.tick();
      if (!overlap(group.bounds, box)) {
        output.push(...group.rings);
        continue;
      }
      if ((high(box) || group.rings.some(r => high(r.bounds))) !== globalHigh) {
        this.budget.count('gainRangeFallbacks');
        return this.memoScore(seat, key);
      }
      const clip = new ClipperLib.Clipper();
      for (const ring of group.rings) {
        this.budget.tick(ring.vertices);
        clip.AddPath(ring.path, ClipperLib.PolyType.ptSubject, true);
      }
      this.budget.tick(4);
      clip.AddPath(footprint, ClipperLib.PolyType.ptClip, true);
      const out = new ClipperLib.Paths();
      this.budget.tick(0);
      clip.Execute(ClipperLib.ClipType.ctDifference, out, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero);
      this.budget.tick(0);
      for (const path of out) {
        const ring = info(path, this.budget);
        if (Math.abs(Number(ring.twice)) / 2 <= (gamma(8 * ring.vertices + 16) * ring.absoluteTerms) / 2) {
          this.budget.count('gainOrientationFallbacks');
          return this.memoScore(seat, key);
        }
        output.push(ring);
      }
    }
    let twice = 0n, ringErrors = 0, absoluteAreas = 0;
    for (const ring of output) {
      this.budget.tick();
      twice += ring.twice;
      ringErrors = up(ringErrors + (gamma(4 * ring.vertices + 4) * ring.absoluteTerms) / 2);
      absoluteAreas = up(absoluteAreas + Math.abs(Number(ring.twice)) / 2);
    }
    const exactArea = Math.abs(Number(twice) / 2), sumError = up(ringErrors + gamma(output.length + 2) * (absoluteAreas + ringErrors) + up(exactArea * U));
    const area = exactArea / SCALE2, areaError = up(sumError / SCALE2 + gamma(2) * area), estimate = this.snapshot.uncoveredAreaMm2 - area, error = up(areaError + gamma(2) * (Math.abs(this.snapshot.uncoveredAreaMm2) + area + areaError));
    return this.memoScore(seat, key, -up(-(estimate - error)), up(estimate + error), estimate);
  }
}
export function gainBeats(candidate, incumbent) {
  if (!incumbent) {
    if (candidate.hi <= 0) return false;
    if (candidate.lo > 0) return true;
    return candidate.legacy() > 0;
  }
  if (candidate.hi < incumbent.lo) return false;
  if (candidate.lo > incumbent.hi) return true;
  return candidate.legacy() > incumbent.legacy();
}

// Shared Valofab path extraction. Classic and soft-pitch variants retain their own
// thinning rules, original-material connector repair, and exact work charges.
import { clearSegment } from '../geometry.js';
function extractAdaptivePaths(index, width, target, budget, maxCells, rasterPitch, soft = false) {
  const h = rasterPitch ?? Math.max(1, Math.min(5, width / 4)), x1 = Math.max(...index.domain.outer.map(p => p.x)), y1 = Math.max(...index.domain.outer.map(p => p.y)), nx = Math.ceil(x1 / h) + 3, ny = Math.ceil(y1 / h) + 3, cells = nx * ny;
  if (cells > maxCells) throw Error('capacity-exceeded: clearance grid');
  let turn = 0, convex = true;
  const outer = index.domain.outer;
  for (let i = 0; i < outer.length; i++) {
    const a = outer[i], b = outer[(i + 1) % outer.length], c = outer[(i + 2) % outer.length], cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) > 1e-9) {
      if (turn && Math.sign(cross) !== turn) convex = false;
      turn = Math.sign(cross);
    }
  }
  const broadConvex = convex && !index.domain.holes.length && Math.min(x1, y1) >= target;
  const mask = new Uint8Array(cells), dist = new Float64Array(cells), point = id => ({ x: ((id % nx) - 1) * h, y: (Math.floor(id / nx) - 1) * h });
  for (let y = 1; y < ny - 1; y++)
    for (let x = 1; x < nx - 1; x++) {
      const id = y * nx + x, p = point(id);
      budget.tick();
      if (index.inside(p)) {
        mask[id] = 1;
      }
    }
  const material = mask.slice();
  if (broadConvex) mask.fill(0);
  const offsets = [-nx, -nx + 1, 1, nx + 1, nx, nx - 1, -1, -nx - 1];
  const dirty = [/* @__PURE__ */ new Set(), /* @__PURE__ */ new Set()];
  if (!broadConvex)
    for (let y = 1; y < ny - 1; y++)
      for (let x = 1; x < nx - 1; x++) {
        budget.tick();
        const id = y * nx + x;
        if (!mask[id]) continue;
        let boundary = false;
        for (const o of offsets) {
          budget.tick();
          if (!mask[id + o]) boundary = true;
        }
        if (boundary) {
          dirty[0].add(id);
          dirty[1].add(id);
        }
      }
  let changed = true, round = 0;
  for (; changed && round < 256; round++) {
    changed = false;
    for (let pass = 0; pass < 2; pass++) {
      const remove = [], active = soft ? Array.from({ length: cells }, (_, id) => id).filter(id => mask[id]) : [...dirty[pass]];
      budget.tick(active.length);
      dirty[pass].clear();
      for (const id of active) {
        budget.tick();
        if (!mask[id]) continue;
        budget.tick(10);
        if (soft) {
          const n = offsets.map(o => mask[id + o] ?? 0);
          const C = Number(!n[0] && (n[1] || n[2])) + Number(!n[2] && (n[3] || n[4])) + Number(!n[4] && (n[5] || n[6])) + Number(!n[6] && (n[7] || n[0]));
          const N1 = Number(n[7] || n[0]) + Number(n[1] || n[2]) + Number(n[3] || n[4]) + Number(n[5] || n[6]), N2 = Number(n[0] || n[1]) + Number(n[2] || n[3]) + Number(n[4] || n[5]) + Number(n[6] || n[7]), N = Math.min(N1, N2);
          const m = pass === 0 ? (n[4] || n[5] || !n[7]) && n[6] : (n[0] || n[1] || !n[3]) && n[2];
          if (C !== 1 || N < 2 || N > 3 || m) continue;
        } else {
          const n = offsets.map(o => mask[id + o]), count = n.reduce((a, b) => a + b, 0);
          if (count < 2 || count > 6) continue;
          let transitions = 0;
          for (let k = 0; k < 8; k++) if (!n[k] && n[(k + 1) % 8]) transitions++;
          if (transitions !== 1) continue;
          if (pass === 0 ? n[0] * n[2] * n[4] || n[2] * n[4] * n[6] : n[0] * n[2] * n[6] || n[0] * n[4] * n[6]) continue;
        }
        remove.push(id);
      }
      for (const id of remove) {
        budget.tick();
        mask[id] = 0;
      }
      for (const id of remove)
        for (const o of offsets) {
          budget.tick();
          const q = id + o;
          if (mask[q]) {
            dirty[0].add(q);
            dirty[1].add(q);
          }
        }
      if (remove.length) changed = true;
    }
  }
  const ids = [];
  for (let id = 0; id < cells; id++)
    if (mask[id]) {
      ids.push(id);
      dist[id] = index.nearest(point(id)).distance;
    }
  const neighbours = id =>
    offsets
      .filter((o, k) => {
        if (!mask[id + o]) return false;
        if (k % 2 === 1 && (mask[id + offsets[(k + 7) % 8]] || mask[id + offsets[(k + 1) % 8]])) return false;
        return true;
      })
      .map(o => id + o)
      .sort((a, b) => a - b);
  const used = /* @__PURE__ */ new Set(), paths = [], edge = (a, b) => Math.min(a, b) + ':' + Math.max(a, b);
  const add = (run, closed) => {
    const originalPoints = run.map(id => index.world(point(id)));
    let points = originalPoints;
    if (soft) {
      const repaired = [run[0]];
      for (let i = 1; i < run.length; i++) {
        const a = run[i - 1], z = run[i];
        if (clearSegment(point(a), point(z), index.domain, budget)) {
          repaired.push(z);
          continue;
        }
        const parents = new Int32Array(cells);
        parents.fill(-1);
        parents[a] = a;
        const queue = [a];
        for (let head = 0; head < queue.length && parents[z] < 0; head++) {
          const q = queue[head];
          for (const o of offsets) {
            budget.tick();
            const n = q + o;
            if (n < 0 || n >= cells || !material[n] || parents[n] >= 0) continue;
            if (!clearSegment(point(q), point(n), index.domain, budget)) continue;
            parents[n] = q;
            queue.push(n);
          }
        }
        if (parents[z] < 0) {
          throw Error('unresolved original-material coarse connector');
        }
        const route = [z];
        while (route.at(-1) !== a) route.push(parents[route.at(-1)]);
        route.reverse();
        repaired.push(...route.slice(1));
      }
      points = repaired.map(id => index.world(point(id)));
    }
    let length = 0;
    for (let i = 1; i < points.length; i++) length += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    paths.push({ key: 'ridge:' + run[0] + ':' + paths.length, points, ...(soft ? { originalPoints } : {}), length, closed, kind: 'ridge' });
  };
  const trace = (start, next) => {
    const run = [start];
    let prev = start, current = next;
    used.add(edge(prev, current));
    while (true) {
      budget.tick();
      run.push(current);
      if (current === start) {
        add(run, true);
        return;
      }
      const ns = neighbours(current);
      if (ns.length !== 2) {
        add(run, false);
        return;
      }
      const following = ns.find(n => n !== prev);
      if (used.has(edge(current, following))) {
        add(run, false);
        return;
      }
      used.add(edge(current, following));
      prev = current;
      current = following;
    }
  };
  for (const id of ids) {
    const ns = neighbours(id);
    if (!ns.length) add([id], false);
    if (ns.length !== 2) {
      for (const n of ns) if (!used.has(edge(id, n))) trace(id, n);
    }
  }
  for (const id of ids) for (const n of neighbours(id)) if (!used.has(edge(id, n))) trace(id, n);
  for (let lane = 0; Math.min(x1, y1) >= target && lane < Math.max(1, Math.ceil(y1 / target)); lane++) {
    const y = ((lane + 0.5) * y1) / Math.max(1, Math.ceil(y1 / target));
    let run = [];
    const flush = () => {
      if (run.length * h < target) {
        run = [];
        return;
      }
      if (run.length) {
        const points = run.map(p => index.world(p));
        paths.push({ key: 'broad:' + y + ':' + paths.length, points, length: Math.max(0, (run.length - 1) * h), closed: false, kind: 'broad' });
        run = [];
      }
    };
    for (let x = h / 2; x < x1; x += h) {
      budget.tick();
      const p = { x, y };
      if (index.inside(p)) {
        let up = y, down = y;
        while (up + h < y1 && material[Math.round((up + h) / h + 1) * nx + Math.round(x / h + 1)]) {
          budget.tick();
          up += h;
        }
        while (down - h > 0 && material[Math.round((down - h) / h + 1) * nx + Math.round(x / h + 1)]) {
          budget.tick();
          down -= h;
        }
        if (up - down + h >= target) run.push(p);
        else flush();
      } else flush();
    }
    flush();
  }
  const fallback = ids
    .map(id => ({ id, d: dist[id] }))
    .sort((a, b) => b.d - a.d || a.id - b.id)
    .slice(0, 512)
    .map(({ id }) => {
      const p = point(id);
      return { point: index.world(p), angle: index.nearest(p).angle };
    });
  paths.sort((a, b) => b.length - a.length || a.points[0].x - b.points[0].x || a.points[0].y - b.points[0].y);
  return { paths, cells, topologyUnresolved: changed, fallback, raster: { h, nx, ny, material, ridge: mask } };
}
function pathStation(path, distance) {
  let remaining = path.closed && path.length > 0 ? ((distance % path.length) + path.length) % path.length : Math.max(0, Math.min(path.length, distance));
  for (let i = 1; i < path.points.length; i++) {
    const a = path.points[i - 1], b = path.points[i], l = Math.hypot(b.x - a.x, b.y - a.y);
    if (remaining <= l || i === path.points.length - 1) {
      const t = l ? Math.min(1, remaining / l) : 0;
      return { point: { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) }, angle: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI };
    }
    remaining -= l;
  }
  return { point: path.points[0], angle: 0 };
}
const extractSoftPitchPaths = (index, width, target, budget, maxCells, rasterPitch) => extractAdaptivePaths(index, width, target, budget, maxCells, rasterPitch, true);
export { extractAdaptivePaths, extractSoftPitchPaths, pathStation };

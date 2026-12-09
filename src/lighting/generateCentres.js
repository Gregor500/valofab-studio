// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
import { createUUID } from './uuid.js';
import { clearChord } from './pointGuide.js';
import { WorkBudget } from './budget.js';
import { AdaptiveIndex } from './metric/adaptiveIndex.js';
import { extractAdaptivePaths, pathStation } from './metric/adaptivePaths.js';
import { bounds, contains, LIMIT } from './pointLayout.js';
export function generateCentres(parts, pitch) {
  if (!Number.isFinite(pitch) || pitch <= 0 || pitch > 1e6) throw Error('Enter a positive spacing in mm (up to 1000000).');
  const end = Date.now() + 6500;
  const budget = new WorkBudget({ maxOperations: 40e6, deadlineMs: end, constructionDeadlineMs: end });
  const result = [];
  for (const part of parts) {
    const [outer, ...holes] = part.rings, vertexCount = part.rings.reduce((n, r) => n + r.length, 0), { w, h } = bounds([outer]);
    const step = Math.min(pitch / 12, Math.min(w, h) / 6, Math.max(w, h) / 80);
    if (!(step > 0) || vertexCount > 24000 || (w / step + 3) * (h / step + 3) > 120000) throw Error('Shape or spacing exceeds the reference layout limit. Increase spacing or place centres by hand.');
    const index = new AdaptiveIndex({ id: part.id, outer, holes }, budget, false);
    const ex = extractAdaptivePaths(index, 4 * step, pitch, budget, 120000, step);
    if (ex.topologyUnresolved) throw Error('Centre paths unresolved. Place centres by hand.');
    const local = [];
    const covered = (p, spacing) => {
      budget.tick(local.length);
      return local.some(q => Math.abs(q.x - p.x) < spacing && Math.abs(q.y - p.y) < spacing && Math.hypot(q.x - p.x, q.y - p.y) < spacing && clearChord(part, p, q));
    };
    const inset = seed => {
      const target = pitch / 2;
      const depth = p => {
        budget.tick(part.bores?.length ?? 0);
        let d = index.nearest({ x: p.x - index.origin.x, y: p.y - index.origin.y }).distance;
        for (const b of part.bores ?? []) d = Math.min(d, Math.hypot(b.x - p.x, b.y - p.y) - b.r);
        return d;
      };
      let p = seed, d = depth(p), stride = Math.min(target / 2, target - d);
      for (let iteration = 0; iteration < 18 && stride > target / 100 && d < target * 0.995; iteration++) {
        let best = p, bestDepth = d;
        for (let k = 0; k < 8; k++) {
          const a = (k * Math.PI) / 4, q = { x: p.x + stride * Math.cos(a), y: p.y + stride * Math.sin(a) };
          if (Math.hypot(q.x - seed.x, q.y - seed.y) > target + 1e-8) continue;
          const score = Math.min(target, depth(q));
          if (score > bestDepth + target * 0.0001 && clearChord(part, p, q)) {
            best = q;
            bestDepth = score;
          }
        }
        if (best === p) stride /= 2;
        else {
          p = best;
          d = bestDepth;
          stride = Math.min(stride, target - d);
        }
      }
      return p;
    };
    const offer = (seed, spacing = pitch * 0.68) => {
      budget.tick(vertexCount + (part.bores?.length ?? 0));
      if (covered(seed, spacing) || !contains(part, seed)) return;
      const p = inset(seed);
      if (covered(p, pitch * 0.7)) return;
      if (result.length + local.length >= LIMIT) throw Error('Too many centres. Increase spacing.');
      local.push(p);
    };
    for (const kind of ['ridge', 'broad'])
      for (const path of ex.paths) {
        if (path.kind !== kind) continue;
        const n = Math.max(1, Math.round(path.length / pitch));
        for (let j = 0; j < n; j++) {
          budget.tick(path.points.length);
          const { point } = pathStation(path, ((j + 0.5) * path.length) / n);
          if (kind === 'broad' && index.nearest({ x: point.x - index.origin.x, y: point.y - index.origin.y }).distance < pitch * 0.3) continue;
          offer(point);
        }
      }
    const candidates = [];
    const { raster } = ex, stride = Math.max(1, Math.floor(pitch / (9 * step)));
    for (let row = 1; row < raster.ny - 1; row += stride)
      for (let col = 1; col < raster.nx - 1; col += stride) {
        const id = row * raster.nx + col;
        if (!raster.material[id]) continue;
        const sample = { x: (col - 1) * step, y: (row - 1) * step };
        const p = index.world(sample);
        if (covered(p, pitch * 0.8)) continue;
        const clearance = index.nearest(sample).distance;
        if (clearance >= pitch * 0.16 || raster.ridge[id]) candidates.push({ p, clearance });
      }
    candidates.sort((a, b) => b.clearance - a.clearance);
    for (const { p } of candidates) offer(p, pitch * 0.8);
    if (!local.length) {
      for (const { point } of ex.fallback) {
        offer(point);
        if (local.length) break;
      }
      if (!local.length) offer({ x: index.origin.x + w / 2, y: index.origin.y + h / 2 });
      if (!local.length) throw Error('A part has no resolved centre. Add centres by hand.');
    }
    const samples = [];
    const allowed = [...local];
    const required = pitch * 0.52;
    const margin = 2 * vertexCount * 1e-9 + 64 * Number.EPSILON * Math.max(1, w, h);
    for (let row = 1; row < raster.ny - 1; row += stride) {
      let untilX = -Infinity;
      let wallClear = false;
      for (let col = 1; col < raster.nx - 1; col += stride) {
        if (!raster.material[row * raster.nx + col]) continue;
        const p = index.world({ x: (col - 1) * step, y: (row - 1) * step });
        budget.tick(1 + (part.bores?.length ?? 0));
        let bore = Infinity;
        for (const b of part.bores ?? []) bore = Math.min(bore, Math.hypot(b.x - p.x, b.y - p.y) - b.r);
        if (bore <= 0) continue;
        samples.push(p);
        const x = p.x - index.origin.x;
        if (bore >= required && x >= untilX) {
          const d = index.nearest({ x, y: p.y - index.origin.y }).distance;
          wallClear = d >= required;
          untilX = x + Math.abs(d - required) - margin;
        }
        if (bore >= required && wallClear) allowed.push(p);
        else if (raster.ridge[row * raster.nx + col]) allowed.push(inset(p));
      }
    }
    for (let pass = 0; pass < 8; pass++) {
      const sums = local.map(() => ({ x: 0, y: 0, n: 0 }));
      for (const p of samples) {
        let best = -1, d = Infinity;
        for (let j = 0; j < local.length; j++) {
          const q = local[j], ds = (q.x - p.x) ** 2 + (q.y - p.y) ** 2;
          if (ds < d) {
            d = ds;
            best = j;
          }
        }
        if (best < 0) continue;
        sums[best].x += p.x;
        sums[best].y += p.y;
        sums[best].n++;
      }
      budget.tick((samples.length + allowed.length) * local.length);
      for (let j = 0; j < local.length; j++) {
        const old = local[j], s = sums[j];
        if (!s.n) continue;
        const cx = s.x / s.n, cy = s.y / s.n;
        const others = local.filter((q, i) => i !== j && Math.hypot(old.x - q.x, old.y - q.y) < pitch * 1.7);
        const energy = p => {
          let e = (p.x - cx) ** 2 + (p.y - cy) ** 2;
          for (const q of others) {
            const d = Math.hypot(q.x - p.x, q.y - p.y);
            e += 8 * Math.max(0, pitch - d) ** 2;
          }
          return e;
        };
        let best = old, cost = energy(old);
        for (const p of allowed) {
          if (Math.abs(p.x - old.x) > pitch * 0.45 || Math.abs(p.y - old.y) > pitch * 0.45) continue;
          const e = energy(p);
          if (e < cost && contains(part, p) && clearChord(part, old, p)) {
            best = p;
            cost = e;
          }
        }
        local[j] = best;
      }
    }
    for (const p of local) result.push({ ...p, partId: part.id, id: createUUID() });
  }
  return result;
}

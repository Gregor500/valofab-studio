// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
import { distanceSegment, segmentsCross } from './geometry.js';
import { bounds, contains } from './pointLayout.js';
export function clearChord(part, a, b) {
  const eps = 1e-7, x = Math.min(a.x, b.x) - eps, X = Math.max(a.x, b.x) + eps, y = Math.min(a.y, b.y) - eps, Y = Math.max(a.y, b.y) + eps;
  return (
    !part.bores?.some(q => distanceSegment(q, a, b) <= q.r + eps) &&
    part.rings.every(r =>
      r.every((c, i) => {
        const d = r[(i + 1) % r.length];
        return Math.max(c.x, d.x) < x || Math.min(c.x, d.x) > X || Math.max(c.y, d.y) < y || Math.min(c.y, d.y) > Y || !segmentsCross(a, b, c, d);
      }),
    )
  );
}
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export function pointGuide(parts, marks) {
  const guide = { runs: [], breaks: 0 };
  let work = 0;
  for (const part of parts) {
    const ps = marks.filter(p => p.partId === part.id && contains(part, p));
    if (ps.length < 2) continue;
    const cost = part.rings.reduce((n, r) => n + r.length, part.bores?.length ?? 0);
    const cache = new Map();
    const visible = (i, j) => {
      const k = Math.min(i, j) * ps.length + Math.max(i, j);
      let v = cache.get(k);
      if (v === undefined) {
        work += cost + ps.length;
        v = work < 12e6 && distance(ps[i], ps[j]) > 1e-7 && clearChord(part, ps[i], ps[j]) && !ps.some((p, l) => l !== i && l !== j && distanceSegment(p, ps[i], ps[j]) < 1e-6);
        cache.set(k, v);
      }
      return v;
    };
    const remaining = new Set(ps.map((_, i) => i));
    const previous = [];
    const safe = (a, b, path, skip) => {
      for (const run of [...previous, path])
        for (let k = 1; k < run.length; k++) {
          if (run === path && k === skip) continue;
          const c = run[k - 1], d = run[k];
          if (a === c || a === d || b === c || b === d) {
            const common = a === c || a === d ? a : b, other = common === a ? b : a, last = common === c ? d : c;
            if (distanceSegment(other, common, last) < 1e-7 || distanceSegment(last, common, other) < 1e-7) return false;
          } else if (segmentsCross(a, b, c, d)) return false;
        }
      return true;
    };
    while (remaining.size && work < 12e6) {
      const ids = [...remaining];
      let best = [], length = Infinity;
      for (let t = 0; t < Math.min(12, ids.length) && work < 12e6; t++) {
        const start = ids[Math.floor((t * ids.length) / Math.min(12, ids.length))];
        const order = [start], unused = new Set(ids);
        unused.delete(start);
        let total = 0;
        while (unused.size && work < 12e6) {
          const path = order.map(i => ps[i]);
          let chosen = -1, pos = -1, delta = Infinity;
          for (const i of unused) {
            for (let k = order.length; k >= 0; k--) {
              work++;
              const l = order[k - 1], r = order[k];
              const d = (l === undefined ? 0 : distance(ps[l], ps[i])) + (r === undefined ? 0 : distance(ps[r], ps[i])) - (l === undefined || r === undefined ? 0 : distance(ps[l], ps[r]));
              if (d >= delta || (l !== undefined && (!visible(l, i) || !safe(ps[l], ps[i], path, k))) || (r !== undefined && (!visible(i, r) || !safe(ps[i], ps[r], path, k)))) continue;
              chosen = i;
              pos = k;
              delta = d;
            }
          }
          if (chosen < 0) break;
          order.splice(pos, 0, chosen);
          unused.delete(chosen);
          total += delta;
        }
        if (order.length > best.length || (order.length === best.length && total < length)) {
          best = order;
          length = total;
        }
      }
      for (const i of best) remaining.delete(i);
      previous.push(best.map(i => ps[i]));
    }
    for (const i of remaining) previous.push([ps[i]]);
    if (previous.length > 1 && work < 12e6) {
      const b = bounds([part.rings[0]]), bends = [];
      for (let i = 0; i < 16; i++)
        for (let j = 0; j < 16; j++) {
          const p = { x: b.x + ((i + 0.5) * b.w) / 16, y: b.y + ((j + 0.5) * b.h) / 16 };
          if (contains(part, p)) bends.push(p);
        }
      while (previous.length > 1 && work < 12e6) {
        let best, len = Infinity;
        for (let i = 0; i < previous.length && work < 12e6; i++)
          for (let j = i + 1; j < previous.length && work < 12e6; j++)
            for (const a of [false, true])
              for (const b of [false, true]) {
                const x = previous[i][a ? 0 : previous[i].length - 1], y = previous[j][b ? previous[j].length - 1 : 0];
                for (const p of bends) {
                  if (++work >= 12e6) break;
                  const d = distance(x, p) + distance(p, y);
                  if (d >= len || (work += cost) > 12e6) continue;
                  if (clearChord(part, x, p) && clearChord(part, p, y) && safe(x, p, [], -1) && safe(p, y, [], -1) && !ps.some(q => q !== x && q !== y && (distanceSegment(q, x, p) < 1e-6 || distanceSegment(q, p, y) < 1e-6)) && distanceSegment(x, p, y) > 1e-6 && distanceSegment(y, p, x) > 1e-6) {
                    best = { i, j, a, b, p };
                    len = d;
                  }
                }
              }
        if (!best) break;
        const { i, j, a, b, p } = best, left = previous[i], right = previous[j];
        if (a) left.reverse();
        if (b) right.reverse();
        left.push(p, ...right);
        previous.splice(j, 1);
      }
    }
    guide.breaks += previous.length - 1;
    for (const run of previous) if (run.length > 1) guide.runs.push({ partId: part.id, points: run });
  }
  return guide;
}

// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
const round = n => Math.round(n * 1e5) / 1e5;
export function framePoint(p, frame, inverse = false) {
  const a = (frame.angle * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return inverse ? { x: round(frame.origin.x + p.x * c - p.y * s), y: round(frame.origin.y + p.x * s + p.y * c) } : { x: round((p.x - frame.origin.x) * c + (p.y - frame.origin.y) * s), y: round(-(p.x - frame.origin.x) * s + (p.y - frame.origin.y) * c) };
}
export function frameDomain(d, f) {
  return { ...d, outer: d.outer.map(p => framePoint(p, f)), holes: d.holes.map(r => r.map(p => framePoint(p, f))), ...(d.obstacles ? { obstacles: d.obstacles.map(r => r.map(p => framePoint(p, f))) } : {}) };
}
export function frameSeat(s, f, inverse = false) {
  return { ...s, ...framePoint(s, f, inverse), angle: s.angle + (inverse ? f.angle : -f.angle), ...(s.rowAngle !== undefined ? { rowAngle: s.rowAngle + (inverse ? f.angle : -f.angle) } : {}) };
}
export function canonicalDomain(d) {
  const ring = input => {
    let r = [];
    for (const p of input) {
      const point = { x: round(p.x), y: round(p.y) };
      const previous = r[r.length - 1];
      if (!previous || point.x !== previous.x || point.y !== previous.y) r.push(point);
    }
    if (r.length > 1 && r[0].x === r[r.length - 1].x && r[0].y === r[r.length - 1].y) r = r.slice(0, -1);
    const area = r.reduce((n, p, i) => n + p.x * r[(i + 1) % r.length].y - r[(i + 1) % r.length].x * p.y, 0);
    if (area < 0) r.reverse();
    let first = 0;
    for (let i = 1; i < r.length; i++) if (r[i].x < r[first].x || (r[i].x === r[first].x && r[i].y < r[first].y)) first = i;
    return [...r.slice(first), ...r.slice(0, first)];
  };
  return { ...d, outer: ring(d.outer), ...(d.obstacles ? { obstacles: d.obstacles.map(ring) } : {}), holes: d.holes.map(ring).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))) };
}
function supportIndex(points, budget) {
  budget.tick(Math.ceil(points.length * Math.log2(Math.max(2, points.length))));
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const uncertain = new Set();
  const orientation = (a, b, c) => {
    const dx = b.x - a.x, dy = b.y - a.y, ex = c.x - a.x, ey = c.y - a.y, v = dx * ey - dy * ex, err = 16 * Number.EPSILON * (Math.abs(dx * ey) + Math.abs(dy * ex) + Number.EPSILON);
    return { v, ambiguous: Math.abs(v) <= err };
  };
  const half = input => {
    const out = [];
    for (const p of input) {
      budget.tick();
      while (out.length >= 2) {
        budget.tick();
        const o = orientation(out[out.length - 2], out[out.length - 1], p);
        if (o.v > 0 && !o.ambiguous) break;
        const removed = out.pop();
        if (o.ambiguous) uncertain.add(removed);
      }
      out.push(p);
    }
    return out;
  };
  const lo = half(sorted), hi = half([...sorted].reverse()), hull = [...lo.slice(0, -1), ...hi.slice(0, -1)];
  const normals = hull
    .map((p, i) => {
      const q = hull[(i + 1) % hull.length];
      return { angle: (Math.atan2(-(q.x - p.x), q.y - p.y) + 2 * Math.PI) % (2 * Math.PI), i };
    })
    .sort((a, b) => a.angle - b.angle || a.i - b.i);
  budget.tick(Math.ceil(hull.length * Math.log2(Math.max(2, hull.length))));
  return (dx, dy) => {
    const angle = (Math.atan2(dy, dx) + 2 * Math.PI) % (2 * Math.PI);
    let l = 0, r = normals.length;
    while (l < r) {
      budget.tick();
      const m = (l + r) >>> 1;
      if (normals[m].angle <= angle) l = m + 1;
      else r = m;
    }
    const edge = normals[(l + normals.length - 1) % normals.length].i;
    let best = -Infinity;
    for (const j of [edge, (edge + 1) % hull.length, (edge + 2) % hull.length]) {
      budget.tick();
      const p = hull[j];
      best = Math.max(best, p.x * dx + p.y * dy);
    }
    for (const p of uncertain) {
      budget.tick();
      best = Math.max(best, p.x * dx + p.y * dy);
    }
    return best;
  };
}
export function minimumRectangleLongAxis(d, budget) {
  const support = supportIndex(d.outer, budget), scans = new Map();
  let coordinate = 0;
  for (const p of d.outer) {
    budget.tick();
    coordinate = Math.max(coordinate, Math.abs(p.x) + Math.abs(p.y));
  }
  const widthError = 32 * Number.EPSILON * (coordinate + 1);
  const legacy = (a, c, s) => {
    const key = Object.is(a, -0) ? '-0' : String(a);
    budget.tick();
    let result = scans.get(key);
    if (!result) {
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const p of d.outer) {
        budget.tick();
        const x = p.x * c + p.y * s, y = -p.x * s + p.y * c;
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
      const w = x1 - x0, h = y1 - y0;
      result = { w, h, area: w * h };
      scans.set(key, result);
    }
    return result;
  };
  let bestArea = Infinity, bestAngle = 0;
  for (let i = 0; i < d.outer.length; i++) {
    budget.tick();
    const p = d.outer[i], q = d.outer[(i + 1) % d.outer.length], a = Math.atan2(q.y - p.y, q.x - p.x), c = Math.cos(a), s = Math.sin(a);
    let w = support(c, s) + support(-c, -s), h = support(-s, c) + support(s, -c), area = w * h;
    const areaError = widthError * (Math.abs(w) + Math.abs(h) + widthError) + 16 * Number.EPSILON * (Math.abs(area) + 1);
    if (area <= bestArea + 0.0001 + areaError || Math.abs(h - w) <= 2 * widthError) {
      ({ w, h, area } = legacy(a, c, s));
    }
    const angle = ((((a * 180) / Math.PI + (h > w ? 90 : 0)) % 180) + 180) % 180;
    if (area < bestArea - 0.0001 || (Math.abs(area - bestArea) <= 0.0001 && angle < bestAngle)) {
      bestArea = area;
      bestAngle = angle;
    }
  }
  return bestAngle;
}

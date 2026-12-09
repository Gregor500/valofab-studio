// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
import { inside } from './geometry.js';
const ringArea = r => Math.abs(r.reduce((a, p, i) => a + p.x * r[(i + 1) % r.length].y - r[(i + 1) % r.length].x * p.y, 0)) / 2;
export function faceSamples(d, resolution = 16, budget) {
  const x0 = Math.min(...d.outer.map(p => p.x)), x1 = Math.max(...d.outer.map(p => p.x)), y0 = Math.min(...d.outer.map(p => p.y)), y1 = Math.max(...d.outer.map(p => p.y));
  const dx = (x1 - x0) / resolution, dy = (y1 - y0) / resolution, points = [];
  for (let y = 0; y < resolution; y++)
    for (let x = 0; x < resolution; x++) {
      budget?.tick(1 + d.holes.length);
      const p = { x: x0 + (x + 0.5) * dx, y: y0 + (y + 0.5) * dy };
      if (inside(p, d.outer) && !d.holes.some(h => inside(p, h))) points.push({ ...p, weight: dx * dy });
    }
  for (const r of [d.outer, ...d.holes])
    for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length], n = Math.max(1, Math.ceil(Math.hypot(a.x - b.x, a.y - b.y) / Math.max(dx, dy, 1e-9)));
      for (let k = 0; k < n; k++) {
        budget?.tick();
        points.push({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n, weight: 0 });
      }
    }
  return { points, area: ringArea(d.outer) - d.holes.reduce((a, h) => a + ringArea(h), 0), errorMm: Math.hypot(dx, dy) };
}
export function quality(samples, seats, budget) {
  let radius = 0, sum = 0, weight = 0, dense = 0;
  const scale = Math.sqrt(samples.area / Math.max(1, seats.length));
  for (const p of samples.points) {
    let nearest = Infinity;
    for (const s of seats) {
      budget?.tick();
      nearest = Math.min(nearest, Math.hypot(p.x - s.x, p.y - s.y));
    }
    radius = Math.max(radius, nearest);
    if (p.weight) {
      sum += nearest * nearest * p.weight;
      weight += p.weight;
    }
  }
  for (let i = 0; i < seats.length; i++) {
    let nearest = Infinity;
    for (let j = 0; j < seats.length; j++) {
      budget?.tick();
      if (i !== j) nearest = Math.min(nearest, Math.hypot(seats[i].x - seats[j].x, seats[i].y - seats[j].y));
    }
    if (nearest < 0.6 * scale) dense++;
  }
  const rms = weight ? Math.sqrt(sum / weight) : radius;
  return { radiusMm: radius, upperMm: radius + samples.errorMm, rmsMm: rms, normalizedRadius: (radius + samples.errorMm) / scale, normalizedRms: rms / scale, denseFraction: seats.length ? dense / seats.length : 0, errorMm: samples.errorMm };
}
export function qualityBeats(a, b) {
  if (a.radiusMm > b.radiusMm + 1e-7 || a.rmsMm > b.rmsMm + 1e-7 || a.denseFraction > b.denseFraction + 1e-7) return false;
  return a.radiusMm < b.radiusMm - 1e-5 || a.rmsMm < b.rmsMm - 1e-5 || a.denseFraction < b.denseFraction - 1e-5;
}
export function replacementScores(samples, seats, budget) {
  const nearest = samples.points.map(p => {
    let first = Infinity, second = Infinity, owner = -1;
    seats.forEach((s, i) => {
      budget.tick();
      const d = Math.hypot(p.x - s.x, p.y - s.y);
      if (d < first) {
        second = first;
        first = d;
        owner = i;
      } else second = Math.min(second, d);
    });
    return { first, second, owner };
  });
  return (index, next) => {
    let radius = 0, sum = 0, weight = 0;
    for (let j = 0; j < samples.points.length; j++) {
      budget.tick();
      const p = samples.points[j], n = nearest[j], d = Math.min(n.owner === index ? n.second : n.first, Math.hypot(p.x - next.x, p.y - next.y));
      radius = Math.max(radius, d);
      sum += p.weight * d * d;
      weight += p.weight;
    }
    return { radius, rms: weight ? Math.sqrt(sum / weight) : radius };
  };
}
export function pairedReplacementScores(samples, seats, budget) {
  const nearest = samples.points.map(p => {
    const best = [];
    seats.forEach((s, index) => {
      budget.tick();
      const distance = Math.hypot(p.x - s.x, p.y - s.y);
      let at = 0;
      while (at < best.length && best[at].distance <= distance) at++;
      if (at < 3) {
        best.splice(at, 0, { index, distance });
        best.length = Math.min(3, best.length);
      }
    });
    return best;
  });
  return (first, a, second, b) => {
    let radius = 0, sum = 0, weight = 0;
    for (let j = 0; j < samples.points.length; j++) {
      budget.tick();
      const p = samples.points[j], retained = nearest[j].find(n => n.index !== first && n.index !== second)?.distance ?? Infinity, d = Math.min(retained, Math.hypot(p.x - a.x, p.y - a.y), Math.hypot(p.x - b.x, p.y - b.y));
      radius = Math.max(radius, d);
      sum += p.weight * d * d;
      weight += p.weight;
    }
    return { radius, rms: weight ? Math.sqrt(sum / weight) : radius };
  };
}

// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
import { fits, rectangle, polygonsOverlap } from './geometry.js';
export function distributeAuthored(domains, curves, body, pitchMm, pins, counts, reserve, gap, budget) {
  const seats = [], issues = [];
  let candidateCount = 0;
  for (const d of [...domains].sort((a, b) => a.id.localeCompare(b.id))) {
    const local = pins.filter(p => p.componentId === d.id).map(p => ({ ...p, pinned: true }));
    const paths = curves.filter(c => c.componentId === d.id).sort((a, b) => a.id.localeCompare(b.id));
    if (!paths.length) {
      issues.push('needs-authored-curve:' + d.id);
      seats.push(...local);
      continue;
    }
    for (const curve of paths) {
      if (curve.points.length < 2) throw new Error('invalid-authored-curve');
      const lengths = curve.points.slice(1).map((p, i) => Math.hypot(p.x - curve.points[i].x, p.y - curve.points[i].y)), length = lengths.reduce((a, b) => a + b, 0), n = counts[d.id] ?? Math.max(1, Math.ceil(length / pitchMm));
      if (!Number.isFinite(length) || length <= 0 || !Number.isInteger(n) || n < 1) throw new Error('invalid-authored-count');
      for (let i = 0; i < n; i++) {
        budget.tick();
        candidateCount++;
        const key = d.id + ':curve:' + curve.id + ':seat:' + i;
        if (local.some(p => p.key === key || p.key.replace(/^policy:[^:]+:/, '') === key)) continue;
        let t = ((i + 0.5) * length) / n, j = 0;
        while (j < lengths.length - 1 && t > lengths[j]) {
          budget.tick();
          t -= lengths[j++];
        }
        const a = curve.points[j], b = curve.points[j + 1], f = t / (lengths[j] || 1), seat = { key, componentId: d.id, x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, angle: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI };
        if (fits(seat, body, d, reserve, budget) && !local.some(p => polygonsOverlap(rectangle(seat, body, gap / 2), rectangle(p, body, gap / 2)))) local.push(seat);
      }
    }
    if (!local.length) issues.push('component-unserved:' + d.id);
    if (counts[d.id] !== undefined && local.length !== counts[d.id]) issues.push('blocked-count:' + d.id);
    seats.push(...local);
  }
  return { seats, issues, candidateCount };
}

// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
import { faceSamples, quality, qualityBeats } from './uniformity.js';
import { fits, rectangle, polygonsOverlap } from './geometry.js';
import { coverage, coverageGain, certify } from './certify.js';
import { feasibleCentres, interiorRepresentative } from './centres.js';
import { DomainIndex } from './spatialIndex.js';
import { firstOccurrences } from './firstOccurrence.js';
import './budget.js';
export const WORLD_REPAIR_ADDITIONS = 4, WORLD_REPAIR_CANDIDATES = 256;
export function worldCoverageRepair(domains, targets, seats, body, along, cross, reserve, gap, budget, namespace, attempts, attemptCap, uniformity = false) {
  const result = seats.slice();
  let additions = 0, evaluated = 0;
  const initial = budget.measure('world-precheck-body', () => certify(domains, result, body, along, cross, reserve, gap, budget));
  if (initial.some(c => !c.bodyValid)) return { seats, attempts, complete: false };
  for (const d of [...domains].sort((a, b) => a.id.localeCompare(b.id))) {
    const target = targets.find(t => t.id === d.id) ?? d;
    const local = result.filter(s => s.componentId === d.id);
    let report = budget.measure('world-precheck-target', () => coverage(target, local, along, cross, budget));
    while (report.uncoveredAreaMm2 !== 0) {
      if (!Number.isFinite(report.uncoveredAreaMm2) || report.uncoveredAreaMm2 < 0 || additions >= WORLD_REPAIR_ADDITIONS) return { seats, attempts, complete: false };
      let selected;
      let selectedReport;
      let selectedQuality;
      const samples = uniformity ? faceSamples(target, 8, budget) : null;
      const angles = new Map();
      for (const s of local) {
        budget.tick();
        angles.set(s.angle + ':' + (s.rowAngle ?? s.angle), angles.get(s.angle + ':' + (s.rowAngle ?? s.angle)) ?? s);
      }
      let orientation = 0;
      for (const a of angles.values()) {
        const fragments = budget.measure('world-repair-feasible', () => feasibleCentres(d, body, a.angle, reserve, budget)),
          rings = [...report.uncoveredRings].sort((a, b) => Math.abs(b.reduce((n, p, i) => n + p.x * b[(i + 1) % b.length].y - b[(i + 1) % b.length].x * p.y, 0)) - Math.abs(a.reduce((n, p, i) => n + p.x * a[(i + 1) % a.length].y - a[(i + 1) % a.length].x * p.y, 0)));
        function* candidates() {
          for (const f of fragments) {
            const rep = interiorRepresentative(f, budget);
            if (!rep) continue;
            yield rep;
            const index = new DomainIndex(f, budget);
            for (const r of rings)
              for (let i = 0; i < r.length; i++) {
                budget.tick();
                const p = index.candidate({ x: (r[i].x + r[(i + 1) % r.length].x) / 2, y: (r[i].y + r[(i + 1) % r.length].y) / 2 }, rep);
                if (p) yield p;
              }
          }
        }
        const stream = firstOccurrences(candidates(), budget);
        let candidate = 0;
        while (true) {
          const step = budget.measure('world-repair-generation', () => stream.next());
          if (step.done) break;
          if (++evaluated > WORLD_REPAIR_CANDIDATES || ++attempts > attemptCap) return { seats, attempts, complete: false };
          const p = step.value, s = { key: namespace + ':world-repair:' + d.id + ':round:' + additions + ':orientation:' + orientation + ':candidate:' + candidate++, componentId: d.id, x: p.x, y: p.y, angle: a.angle, rowAngle: a.rowAngle ?? a.angle };
          budget.tick(local.length);
          if (!fits(s, body, d, reserve, budget) || local.some(t => polygonsOverlap(rectangle(s, body, gap / 2), rectangle(t, body, gap / 2)))) continue;
          const gain = budget.measure('world-repair-gain', () => coverageGain(report, s, along, cross, budget));
          if (!Number.isFinite(gain) || gain <= 0) continue;
          const next = budget.measure('world-repair-coverage', () => coverage(target, [...local, s], along, cross, budget));
          if (!Number.isFinite(next.uncoveredAreaMm2) || next.uncoveredAreaMm2 < 0 || next.uncoveredAreaMm2 >= report.uncoveredAreaMm2) return { seats, attempts, complete: false };
          if (uniformity) {
            const q = quality(samples, [...local, s], budget);
            if (!selectedReport || next.uncoveredAreaMm2 < selectedReport.uncoveredAreaMm2 || (next.uncoveredAreaMm2 === selectedReport.uncoveredAreaMm2 && qualityBeats(q, selectedQuality))) {
              selected = s;
              selectedReport = next;
              selectedQuality = q;
            }
            if (candidate >= 16) {
              stream.return(undefined);
              break;
            }
          } else {
            selected = s;
            report = next;
            stream.return(undefined);
            break;
          }
        }
        orientation++;
        if (selected) break;
      }
      if (selectedReport) report = selectedReport;
      if (!selected) return { seats, attempts, complete: false };
      result.push(selected);
      local.push(selected);
      additions++;
      budget.count('worldRepairAdditions');
    }
  }
  return { seats: result, attempts, complete: true };
}

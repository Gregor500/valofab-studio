// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
import { faceSamples, quality, qualityBeats, replacementScores, pairedReplacementScores } from './uniformity.js';
import { fits, rectangle, polygonsOverlap } from './geometry.js';
import { coverage } from './certify.js';
function holdoutImproves(target, before, after, budget) {
  const samples = faceSamples(target, 17, budget);
  return qualityBeats(quality(samples, after, budget), quality(samples, before, budget));
}
export function relaxUniformity(domains, targets, seats, body, along, cross, reserve, gap, budget) {
  const result = seats.slice(), start = budget.operations, limit = Math.min(180000, Math.max(0, budget.limits.maxOperations - budget.operations - 300000));
  const contexts = [...domains].sort((a, b) => a.id.localeCompare(b.id)).map(d => ({ d, target: targets.find(t => t.id === d.id) ?? d }));
  let audits = 0;
  for (let round = 0; round < 12; round++)
    for (const { d, target } of contexts) {
      if (budget.operations - start >= limit || audits >= 32) return result;
      const local = result.filter(s => s.componentId === d.id);
      if (!local.length) continue;
      const samples = faceSamples(target, 12, budget), before = quality(samples, local, budget), score = replacementScores(samples, local, budget);
      const oldCoverage = coverage(target, local, along, cross, budget).uncoveredAreaMm2;
      let best;
      for (let i = 0; i < local.length; i++) {
        if (local[i].pinned) continue;
        const seat = local[i];
        const offsets = [
          [along / 8, 0],
          [-along / 8, 0],
          [0, cross / 8],
          [0, -cross / 8],
          [along / 8, cross / 8],
          [-along / 8, -cross / 8],
          [along / 16, 0],
          [-along / 16, 0],
          [0, cross / 16],
          [0, -cross / 16],
        ];
        for (const [dx, dy] of offsets) {
          if (budget.operations - start >= limit) return result;
          const a = ((seat.rowAngle ?? seat.angle) * Math.PI) / 180, next = { ...seat, x: seat.x + dx * Math.cos(a) - dy * Math.sin(a), y: seat.y + dx * Math.sin(a) + dy * Math.cos(a) }, q = score(i, next);
          if (q.radius > before.radiusMm + 1e-7 || q.rms >= before.rmsMm - 1e-5 || (best && (q.radius > best.radius + 1e-7 || q.rms >= best.rms))) continue;
          budget.tick(local.length);
          if (!fits(next, body, d, reserve, budget) || local.some((s, j) => j !== i && polygonsOverlap(rectangle(next, body, gap / 2), rectangle(s, body, gap / 2)))) continue;
          best = { index: i, seat: next, ...q };
        }
      }
      if (!best && local.length > 1 && budget.operations - start + samples.points.length * local.length < limit) {
        const pairScore = pairedReplacementScores(samples, local, budget);
        let pair;
        for (let i = 0; i < local.length; i++) {
          if (local[i].pinned) continue;
          const neighbors = local
            .map((s, j) => ({ s, j, d: Math.hypot(s.x - local[i].x, s.y - local[i].y) }))
            .filter(n => n.j > i && !n.s.pinned)
            .sort((a, b) => a.d - b.d || a.j - b.j)
            .slice(0, 2);
          for (const { s: other, j } of neighbors)
            for (const [dx, dy] of [
              [along / 8, 0],
              [-along / 8, 0],
              [0, cross / 8],
              [0, -cross / 8],
            ]) {
              if (budget.operations - start + samples.points.length + local.length * 10 >= limit) break;
              const a = { ...local[i], x: local[i].x + dx, y: local[i].y + dy }, b = { ...other, x: other.x - dx, y: other.y - dy }, q = pairScore(i, a, j, b);
              if (q.radius > before.radiusMm + 1e-7 || q.rms >= before.rmsMm - 1e-5 || (pair && (q.radius > pair.radius + 1e-7 || q.rms >= pair.rms))) continue;
              budget.tick(local.length * 2);
              if (
                !fits(a, body, d, reserve, budget) ||
                !fits(b, body, d, reserve, budget) ||
                polygonsOverlap(rectangle(a, body, gap / 2), rectangle(b, body, gap / 2)) ||
                local.some((s, k) => k !== i && k !== j && (polygonsOverlap(rectangle(a, body, gap / 2), rectangle(s, body, gap / 2)) || polygonsOverlap(rectangle(b, body, gap / 2), rectangle(s, body, gap / 2))))
              )
                continue;
              pair = { i, j, a, b, ...q };
            }
        }
        if (pair) {
          const trial = local.map((s, i) => (i === pair.i ? pair.a : i === pair.j ? pair.b : s));
          audits++;
          if (qualityBeats(quality(samples, trial, budget), before) && holdoutImproves(target, local, trial, budget) && coverage(target, trial, along, cross, budget).uncoveredAreaMm2 <= oldCoverage) {
            for (const seat of [pair.a, pair.b]) result[result.findIndex(s => s.key === seat.key)] = seat;
            budget.count('uniformityPairMoves');
          }
        }
      }
      if (!best) continue;
      const trial = local.map((s, i) => (i === best.index ? best.seat : s)), after = quality(samples, trial, budget);
      if (!qualityBeats(after, before) || !holdoutImproves(target, local, trial, budget)) continue;
      audits++;
      if (coverage(target, trial, along, cross, budget).uncoveredAreaMm2 > oldCoverage) continue;
      result[result.findIndex(s => s.key === best.seat.key)] = best.seat;
      budget.count('uniformityMoves');
    }
  return result;
}

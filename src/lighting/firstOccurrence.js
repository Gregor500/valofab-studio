// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
import { BudgetExhausted } from './budget.js';
export const FIRST_OCCURRENCE_KEY_CAP = 20000;
export function* firstOccurrences(points, budget, keyCap = FIRST_OCCURRENCE_KEY_CAP) {
  const seen = new Set();
  for (const p of points) {
    budget.tick(3);
    budget.count('v2EmittedCandidates');
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) {
      budget.count('v2Nonfinite');
      throw new BudgetExhausted('work-cap');
    }
    const key = p.x.toFixed(5) + ':' + p.y.toFixed(5);
    if (seen.has(key)) {
      budget.count('v2DuplicateKeys');
      continue;
    }
    if (seen.size >= keyCap) {
      budget.count('v2SeenKeyLimit');
      throw new BudgetExhausted('work-cap');
    }
    seen.add(key);
    budget.count('v2DistinctKeys');
    budget.counters.maxV2SeenKeys = Math.max(budget.counters.maxV2SeenKeys ?? 0, seen.size);
    yield p;
  }
}

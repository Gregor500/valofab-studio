// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
import { literalKey } from './firstKey.js';
export const PREFIX_WORK_LIMIT = 50000;
export function* iterateKeyPrefix(fragments, raw, budget, helperWorkLimit = PREFIX_WORK_LIMIT) {
  budget.tick();
  let start = budget.operations;
  if (helperWorkLimit <= 0) {
    yield null;
    return;
  }
  const over = () => budget.operations - start > helperWorkLimit;
  const rawKeys = [];
  for (const p of raw) {
    budget.tick(3);
    if (![p.x, p.y].every(v => Number.isFinite(v) && Math.abs(v) <= 1e6) || over()) {
      yield null;
      return;
    }
    rawKeys.push(literalKey(p));
  }
  const keys = [], seen = new Set();
  const discover = p => {
    budget.tick();
    if (![p.x, p.y].every(v => Number.isFinite(v) && Math.abs(v) <= 1e6)) return false;
    const k = literalKey(p);
    if (!seen.has(k)) {
      seen.add(k);
      keys.push(k);
    }
    return true;
  };
  discovery: for (const f of fragments) {
    if (!discover(f.rep) || over()) {
      yield null;
      return;
    }
    if (keys.length === 4) break;
    for (const p of raw) {
      budget.tick();
      const candidate = f.index.candidate(p, f.rep);
      if (over()) {
        yield null;
        return;
      }
      if (candidate && !discover(candidate)) {
        yield null;
        return;
      }
      if (keys.length === 4) break discovery;
    }
  }
  budget.count('prefixKeysDiscovered', keys.length);
  const plans = [];
  let retained = 0;
  for (const key of keys) {
    const parts = key.split(':');
    if (parts.some(p => !/^-?\d+\.\d{5}$/.test(p))) {
      yield null;
      return;
    }
    const [x, y] = parts.map(Number), ex = 1e-5 + 128 * Number.EPSILON * (1 + Math.abs(x)), ey = 1e-5 + 128 * Number.EPSILON * (1 + Math.abs(y)), cell = { x0: x - ex, x1: x + ex, y0: y - ey, y1: y + ey };
    const group = [];
    for (const f of fragments) {
      budget.tick();
      const plan = f.index.keyContenders(cell, f.rep, 1e6, 4096 - retained);
      if (!plan || over()) {
        budget.count('prefixProofFallbacks');
        {
          yield null;
          return;
        }
      }
      retained += plan.edgeCount;
      group.push(plan);
    }
    plans.push(group);
  }
  budget.counters.maxPrefixRetainedEdges = Math.max(budget.counters.maxPrefixRetainedEdges ?? 0, retained);
  for (let k = 0; k < keys.length; k++) {
    const key = keys[k];
    let value;
    for (let f = 0; f < fragments.length; f++) {
      const fragment = fragments[f], plan = plans[k][f];
      budget.tick();
      if (literalKey(fragment.rep) === key) value = fragment.rep;
      for (let i = 0; i < raw.length; i++) {
        budget.tick();
        budget.count('prefixRawVisits');
        const p = raw[i], maybe = plan.mayWrite(p, key);
        if (maybe === null || over()) {
          yield null;
          return;
        }
        if (maybe) {
          budget.count('prefixFullCandidateResolutions');
          const actual = fragment.index.candidate(p, fragment.rep);
          if (over()) {
            yield null;
            return;
          }
          if (actual && literalKey(actual) === key) value = actual;
        } else if (rawKeys[i] === key && fragment.index.inside(p)) value = p;
      }
    }
    if (!value) {
      yield null;
      return;
    }
    budget.count('prefixKeysCompleted');
    const beforeYield = budget.operations;
    yield { point: value, key, ordinal: k };
    start += budget.operations - beforeYield;
  }
  budget.count('prefixCompletions');
}

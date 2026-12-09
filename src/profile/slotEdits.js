// Profile mathematics retained from Valofab 9e3c7408; this authored source counts in the app line budget.
import { resolveProfile } from './resolveProfile.js';
import { add, sub } from './millimetres.js';
import { immutable } from './section.js';
export function editSlotBack(i, mm) {
  const result = resolveProfile(i), s = result.section.surfaces;
  const dependencies = [i.radial.by, 't_m', ...(i.recipe === 'P6_SLOT_STRIP' && i.radial.by === 'g' ? ['c_s', 't_s'] : [])];
  if (result.issues.some(v => dependencies.includes(v.field))) return null;
  const gap = sub(mm, s['body.inner']);
  if (gap === null || !Number.isFinite(gap) || gap < 0) return null;
  const next = { ...structuredClone(i), c_b: gap };
  return resolveProfile(next).section.surfaces['back.edge'] === mm ? immutable(next) : null;
}

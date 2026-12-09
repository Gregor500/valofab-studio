// Profile mathematics retained from Valofab 9e3c7408; this authored source counts in the app line budget.
import { resolveProfile } from './resolveProfile.js';
import { immutable, withFields } from './section.js';
import { sub } from './millimetres.js';
const refuse = reason => Object.freeze({ ok: false, reason });
function accept(intent) {
  return immutable({ ok: true, intent: structuredClone(intent) });
}
export function editStepBackInset(intent, requested) {
  const result = resolveProfile(intent);
  const inner = result.section.surfaces['body.inner'];
  if (inner === null || !Number.isFinite(inner) || result.section.surfaces['body.outer'] === null || result.issues.some(i => i.field === intent.radial.by || i.field === 't_m' || (intent.radial.by === 'g' && i.field === 'c_f'))) return refuse('Resolve wall position and gauge first');
  if (!Number.isFinite(requested) || requested < inner) return refuse('Back inset must allow c_b >= 0');
  const next = withFields(intent, { c_b: sub(requested, inner) });
  if (resolveProfile(next).section.surfaces['back.edge'] !== requested) return refuse('Back inset cannot be represented');
  return accept(next);
}

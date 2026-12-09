// Profile mathematics retained from Valofab 9e3c7408; this authored source counts in the app line budget.
import { add, sub } from './millimetres.js';
import { measurements, frontStock, sectionBand, backPlate } from './measurements.js';
import { datum, sectionDefinition, withFields } from './section.js';
export function shell(intent) {
  const { read, requireRule, finish } = measurements();
  const T_f = read('T_f', intent.T_f, true), T_b = read('T_b', intent.T_b, true), D = read('D', intent.D, true), r = read('r', intent.r, false), t = read('t_m', intent.t_m, true), gap = read('c_b', intent.c_b, false), zg = read('z_g', intent.z_g, false);
  const inner = add(r, t), b = add(inner, gap), start = add(T_f, zg), height = sub(D, start), backFront = sub(D, T_b);
  requireRule('D', backFront === null || start === null || backFront > start, 'D-T_b > T_f+z_g');
  for (const [field, dist, low, high] of [
    ['t_m', t, r, inner],
    ['c_b', gap, inner, b],
    ['z_g', zg, T_f, start],
    ['T_b', T_b, backFront, D],
  ])
    requireRule(field, dist === null || dist === 0 || low === null || high === null || high > low, 'positive distance requires distinct surfaces');
  for (const [field, v] of [
    ['t_m', inner],
    ['c_b', b],
    ['z_g', start],
    ['D', height],
    ['T_b', backFront],
  ])
    requireRule(field, v === null || Number.isFinite(v), 'finite section coordinate');
  const wallPlane = intent.recipe === 'P3' ? add(D, read('S', intent.S, true)) : null;
  requireRule('S', wallPlane === null || (Number.isFinite(wallPlane) && wallPlane > D), 'distinct finite installation plane');
  const surfaces = { 'front.cut': 0, 'front.visible': 0, 'front.rear': T_f, 'body.outer': r, 'body.inner': inner, 'body.start': start, 'body.end': D, 'back.edge': b, 'back.front': backFront, 'back.rear': D };
  const installation = intent.recipe === 'P3';
  return finish({ recipe: intent.recipe, datum, surfaces: { ...surfaces, ...(installation ? { 'wall.plane': wallPlane } : {}) }, ...sectionDefinition(intent.recipe) }, { wallPlane, front: frontStock(T_f), body: sectionBand(r, inner, start, D, true), back: backPlate(b, backFront, D) });
}
export function editShellBack(intent, b) {
  const resolved = shell(intent);
  if (resolved.issues.some(({ field }) => field === 'r' || field === 't_m')) return null;
  const inner = resolved.section.surfaces['body.inner'];
  const gap = sub(b, inner);
  return gap !== null && Number.isFinite(gap) && gap >= 0 && add(inner, gap) === b ? withFields(intent, { c_b: gap }) : null;
}

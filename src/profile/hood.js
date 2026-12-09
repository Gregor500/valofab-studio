// Profile mathematics retained from Valofab 9e3c7408; this authored source counts in the app line budget.
import { add, sub } from './millimetres.js';
import { measurements, frontStock, sectionBand, backPlate } from './measurements.js';
import { datum, sectionDefinition, withFields } from './section.js';
export function hood(intent) {
  const { read, requireRule, finish } = measurements(intent);
  const T_f = read('T_f', intent.T_f, true), T_b = read('T_b', intent.T_b, true), D = read('D', intent.D, true), h = read('h', intent.h, false), ta = read('t_a', intent.t_a, true), cb = read('c_b', intent.c_b, false), zg = read('z_g', intent.z_g, false);
  const inner = add(h, ta),
    start = add(T_f, zg),
    bf = sub(D, T_b),
    nested = intent.recipe !== 'P8',
    ha = nested ? read('H_a', intent.H_a, true) : null,
    overlap = nested ? read('L_o', intent.L_o, true) : null,
    tm = nested ? read('t_m', intent.t_m, true) : null,
    gap = nested ? read('c_n', intent.c_n, false) : null,
    end = nested ? add(start, ha) : D,
    metalStart = sub(end, overlap),
    outer = intent.recipe === 'P9_OUTER',
    insideSeat = sub(h, gap),
    r = outer ? add(inner, gap) : sub(insideSeat, tm),
    mi = outer ? add(r, tm) : insideSeat,
    b = add(nested ? mi : inner, cb);
  requireRule('L_o', overlap === null || ha === null || overlap <= ha, 'Overlap must fit within hood height');
  requireRule('D', bf === null || start === null || (nested ? end === null || bf > end : bf > start), 'Rear insert must clear front joint');
  const surfaces = { 'front.cut': 0, 'front.visible': 0, 'front.rear': T_f, 'hood.outer': h, 'hood.inner': inner, 'hood.start': start, 'hood.end': end, 'back.edge': b, 'back.front': bf, 'back.rear': D };
  const metalSurfaces = { 'body.outer': r, 'body.inner': mi, 'body.start': metalStart, 'body.end': D };
  const all = { ...surfaces, ...metalSurfaces };
  const { dimensions, parts } = sectionDefinition(intent.recipe);
  for (const [key, [, lo, hi]] of Object.entries(dimensions)) {
    const span = sub(all[hi], all[lo]), held = intent[key];
    requireRule(key, span === null || (Number.isFinite(span) && (typeof held !== 'number' || span === held)), 'Representable section distance required');
  }
  return finish({ recipe: intent.recipe, datum, surfaces: nested ? all : surfaces, dimensions, parts }, { front: frontStock(T_f), hood: sectionBand(h, inner, start, end, true), body: nested ? sectionBand(r, mi, metalStart, D, true) : null, back: backPlate(b, bf, D) });
}
export function editHoodBack(intent, b) {
  const result = hood(intent), deps = intent.recipe === 'P8' ? ['h', 't_a'] : intent.recipe === 'P9_OUTER' ? ['h', 't_a', 'c_n', 't_m', 'r'] : ['h', 'c_n', 't_m', 'r'];
  if (result.issues.some(i => deps.includes(i.field) && !(intent.recipe === 'P9_INNER' && i.field === 't_m' && i.kind === 'missing'))) return null;
  const s = result.section.surfaces, seat = (intent.recipe === 'P8' ? s['hood.inner'] : s['body.inner']) ?? null, gap = sub(b, seat);
  return gap !== null && Number.isFinite(gap) && gap >= 0 && add(seat, gap) === b ? withFields(intent, { c_b: gap }) : null;
}

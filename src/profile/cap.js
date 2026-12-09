// Profile mathematics retained from Valofab 9e3c7408; this authored source counts in the app line budget.
import { add, sub } from './millimetres.js';
import { measurements, frontStock, backPlate, sectionBand } from './measurements.js';
import { datum, sectionDefinition, withFields } from './section.js';
export function cap(i) {
  const { read, requireRule, finish } = measurements(i);
  const fab = i.recipe === 'P4', T_f = read('T_f', i.T_f, true), T_b = read('T_b', i.T_b, true), D = read('D', i.D, true), tm = read('t_m', i.t_m, true), cb = read('c_b', i.c_b, false), v = read('v', i.v, true), end = read('H_c', i.H_c, true);
  const projection = fab ? read('t_c', i.t_c, true) : read('p_z', i.p_z, false),
    ci = fab ? sub(0, read('c_p', i.c_p, false)) : read('s', i.s, 'signed'),
    co = fab ? sub(ci, projection) : sub(0, read('e_o', i.e_o, true)),
    r = fab ? read('r', i.r, false) : add(ci, read('c_c', i.c_c, false)),
    inner = add(r, tm),
    b = add(inner, cb),
    start = fab ? add(T_f, read('z_g', i.z_g, false)) : read('z_0', i.z_0, false),
    bf = sub(D, T_b),
    zf = sub(0, projection);
  requireRule('r', r === null || r >= 0, 'Body outside inset must be nonnegative');
  requireRule('H_c', end === null || ((start === null || end > start) && (bf === null || end < bf)), 'Cap end must lie behind body start and before back');
  requireRule('D', bf === null || start === null || bf > start, 'Rear seat must clear body start');
  requireRule('v', !fab || v === null || inner === null || v > inner, 'Ring must cover the supporting wall');
  requireRule(fab ? 't_c' : 's', ci === null || co === null || ci > co, 'Trim inside must clear outer boundary');
  requireRule('z_0', fab || start === null || T_f === null || start >= T_f, 'Trim body must clear front');
  const surfaces = { 'front.cut': 0, 'front.visible': 0, 'front.rear': T_f, 'body.outer': r, 'body.inner': inner, 'body.start': start, 'body.end': D, 'back.edge': b, 'back.front': bf, 'back.rear': D, 'cap.outer': co, 'cap.inner': ci, 'cap.front': zf, 'cap.end': end, 'cap.aperture': v };
  const { dimensions, parts } = sectionDefinition(i.recipe);
  for (const [key, [, lo, hi]] of Object.entries(dimensions)) {
    const span = sub(surfaces[hi], surfaces[lo]), held = i[key];
    requireRule(key, span === null || (Number.isFinite(span) && (typeof held !== 'number' || span === held)), 'Representable section distance required');
  }
  return finish(
    { recipe: i.recipe, datum, surfaces, dimensions, parts },
    { front: frontStock(T_f), back: backPlate(b, bf, D), body: sectionBand(r, inner, start, D, true), overallDepth: add(D, projection), ring: fab ? sectionBand(co, v, zf, 0) : null, skirt: fab ? sectionBand(co, ci, 0, end) : null, trim: fab ? null : { referenceInset: 0, zFront: zf, zRear: end } },
  );
}
export function editCapDistance(i, field, mm) {
  if (field === 'r' && mm < 0) return null;
  const s = cap(i), seat = field === 'b' ? s.section.surfaces['body.inner'] : s.section.surfaces['cap.inner'];
  if (s.issues.some(e => (field === 'b' ? ['s', 'c_c', 'r', 't_m'] : ['s']).includes(e.field))) return null;
  const fit = sub(mm, seat);
  if (fit === null || fit < 0 || !Number.isFinite(fit) || add(seat, fit) !== mm) return null;
  return field === 'b' ? withFields(i, { c_b: fit }) : i.recipe === 'P5' ? withFields(i, { c_c: fit }) : null;
}

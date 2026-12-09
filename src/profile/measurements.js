// Profile mathematics retained from Valofab 9e3c7408; this authored source counts in the app line budget.
import { add, sub } from './millimetres.js';
import { immutable, haloDimensions } from './section.js';
export const compatibleLighting = recipe => ['P4', 'P5', 'P6_STEP', 'P6_SLOT_STRIP', 'P6_SLOT_METAL', 'P8', 'P9_INNER', 'P9_OUTER'].includes(recipe);
export function measurements(light) {
  const issues = [];
  function read(field, value, positive) {
    if (value === null) issues.push({ field, kind: 'missing', rule: 'measurement required' });
    else if (!Number.isFinite(value) || (positive !== 'signed' && (positive ? value <= 0 : value < 0))) issues.push({ field, kind: 'invalid', rule: positive ? 'finite and > 0' : 'finite and >= 0' });
    return Number.isFinite(value) ? value : null;
  }
  function requireRule(field, valid, rule) {
    if (!valid) issues.push({ field, kind: 'invalid', rule });
  }
  function finish(base, geometry) {
    const standoff = light?.lighting ? read('S', light.S, true) : null;
    const plane = add(light?.D ?? null, standoff);
    requireRule('S', plane === null || (Number.isFinite(plane) && sub(plane, light?.D ?? null) === standoff), 'Representable wall standoff required');
    const section = light?.lighting ? { ...base, surfaces: { ...base.surfaces, 'wall.plane': plane }, dimensions: { ...base.dimensions, ...haloDimensions }, parts: { ...base.parts, wall: ['wall.plane'] } } : base;
    const candidate = { ...geometry, ...(light?.lighting ? { halo: { wallPlane: plane, back: 'light-transmitting' } } : {}) };
    const status = issues.some(i => i.kind === 'invalid') ? 'invalid' : issues.length ? 'unresolved' : 'section-valid';
    return immutable({ section, issues, status, candidate: status === 'section-valid' ? candidate : null });
  }
  return { read, requireRule, finish };
}
export function frontStock(T_f) {
  return { region: 'M', cutInset: 0, zFront: 0, zRear: T_f };
}

/** Shared physical candidates retain exact surface values and decimal height arithmetic. */
export function sectionBand(outerInset, innerInset, zFront, zRear, includeHeight = false) {
  const band = { outerInset, innerInset, zFront, zRear };
  if (includeHeight) band.height = sub(zRear, zFront);
  return band;
}
export const backPlate = (inset, zFront, zRear) => ({ inset, zFront, zRear });

// Profile mathematics retained from Valofab 9e3c7408; this authored source counts in the app line budget.
import metadata from './metadata.json' with { type: 'json' };
import { add, sub } from './millimetres.js';
const plus = (a, b) => add(a, b);
const minus = (a, b) => sub(a, b);
const positive = (value, fallback) => (value !== null && Number.isFinite(value) && value > 0 ? value : fallback);
export function starterJoint(recipe, T_f = null) {
  const front = T_f ?? (recipe.startsWith('P6_') ? 10 : 3);
  const stock = positive(front, 3);
  if (recipe === 'P00') return { recipe, revision: 1, T_f: front };
  const common = { ...metadata.starterCommon, recipe, T_f: front, D: Math.max(80, plus(stock, 43)), ...structuredClone(metadata.starterProperties[recipe] || metadata.starterProperties.P5) };
  if (['P01', 'P3', 'P8', 'P9_INNER', 'P9_OUTER'].includes(recipe)) return common;
  if (recipe === 'P6_STEP') {
    const h_l = Math.min(3, stock / 2);
    return { ...common, z_g: Math.min(0.2, minus(stock, h_l) / 4), axial: { by: 'h_l', mm: h_l } };
  }
  if (recipe === 'P6_SLOT_STRIP' || recipe === 'P6_SLOT_METAL') {
    const d = Math.min(4, stock / 2);
    return { ...common, d, c_z: Math.min(0.2, d / 4) };
  }
  const H_c = Math.max(20, plus(stock, 10));
  return { ...common, H_c, D: Math.max(common.D, plus(H_c, 23)), ...(recipe === 'P4' ? {} : { z_0: front }) };
}

// Profile mathematics retained from Valofab 9e3c7408; this authored source counts in the app line budget.
import { cap } from './cap.js';
import { compatibleLighting, measurements, frontStock, sectionBand, backPlate } from './measurements.js';
import { hood } from './hood.js';
import { shell } from './shell.js';
import { add, sub } from './millimetres.js';
import { datum, sectionDefinition } from './section.js';
function plate(intent) {
  const checks = measurements();
  const T_f = checks.read('T_f', intent.T_f, true);
  return checks.finish({ recipe: intent.recipe, datum, surfaces: { 'front.cut': 0, 'front.visible': 0, 'front.rear': T_f }, ...sectionDefinition(intent.recipe) }, { front: frontStock(T_f) });
}
function step(intent) {
  const { read, requireRule, finish } = measurements(intent);
  const T_f = read('T_f', intent.T_f, true), T_b = read('T_b', intent.T_b, true), D = read('D', intent.D, true);
  const t_m = read('t_m', intent.t_m, true), c_f = read('c_f', intent.c_f, false), c_b = read('c_b', intent.c_b, false), z_g = read('z_g', intent.z_g, false);
  const radial = read(intent.radial.by, intent.radial.mm, intent.radial.by === 'g');
  const axial = read(intent.axial.by, intent.axial.mm, true);
  const bodyInner = intent.radial.by === 'g' ? sub(radial, c_f) : add(radial, t_m);
  const r = intent.radial.by === 'r' ? radial : sub(bodyInner, t_m);
  const g = intent.radial.by === 'g' ? radial : add(bodyInner, c_f);
  const b = add(bodyInner, c_b);
  const h_l = intent.axial.by === 'h_l' ? axial : sub(T_f, axial);
  const d = intent.axial.by === 'd' ? axial : sub(T_f, axial);
  const zStart = add(h_l, z_g), height = sub(D, zStart), backFront = sub(D, T_b);
  requireRule(intent.radial.by, r === null || r >= 0, 'r >= 0');
  requireRule(intent.axial.by, axial === null || T_f === null || axial < T_f, '0 < h_l < T_f');
  requireRule('z_g', zStart === null || T_f === null || zStart < T_f, 'z_start < T_f');
  requireRule('D', backFront === null || T_f === null || backFront > T_f, 'D-T_b > T_f');
  requireRule('t_m', r === null || bodyInner === null || bodyInner > r, 'distinct metal wall faces');
  requireRule('T_b', backFront === null || D === null || backFront < D, 'distinct back stock faces');
  for (const [field, gap, low, high] of [
    ['c_f', c_f, bodyInner, g],
    ['c_b', c_b, bodyInner, b],
    ['z_g', z_g, h_l, zStart],
  ]) {
    requireRule(field, gap === null || gap <= 0 || low === null || high === null || high > low, 'positive gap requires distinct surfaces');
  }
  const surfaces = { 'front.cut': 0, 'front.visible': 0, 'front.rear': T_f, 'front.floor': h_l, 'front.shoulder': g, 'body.outer': r, 'body.inner': bodyInner, 'body.start': zStart, 'body.end': D, 'back.edge': b, 'back.front': backFront, 'back.rear': D };
  for (const [field, coordinate] of [
    [intent.radial.by, r],
    ['t_m', bodyInner],
    ['c_f', g],
    ['c_b', b],
    [intent.axial.by, h_l],
    [intent.axial.by, d],
    ['z_g', zStart],
    ['D', height],
    ['T_b', backFront],
  ])
    requireRule(field, coordinate === null || Number.isFinite(coordinate), 'finite section coordinate');
  return finish(
    { recipe: intent.recipe, datum, surfaces, ...sectionDefinition(intent.recipe), radialDriver: intent.radial.by, axialDriver: intent.axial.by },
    { front: frontStock(T_f), body: { region: 'I(r)-I(body_inner)', outerInset: r, innerInset: bodyInner, zFront: zStart, zRear: D, height }, back: { region: 'I(b)', inset: b, zFront: backFront, zRear: D }, pocket: { side: 'rear', region: 'M-I(g)', shoulderInset: g, depth: d, floorZ: h_l } },
  );
}
function slot(intent) {
  const { read, requireRule, finish } = measurements(intent);
  const T_f = read('T_f', intent.T_f, true), T_b = read('T_b', intent.T_b, true), D = read('D', intent.D, true), t_m = read('t_m', intent.t_m, true), c_b = read('c_b', intent.c_b, false), d = read('d', intent.d, true), c_z = read('c_z', intent.c_z, false);
  const strip = intent.recipe === 'P6_SLOT_STRIP', t = strip ? read('t_s', intent.t_s, true) : t_m, offset = strip ? add(t_m, read('c_s', intent.c_s, false)) : 0, projection = strip ? read('h_s', intent.h_s, true) : 0;
  const half = n => (n === null ? null : n / 2);
  const R = read(intent.radial.by, intent.radial.mm, intent.radial.by === 'g'), W = read(intent.width.by, intent.width.mm, intent.width.by === 'w');
  const delta = add(offset, half(t)), r = intent.radial.by === 'r' ? R : sub(R, delta), g = intent.radial.by === 'g' ? R : add(r, delta), cg = intent.width.by === 'c_g' ? W : half(sub(W, t)), w = intent.width.by === 'w' ? W : add(t, add(cg, cg));
  const a = sub(g, half(w)), inner = add(g, half(w)), q = add(r, offset), qi = add(q, t), wall = add(r, t_m), b = add(wall, c_b), floor = sub(T_f, d), eng = sub(d, c_z), tip = sub(T_f, eng), tail = add(T_f, projection), backFront = sub(D, T_b), start = strip ? T_f : tip;
  const surfaces = {
    'front.cut': 0,
    'front.visible': 0,
    'front.rear': T_f,
    'front.floor': floor,
    'front.outer': a,
    'front.inner': inner,
    'front.centre': g,
    'body.outer': r,
    'body.inner': wall,
    'body.start': start,
    'body.end': D,
    'back.edge': b,
    'back.front': backFront,
    'back.rear': D,
    'insert.outer': q,
    'insert.inner': qi,
    'insert.start': tip,
    'insert.end': tail,
  };
  for (const [field, dist, positive] of [
    [intent.radial.by, r, false],
    [intent.width.by, cg, false],
    ['d', floor, true],
    ['c_z', eng, true],
    [intent.radial.by, a, true],
    ['D', sub(backFront, tail), true],
  ])
    requireRule(field, dist === null || (positive ? dist > 0 : dist >= 0), `Slot ${field}: insufficient land, fit or axial clearance`);
  const { dimensions, parts } = sectionDefinition(intent.recipe);
  for (const [field, [, lo, hi]] of Object.entries(dimensions)) {
    const distance = sub(surfaces[hi], surfaces[lo]);
    const held = field === intent.radial.by ? R : field === intent.width.by ? W : intent[field];
    requireRule(field, distance === null || (Number.isFinite(distance) && (typeof held !== 'number' || distance === held)), 'distinct, representable section measurements');
  }
  return finish(
    { recipe: intent.recipe, datum, dimensions, parts, surfaces },
    {
      front: frontStock(T_f),
      body: sectionBand(r, wall, start, D, true),
      back: backPlate(b, backFront, D),
      retainer: strip ? sectionBand(q, qi, tip, tail) : null,
      pocket: { region: 'I(a)-I(a_inner)', side: 'rear', outerInset: a, innerInset: inner, centreInset: g, width: w, depth: d, floorZ: floor },
    },
  );
}
export function resolveProfile(intent) {
  if ('lighting' in intent && (intent.lighting !== 'FRONT_PLUS_HALO' || !compatibleLighting(intent.recipe))) throw Error('Unsupported lighting modifier');
  if (intent.revision === 1 && (intent.recipe === 'P4' || intent.recipe === 'P5')) return cap(intent);
  if (intent.revision === 1 && (intent.recipe === 'P8' || intent.recipe === 'P9_INNER' || intent.recipe === 'P9_OUTER')) return hood(intent);
  if (intent.revision === 1 && (intent.recipe === 'P01' || intent.recipe === 'P3')) return shell(intent);
  if (intent.revision === 1 && intent.recipe === 'P00') return plate(intent);
  if (intent.revision === 1 && intent.recipe === 'P6_STEP') return step(intent);
  if (intent.revision === 1 && (intent.recipe === 'P6_SLOT_STRIP' || intent.recipe === 'P6_SLOT_METAL')) return slot(intent);
  throw new Error('Unsupported profile or revision');
}

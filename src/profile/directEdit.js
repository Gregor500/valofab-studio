// Profile mathematics retained from Valofab 9e3c7408; this authored source counts in the app line budget.
import { editCapDistance } from './cap.js';
import { editHoodBack } from './hood.js';
import { add, sub } from './millimetres.js';
import { resolveProfile } from './resolveProfile.js';
import { immutable, partBoundReferences, withFields, withDriver } from './section.js';
import { editShellBack } from './shell.js';
import { editSlotBack } from './slotEdits.js';
import { editStepBackInset } from './stepEdits.js';
const refuse = reason => ({ ok: false, reason });
function requireNumber(value, name) {
  if (value === null || value === undefined || !Number.isFinite(value)) throw Error(`Measure ${name} first.`);
  return value;
}
const plus = (a, b) => requireNumber(add(a, b), 'finite distance');
const minus = (a, b) => requireNumber(sub(a, b), 'finite distance');
function measured(intent, field) {
  const value = Reflect.get(intent, field);
  return requireNumber(typeof value === 'number' ? value : null, field);
}
function coordinates(intent) {
  return resolveProfile(intent).section.surfaces;
}
function coordinate(intent, id) {
  return requireNumber(coordinates(intent)[id], id);
}
function wallPosition(intent, position) {
  if (intent.recipe === 'P3' || ('lighting' in intent && intent.lighting === 'FRONT_PLUS_HALO')) return withFields(intent, { S: minus(position, measured(intent, 'D')) });
  throw Error('This construction has no installation reference.');
}
function accept(intent) {
  const invalid = resolveProfile(intent).issues.find(i => i.kind === 'invalid');
  if (invalid) return refuse(`${invalid.field}: ${invalid.rule}`);
  return immutable({ ok: true, intent: structuredClone(intent) });
}
function attempt(edit) {
  try {
    return edit();
  } catch (error) {
    return refuse(error instanceof Error ? error.message : 'Cannot resolve edit.');
  }
}
export function sectionPartBounds(intent, part) {
  const section = resolveProfile(intent).section;
  if (!Object.hasOwn(section.parts, part) || part === 'trim') return null;
  const references = partBoundReferences[part];
  if (!references) return null;
  return Object.fromEntries(Object.entries(references).map(([axis, endpoints]) => [axis, endpoints.map(reference => (typeof reference === 'string' ? (section.surfaces[reference] ?? null) : reference))]));
}

function anchorValue(bounds, anchor) {
  if (anchor === 0) return bounds[0];
  if (anchor === 1) return bounds[1];
  const width = sub(bounds[1], bounds[0]);
  return add(bounds[0], width === null ? null : width / 2);
}
function bodyOutside(intent, r) {
  switch (intent.recipe) {
    case 'P6_STEP':
    case 'P6_SLOT_STRIP':
    case 'P6_SLOT_METAL':
      return withDriver(intent, 'radial', 'r', r);
    case 'P01':
    case 'P3':
    case 'P4':
      return withFields(intent, { r });
    case 'P9_INNER':
      return withFields(intent, { h: plus(plus(r, measured(intent, 't_m')), measured(intent, 'c_n')) });
    case 'P9_OUTER':
      return withFields(intent, { h: minus(minus(r, measured(intent, 't_a')), measured(intent, 'c_n')) });
    case 'P5':
      throw Error('Supplier seat fixes this position; edit its measured fit explicitly.');
    default:
      throw Error('This construction has no metal return.');
  }
}
function moveRadial(intent, part, low) {
  if (part === 'body') return bodyOutside(intent, low);
  if (part === 'hood' && 'h' in intent) return withFields(intent, { h: low });
  if (part === 'retainer' && intent.recipe === 'P6_SLOT_STRIP') return withDriver(intent, 'radial', 'g', plus(low, measured(intent, 't_s') / 2));
  if (part === 'back') {
    const seat = minus(low, measured(intent, 'c_b'));
    if (intent.recipe === 'P8') return withFields(intent, { h: minus(seat, measured(intent, 't_a')) });
    if (intent.recipe === 'P9_INNER') return withFields(intent, { h: plus(seat, measured(intent, 'c_n')) });
    return bodyOutside(intent, minus(seat, measured(intent, 't_m')));
  }
  throw Error('This radial position is fixed by the front datum or cap contact.');
}
function preserveSlotFit(before, after) {
  if (!('width' in before) || !('width' in after) || before.width.by === 'c_g') return after;
  const s = coordinates(before);
  const gap = requireNumber(sub(s['insert.outer'], s['front.outer']), 'slot fit');
  return { ...after, width: { by: 'c_g', mm: gap } };
}
function sizeRadial(intent, part, anchor, held, size) {
  const low = minus(held, size * anchor);
  if (part === 'body' && 't_m' in intent) {
    if (intent.recipe === 'P5') {
      if (anchor !== 0) throw Error('Supplier seat holds the return outside; choose the left reference.');
      return withFields(intent, { t_m: size });
    }
    const next = bodyOutside(withFields(intent, { t_m: size }), low);
    return intent.recipe === 'P6_SLOT_METAL' ? preserveSlotFit(intent, next) : next;
  }
  if (part === 'retainer' && intent.recipe === 'P6_SLOT_STRIP') return preserveSlotFit(intent, withFields(intent, { t_s: size, radial: { by: 'g', mm: plus(low, size / 2) } }));
  if (part === 'hood' && 'h' in intent) return withFields(intent, { h: low, t_a: size });
  if (part === 'ring' && intent.recipe === 'P4') {
    if (anchor !== 0) throw Error('Ring outside follows cap stock and fit; choose the left reference.');
    return withFields(intent, { v: plus(held, size) });
  }
  if (part === 'skirt' && intent.recipe === 'P4') {
    if (anchor !== 1) throw Error('Cap inside is fixed by its fit; choose the right reference.');
    return withFields(intent, { t_c: size });
  }
  throw Error('The front/back outline has no finite width in this section.');
}
function axialBounds(intent, part, start, end) {
  if (part === 'back' && 'T_b' in intent) return withFields(intent, { T_b: minus(end, start), D: end });
  if (part === 'hood' && 'h' in intent) {
    const z_g = minus(start, measured(intent, 'T_f'));
    return intent.recipe === 'P8' ? withFields(intent, { z_g, D: end }) : withFields(intent, { z_g, H_a: minus(end, start) });
  }
  if (part === 'retainer' && intent.recipe === 'P6_SLOT_STRIP') return withFields(intent, { d: minus(plus(measured(intent, 'T_f'), measured(intent, 'c_z')), start), h_s: minus(end, measured(intent, 'T_f')) });
  if (part === 'body') {
    switch (intent.recipe) {
      case 'P01':
      case 'P3':
      case 'P4':
        return withFields(intent, { z_g: minus(start, measured(intent, 'T_f')), D: end });
      case 'P5':
        return withFields(intent, { z_0: start, D: end });
      case 'P6_STEP':
        return withFields(intent, { axial: { by: 'h_l', mm: minus(start, measured(intent, 'z_g')) }, D: end });
      case 'P6_SLOT_METAL':
        return withFields(intent, { d: minus(plus(measured(intent, 'T_f'), measured(intent, 'c_z')), start), D: end });
      case 'P6_SLOT_STRIP':
        if (start !== measured(intent, 'T_f')) throw Error('This return starts at the fixed front rear face.');
        return withFields(intent, { D: end });
      case 'P9_INNER':
      case 'P9_OUTER':
        return withFields(intent, { L_o: minus(coordinate(intent, 'hood.end'), start), D: end });
    }
  }
  throw Error('No independent axial placement exists for this part.');
}
function draftPart(intent, edit) {
  const { part, axis, kind, anchor, value } = edit;
  if (part === 'trim') throw Error('Purchased trim is a supplier reference, not editable stock geometry.');
  const bounds = sectionPartBounds(intent, part);
  if (!bounds) throw Error('This part is absent from the construction.');
  if (axis === 'u') {
    if (part === 'front' || part === 'wall') throw Error('The physical front datum and unbounded sheet outline are fixed.');
    if (part === 'back' && (kind === 'size' || anchor !== 0)) throw Error('The back continues into the outline; only its left edge has a section position.');
    if (kind === 'size') return sizeRadial(intent, part, anchor, requireNumber(anchorValue(bounds.u, anchor), 'held radial reference'), value);
    const offset = anchor === 0 ? 0 : requireNumber(sub(bounds.u[1], bounds.u[0]), 'part width') * anchor;
    return moveRadial(intent, part, minus(value, offset));
  }
  if (part === 'front') {
    if (kind !== 'size' || anchor !== 0) throw Error('The visible front plane is fixed; resize from its top reference.');
    return withFields(intent, { T_f: value });
  }
  if (part === 'wall') {
    if (kind !== 'position' || !('S' in intent)) throw Error('The installation plane is a position reference, not stock.');
    return wallPosition(intent, value);
  }
  if (part === 'ring' && intent.recipe === 'P4') {
    if (kind !== 'size' || anchor !== 1) throw Error('The ring rear touches the front plane; resize from the bottom reference.');
    return withFields(intent, { t_c: value });
  }
  if (part === 'skirt' && intent.recipe === 'P4') {
    if (kind !== 'size' || anchor !== 0) throw Error('The skirt starts at the front plane; resize from the top reference.');
    return withFields(intent, { H_c: value });
  }
  if (part === 'body' && intent.recipe === 'P6_SLOT_STRIP') {
    if (kind !== 'size' || anchor !== 0) throw Error('The return starts at the front rear face; only its rear end can resize.');
    return withFields(intent, { D: plus(measured(intent, 'T_f'), value) });
  }
  if (part === 'back' && kind === 'position' && 'D' in intent) {
    const shift = anchor === 1 ? 0 : measured(intent, 'T_b') * (1 - anchor);
    return withFields(intent, { D: plus(value, shift) });
  }
  const length = kind === 'size' ? value : requireNumber(sub(bounds.z[1], bounds.z[0]), 'part length');
  const held = kind === 'position' ? value : requireNumber(anchorValue(bounds.z, anchor), 'held axial reference');
  const start = minus(held, anchor * length);
  return axialBounds(intent, part, start, plus(start, length));
}
export function partControls(intent, part, refs) {
  const bounds = sectionPartBounds(intent, part);
  return ['u', 'z'].flatMap(axis =>
    ['position', 'size'].map(kind => {
      const anchor = refs[axis];
      const value = bounds ? (kind === 'position' ? anchorValue(bounds[axis], anchor) : sub(bounds[axis][1], bounds[axis][0])) : null;
      try {
        draftPart(intent, { part, axis, kind, anchor, value: value ?? 1 });
        return { axis, kind, anchor, value, enabled: true };
      } catch (error) {
        return { axis, kind, anchor, value, enabled: false, reason: error instanceof Error ? error.message : 'Unavailable edit.' };
      }
    }),
  );
}
export function editPart(intent, edit) {
  if (!Number.isFinite(edit.value)) return refuse('Enter a finite measurement.');
  if (![0, 0.5, 1].includes(edit.anchor)) return refuse('Invalid reference anchor.');
  if (edit.kind === 'size' && edit.value <= 0) return refuse('Size must be positive.');
  return attempt(() => {
    const before = sectionPartBounds(intent, edit.part)?.[edit.axis];
    const next = draftPart(intent, edit);
    const checked = accept(next);
    if (!checked.ok) return checked;
    const after = sectionPartBounds(next, edit.part)?.[edit.axis];
    if (!after) return refuse('The requested part has no physical bounds.');
    const actual = edit.kind === 'position' ? anchorValue(after, edit.anchor) : sub(after[1], after[0]);
    if (actual !== edit.value) return refuse('The requested measurement cannot be represented exactly.');
    if (edit.kind === 'size' && before && anchorValue(before, edit.anchor) !== anchorValue(after, edit.anchor)) return refuse('Resizing would move the held reference.');
    const previous = before ? (edit.kind === 'position' ? anchorValue(before, edit.anchor) : sub(before[1], before[0])) : null;
    return previous === edit.value ? accept(intent) : checked;
  });
}
export function editDimension(intent, field, value) {
  if (!Number.isFinite(value)) return refuse('Enter a finite measurement.');
  return attempt(() => {
    if (!Object.hasOwn(resolveProfile(intent).section.dimensions, field)) return refuse('This dimension is absent from the construction.');
    if (field === 'b') {
      if (intent.recipe === 'P6_STEP') {
        const result = editStepBackInset(intent, value);
        return result.ok ? accept(result.intent) : result;
      }
      const next = 'width' in intent ? editSlotBack(intent, value) : 'h' in intent ? editHoodBack(intent, value) : 'H_c' in intent ? editCapDistance(intent, 'b', value) : intent.recipe === 'P01' || intent.recipe === 'P3' ? editShellBack(intent, value) : null;
      return next ? accept(next) : refuse('Resolve the rear seat; back fit must be nonnegative.');
    }
    if ('radial' in intent && (field === 'r' || field === 'g')) return accept(withDriver(intent, 'radial', field, value));
    if (intent.recipe === 'P6_STEP' && (field === 'h_l' || field === 'd')) return accept(withDriver(intent, 'axial', field, value));
    if ('width' in intent && (field === 'w' || field === 'c_g')) return accept(withDriver(intent, 'width', field, value));
    if (field === 'r' && intent.recipe === 'P5') {
      const next = editCapDistance(intent, 'r', value);
      return next ? accept(next) : refuse('Resolve the supplier seat; fit must be nonnegative.');
    }
    if (field === 'r' && (intent.recipe === 'P9_INNER' || intent.recipe === 'P9_OUTER')) return accept(bodyOutside(intent, value));
    if (field === 'H_m') return editPart(intent, { part: 'body', axis: 'z', kind: 'size', anchor: 0, value });
    if (field === 'H_a' && intent.recipe === 'P8') return editPart(intent, { part: 'hood', axis: 'z', kind: 'size', anchor: 0, value });
    if (field === 'wall_plane') return accept(wallPosition(intent, value));
    if (field === 'overall_depth' && 'H_c' in intent) return accept(withFields(intent, { D: minus(value, measured(intent, intent.recipe === 'P4' ? 't_c' : 'p_z')) }));
    if (field === 'cap_body_gap' && intent.recipe === 'P4') return accept(withFields(intent, { r: minus(value, measured(intent, 'c_p')) }));
    if ('width' in intent) {
      if (field === 'e') return accept(withFields(intent, { c_z: minus(measured(intent, 'd'), value) }));
      if (field === 'skin') return accept(withFields(intent, { d: minus(measured(intent, 'T_f'), value) }));
      if (field === 'a' || field === 'a_inner') {
        const s = coordinates(intent);
        const width = requireNumber(sub(s['front.inner'], s['front.outer']), 'slot width');
        return accept(withDriver(intent, 'radial', 'g', field === 'a' ? plus(value, width / 2) : minus(value, width / 2)));
      }
    }
    if (Object.hasOwn(intent, field)) {
      const current = Reflect.get(intent, field);
      if (typeof current === 'number' || current === null) return accept(withFields(intent, { [field]: value }));
    }
    return refuse('This following dimension has no supported inverse.');
  });
}
export function snapMm(value, increment) {
  if (!Number.isFinite(value) || !Number.isFinite(increment) || increment <= 0) return value;
  const steps = Math.round(value / increment);
  if (!Number.isSafeInteger(steps)) return value;
  const [mantissa, exponent = '0'] = String(increment).split('e');
  const [whole, fraction = ''] = mantissa.split('.');
  const coefficient = BigInt(whole + fraction) * BigInt(steps);
  const snapped = Number(`${coefficient}e${Number(exponent) - fraction.length}`);
  return Number.isFinite(snapped) ? (Object.is(snapped, -0) ? 0 : snapped) : value;
}

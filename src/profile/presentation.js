import metadata from './metadata.json' with { type: 'json' };
import { resolveProfile } from './resolveProfile.js';
import { starterJoint } from './starterJoint.js';
import { editDimension, sectionPartBounds } from './directEdit.js';
import { compatibleLighting } from './measurements.js';
import { sub } from './millimetres.js';

/** Presentation metadata is independent of the mathematical profile resolver. */
export const recipes = Object.freeze(metadata.recipes);

export const partMeta = Object.freeze(metadata.partMeta);

export const dimensionMeta = Object.freeze(metadata.dimensionMeta);

/** Get dimensions from resolved endpoints, without a second set of equations. */
export function sectionDimensions(intent) {
  const { section } = resolveProfile(intent);
  return Object.entries(section.dimensions).map(([id, [axis, from, to]]) => {
    const start = section.surfaces[from] ?? null;
    const end = section.surfaces[to] ?? null;
    const value = sub(end, start);
    const group = ['radial', 'axial', 'width'].find(key => {
      const by = intent[key]?.by;
      return by && (key === 'radial' ? ['r', 'g'] : key === 'axial' ? ['h_l', 'd'] : ['c_g', 'w']).includes(id);
    });
    const driving = group ? intent[group].by === id : Object.hasOwn(intent, id);
    const probe = value === null ? null : editDimension(intent, id, value);
    return {
      id,
      axis,
      from,
      to,
      start,
      end,
      value,
      ...dimensionMeta[id],
      name: dimensionMeta[id]?.name ?? id,
      driving,
      driverGroup: group ?? null,
      editable: probe === null || probe.ok,
      reason: probe && !probe.ok ? probe.reason : null,
      parts: Object.entries(section.parts)
        .filter(([, surfaces]) => surfaces.includes(from) || surfaces.includes(to))
        .map(([part]) => part),
    };
  });
}

const rectangle = (x0, x1, y0, y1) => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];
const finitePoints = points => points.every(p => p.every(Number.isFinite));

/**
 * True-scale section polygons. The finite interior crop is display-only, never
 * a manufactured sheet edge. Unresolved geometry remains explicitly symbolic.
 */
export function sectionEntities(intent, { cropMm = 40 } = {}) {
  const { section, status } = resolveProfile(intent);
  const s = section.surfaces;
  const crop = Math.max(
    cropMm,
    ...Object.entries(s)
      .filter(([id, value]) => Number.isFinite(value) && /\.(cut|edge|outer|inner|centre|shoulder|aperture)$/.test(id))
      .map(([, value]) => value + 12),
  );
  return Object.keys(section.parts).map(part => {
    const bounds = sectionPartBounds(intent, part);
    let points = [];
    let lines = [];
    let cropped = false;
    let reference = false;
    if (part === 'front') {
      cropped = true;
      const top = s['front.visible'], rear = s['front.rear'];
      points = rectangle(0, crop, top, rear);
      if (intent.recipe === 'P6_STEP') {
        const shoulder = s['front.shoulder'], floor = s['front.floor'];
        points = [
          [0, top],
          [crop, top],
          [crop, rear],
          [shoulder, rear],
          [shoulder, floor],
          [0, floor],
        ];
      } else if (intent.recipe.startsWith('P6_SLOT')) {
        const outer = s['front.outer'], inner = s['front.inner'], floor = s['front.floor'];
        points = [
          [0, top],
          [crop, top],
          [crop, rear],
          [inner, rear],
          [inner, floor],
          [outer, floor],
          [outer, rear],
          [0, rear],
        ];
      }
    } else if (part === 'back') {
      cropped = true;
      points = rectangle(s['back.edge'], crop, s['back.front'], s['back.rear']);
    } else if (part === 'wall') {
      reference = true;
      lines = [
        [
          [-8, s['wall.plane']],
          [crop, s['wall.plane']],
        ],
      ];
    } else if (part === 'trim') {
      reference = true;
      // Only measured extents are shown: a purchased trim shape is unknown.
      lines = [
        [
          [s['cap.outer'], s['cap.front']],
          [s['cap.aperture'], s['cap.front']],
        ],
        [
          [s['cap.inner'], s['cap.front']],
          [s['cap.inner'], s['cap.end']],
        ],
      ];
    } else if (bounds) {
      points = rectangle(...bounds.u, ...bounds.z);
    }
    const resolved = finitePoints(points) && lines.every(finitePoints);
    return { id: part, part, ...partMeta[part], surfaces: section.parts[part], bounds, points: resolved ? points : [], lines: resolved ? lines : [], cropMm: crop, cropped, reference, unresolved: !resolved, status, exportable: false };
  });
}

/** Explicit profile replacement: keep compatible measurements and datum only. */
export function switchProfile(previous, recipe) {
  if (!recipes.some(item => item.id === recipe)) throw Error('Unknown construction profile.');
  if (!isCurrentJoint(previous)) return starterJoint(recipe);
  let next = starterJoint(recipe, previous.T_f);
  for (const key of ['T_b', 'D', 'c_b', 't_m', 'h', 't_a', 'c_n', 'H_a', 'L_o']) {
    if (Object.hasOwn(previous, key) && Object.hasOwn(next, key)) next[key] = previous[key];
  }
  const previousSurfaces = resolveProfile(previous).section.surfaces;
  if (Object.hasOwn(previousSurfaces, 'body.outer') && Number.isFinite(previousSurfaces['body.outer'])) {
    if ('radial' in next) next.radial = { by: 'r', mm: previousSurfaces['body.outer'] };
    else if (Object.hasOwn(next, 'r')) next.r = previousSurfaces['body.outer'];
  }
  if (previous.lighting === 'FRONT_PLUS_HALO' && compatibleLighting(recipe)) {
    next.lighting = previous.lighting;
    next.S = previous.S;
  }
  return next;
}

/** Strict current-intent input boundary. Missing drafts can be retained explicitly. */
export function parseJoint(value, { allowUnresolved = false, allowFuture = false } = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || typeof value.recipe !== 'string' || !value.recipe.trim() || !Number.isSafeInteger(value.revision) || value.revision < 1) {
    throw Error('Invalid joint header.');
  }
  if (value.revision !== 1 || !recipes.some(item => item.id === value.recipe)) {
    if (allowFuture) return structuredClone(value);
    throw Error('This construction revision is not supported. The original record must be retained.');
  }
  const shape = starterJoint(value.recipe);
  if (value.lighting === 'FRONT_PLUS_HALO' && compatibleLighting(value.recipe)) {
    shape.lighting = value.lighting;
    shape.S = null;
  }
  const measured = n => (allowUnresolved && n === null) || (typeof n === 'number' && Number.isFinite(n));
  const keys = Object.keys(shape);
  if (Object.keys(value).length !== keys.length) throw Error('Unexpected or missing joint fields.');
  for (const key of keys) {
    if (!Object.hasOwn(value, key)) throw Error(`Missing joint field: ${key}.`);
    if (key === 'recipe' || key === 'revision') continue;
    if (key === 'lighting') {
      if (value[key] !== 'FRONT_PLUS_HALO') throw Error('Invalid joint lighting.');
      continue;
    }
    if (['radial', 'axial', 'width'].includes(key)) {
      const v = value[key];
      const options = key === 'radial' ? ['r', 'g'] : key === 'axial' ? ['h_l', 'd'] : ['c_g', 'w'];
      if (!v || typeof v !== 'object' || Array.isArray(v) || Object.keys(v).length !== 2 || !options.includes(v.by) || !measured(v.mm)) throw Error(`Invalid ${key} driver.`);
    } else if (!measured(value[key])) throw Error(`Invalid measurement: ${key}.`);
  }
  const resolved = resolveProfile(value);
  if (resolved.status === 'invalid' || (!allowUnresolved && !resolved.candidate)) {
    const issue = resolved.issues[0];
    throw Error(issue ? `${issue.field}: ${issue.rule}` : 'Invalid measured joint.');
  }
  return structuredClone(value);
}

export function isCurrentJoint(value) {
  return value?.revision === 1 && recipes.some(item => item.id === value.recipe);
}

/** Old-file-compatible validation: future revisions stay opaque and unchanged. */
export function validateJoint(value) {
  parseJoint(value, { allowFuture: true });
}

export const jointProductionBlock = 'Joint production blocked: no trusted process qualification. Editable measurements and reference names are not manufacturing authority. Only NONCUT inspection is available.';

import { generateCentres as generateOriginal } from './generateCentres.js';
import { pointGuide, clearChord } from './pointGuide.js';
import { emptyLayout, validateLayout, effectiveMarkSize, contains, bounds } from './pointLayout.js';
import { centreDistances } from './centreDistances.js';
import { createUUID } from './uuid.js';
export { PRODUCTS } from './products.js';
export { createLightingIntent } from './intent.js';
export { assessPower, defaultSource } from './power.js';
export { createUUID, effectiveMarkSize, bounds };
export * from './retained.js';
export * from './workerClient.js';

export const createPointLayout = emptyLayout;
export const validatePointLayout = validateLayout;
export const nearestCentreDistances = centreDistances;

/** Geometry uses radius; the frozen source algorithm calls the same quantity r. */
export function normalizeParts(parts) {
  if (!Array.isArray(parts)) throw new Error('No current backing geometry.');
  return parts.map(part => ({ ...part, id: part.componentId ?? part.id, bores: (part.bores ?? []).map(bore => ({ ...bore, r: bore.r ?? bore.radius })) }));
}

export function containsPoint(part, point) {
  return contains(normalizeParts([part])[0], point);
}

export function generateCentres(parts, pitch) {
  return generateOriginal(normalizeParts(parts), pitch);
}

export function buildWireGuide(parts, points) {
  return pointGuide(normalizeParts(parts), points);
}

/** Display/reference fit only. Native output performs an independent exact check. */
export function checkCentreFit(parts, layout, { fullGlyph = true } = {}) {
  validateLayout(layout);
  const normalized = normalizeParts(parts);
  const half = effectiveMarkSize(layout) / 2;
  const issues = [];
  const valid = [];
  for (const point of layout.points) {
    const matches = normalized.filter(part => part.id === point.partId);
    const part = matches[0];
    let reason = matches.length !== 1 ? 'The saved centre no longer has one current backing owner.' : null;
    if (!reason && !contains(part, point)) reason = 'The centre is outside the current backing material.';
    if (!reason && fullGlyph) {
      const axes = [
        [
          { x: point.x - half, y: point.y },
          { x: point.x + half, y: point.y },
        ],
        [
          { x: point.x, y: point.y - half },
          { x: point.x, y: point.y + half },
        ],
      ];
      if (axes.some(([a, b]) => !contains(part, a) || !contains(part, b) || !clearChord(part, a, b))) {
        reason = 'A complete centre mark touches a boundary or aperture. Move this centre or reduce mark size.';
      }
    }
    if (reason) issues.push({ id: point.id, centreId: point.id, partId: point.partId, reason, repairKind: 'led-centre' });
    else valid.push(point);
  }
  return { ok: issues.length === 0, issues, valid, invalid: issues.length, approximate: true };
}

export function addCentre(layout, parts, point) {
  validateLayout(layout);
  if (layout.points.length >= 2000) throw new Error('Too many centres. Remove one before adding another.');
  const part = normalizeParts(parts).find(candidate => contains(candidate, point));
  if (!part) throw new Error('Place the centre inside backing material.');
  const centre = { id: createUUID(), partId: part.id, x: point.x, y: point.y };
  const next = { ...layout, points: [...layout.points, centre] };
  validateLayout(next);
  return { layout: next, centre };
}

export function moveCentre(layout, parts, id, point) {
  validateLayout(layout);
  const centre = layout.points.find(candidate => candidate.id === id);
  if (!centre) throw new Error('The selected centre no longer exists.');
  const part = normalizeParts(parts).find(candidate => candidate.id === centre.partId);
  if (!part || !contains(part, point)) throw new Error('Keep the centre inside its original backing part.');
  const next = { ...layout, points: layout.points.map(candidate => (candidate.id === id ? { ...candidate, x: point.x, y: point.y } : candidate)) };
  validateLayout(next);
  return next;
}

export function centreEntities(layout, { standalone = false, guide = null } = {}) {
  validateLayout(layout);
  const entities = [];
  const h = effectiveMarkSize(layout) / 2;
  for (const p of layout.points) {
    if (standalone) entities.push({ type: 'POINT', layer: 'LED_CENTRES_NONCUT', x: p.x, y: -p.y });
    else {
      entities.push({ type: 'LINE', layer: 'LED_CENTRES_NONCUT', start: { x: p.x - h, y: -p.y }, end: { x: p.x + h, y: -p.y } });
      entities.push({ type: 'LINE', layer: 'LED_CENTRES_NONCUT', start: { x: p.x, y: -(p.y - h) }, end: { x: p.x, y: -(p.y + h) } });
    }
  }
  if (standalone && layout.guide)
    for (const run of guide?.runs ?? []) {
      for (let i = 1; i < run.points.length; i++) {
        const a = run.points[i - 1], b = run.points[i];
        entities.push({ type: 'LINE', layer: 'WIRE_GUIDE_NONCUT', start: { x: a.x, y: -a.y }, end: { x: b.x, y: -b.y } });
      }
    }
  return entities;
}

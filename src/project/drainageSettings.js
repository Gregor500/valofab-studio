// Original Valofab manufacturing contracts and predicates; current geometry is injected.

import { authoredFields, authoredList, authoredId, authoredText, authoredNumber } from './installationSettings.js';
import { stripConfirmations } from './editorTransforms.js';
/** Pose origin is the centre of the boundary opening. Local +X is width;
 * local +Y is depth into material, rotated CCW by angleDeg in INNER world mm.
 * Target is the finished backing BEFORE drainage, never a post-notch ID.
 * Persistence is draft intent, not geometry admission or cutting permission. */

export const MAX_DRAINAGE_CUTOUTS = 32;
export const createBackingDrainageSettings = () => ({ enabled: false, installationDownDeg: null, cutouts: [] });
export function validateBackingDrainageSettings(v) {
  const circular = !!v && typeof v === 'object' && Object.hasOwn(v, 'circularDiameterMm');
  authoredFields(v, ['enabled', 'installationDownDeg', 'cutouts', ...(circular ? ['circularDiameterMm'] : [])]);
  if (circular) authoredNumber(v.circularDiameterMm, Number.MIN_VALUE, 2000);
  if (typeof v.enabled !== 'boolean') throw new Error('Invalid drainage enabled flag.');
  authoredNumber(v.installationDownDeg, 0, 360);
  authoredList(v.cutouts, MAX_DRAINAGE_CUTOUTS);
  const ids = new Set();
  for (const c of v.cutouts) {
    authoredFields(c, ['id', 'preDrainageComponentId', 'x', 'y', 'angleDeg', 'widthMm', 'depthMm', 'shape', 'confirmationDigest']);
    authoredId(c.id, ids);
    authoredText(c.preDrainageComponentId);
    authoredNumber(c.x);
    authoredNumber(c.y);
    authoredNumber(c.angleDeg, -360, 360);
    authoredNumber(c.widthMm, Number.MIN_VALUE);
    authoredNumber(c.depthMm, Number.MIN_VALUE);
    if (c.shape !== 'rectangular-edge-notch' && !(circular && c.shape === 'circular-edge-notch')) throw new Error('Unsupported drainage shape.');
    if (c.confirmationDigest !== null) authoredText(c.confirmationDigest, 256, true);
  }
}
/** Confirmation is metadata, never production geometry or solver input. */
export function drainageGeometrySettings(settings = createBackingDrainageSettings()) {
  return stripConfirmations(settings, 'cutouts');
}

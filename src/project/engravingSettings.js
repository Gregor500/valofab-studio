// Original Valofab portable contract; unknown values remain editable drafts.
/** Saved per-mode manufacturing opt-in; reference FRONT/BACK never changes this face. */

export const createLedEngravingSettings = () => ({ enabled: false, face: 'inner-mounting', faceConfirmed: false });
export function validateLedEngravingSettings(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid LED engraving settings.');
  const v = value;
  if (Object.keys(v).length !== 3 || typeof v.enabled !== 'boolean' || v.face !== 'inner-mounting' || typeof v.faceConfirmed !== 'boolean') throw new Error('Invalid LED engraving settings.');
}

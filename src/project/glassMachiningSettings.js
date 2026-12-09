// Original Valofab portable contract; unknown values remain editable drafts.
export const GLASS_CONTRACT = 'through-profile-and-rebate-v1';

export function createGlassMachiningSettings(proposedDepth = 1) {
  return { contract: GLASS_CONTRACT, rebateDepthMm: proposedDepth, rebateFace: 'unresolved', confirmation: 'unconfirmed' };
}
export function validateGlassMachiningSettings(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid Glass machining settings.');
  const v = value;
  if (
    Object.keys(v).length !== 4 ||
    v.contract !== GLASS_CONTRACT ||
    typeof v.rebateDepthMm !== 'number' ||
    !Number.isFinite(v.rebateDepthMm) ||
    Math.abs(v.rebateDepthMm) > 1e7 ||
    typeof v.rebateFace !== 'string' ||
    !['unresolved', 'front', 'rear'].includes(v.rebateFace) ||
    typeof v.confirmation !== 'string' ||
    !['unconfirmed', 'confirmed'].includes(v.confirmation)
  )
    throw new Error('Invalid Glass machining settings.');
}

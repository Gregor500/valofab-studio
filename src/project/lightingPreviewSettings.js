// Original Valofab portable contract; unknown values remain editable drafts.

export function validateLightingPreviewSettings(v) {
  const p = v;
  if (
    !p ||
    typeof p !== 'object' ||
    Array.isArray(p) ||
    !['color,opticalGapMm,version,visible', 'color,opticalGapMm,radiusScale,version,visible'].includes(Object.keys(p).sort().join(',')) ||
    (p.radiusScale !== undefined && (typeof p.radiusScale !== 'number' || !Number.isFinite(p.radiusScale) || p.radiusScale <= 0)) ||
    (p.version !== 1 && p.version !== 2 && p.version !== 3) ||
    typeof p.visible !== 'boolean' ||
    typeof p.color !== 'string' ||
    !/^#[0-9a-fA-F]{6}$/.test(p.color) ||
    (p.opticalGapMm !== null && (typeof p.opticalGapMm !== 'number' || !Number.isFinite(p.opticalGapMm) || p.opticalGapMm <= 0 || (p.version === 1 && p.opticalGapMm > 1e6)))
  )
    throw new Error('Invalid lighting preview settings');
}

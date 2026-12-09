// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
const positive = n => Number.isFinite(n) && n > 0;
export function resolveDensity(input) {
  if (!input.body || !Object.values(input.body).every(positive)) throw new Error('needs-body-data');
  const factor = input.factor ?? 1, qx = input.qx ?? 1, qy = input.qy ?? 1;
  if (![factor, qx, qy, input.nominalDepthMm].every(positive)) throw new Error('invalid-input');
  let proxyMm = input.nominalDepthMm;
  let depthProxy = 'nominal-depth-proxy';
  if (input.opticalGapMm !== undefined) {
    proxyMm = input.opticalGapMm;
    depthProxy = 'measured-optical-gap';
  } else if (input.surfaceGapMm !== undefined) {
    proxyMm = input.surfaceGapMm - input.body.height;
    depthProxy = 'surface-minus-body-proxy';
  }
  if (!positive(proxyMm)) throw new Error('invalid-clear-gap');
  let alongMm = input.manual?.alongMm ?? (qx * proxyMm) / Math.sqrt(factor);
  let crossMm = input.manual?.crossMm ?? (qy * proxyMm) / Math.sqrt(factor);
  if (![alongMm, crossMm].every(positive)) throw new Error('invalid-input');
  let brightnessAreaM2 = null;
  if (input.brightness) {
    const b = input.brightness;
    if (!Object.values(b).every(positive) || b.transmission > 1 || b.utilization > 1) throw new Error('invalid-brightness-assumptions');
    brightnessAreaM2 = (b.fluxLm * b.transmission * b.utilization) / (Math.PI * b.targetCdM2);
    const scale = Math.min(1, Math.sqrt(brightnessAreaM2 / ((alongMm * crossMm) / 1e6)));
    alongMm *= scale;
    crossMm *= scale;
  }
  return {
    alongMm,
    crossMm,
    proxyMm,
    depthProxy,
    brightnessAreaM2,
    status: brightnessAreaM2 === null ? 'parameter-draft' : 'assumed-brightness-budget',
    warnings: ['unvalidated-transfer', 'optics-unreviewed', ...(Math.hypot(input.body.length, input.body.width) / proxyMm > 0.5 ? ['near-field-sensitive'] : []), ...(brightnessAreaM2 === null ? ['brightness-unassessed'] : ['ideal-Lambertian-mean-budget-only'])],
  };
}

// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
import { canonicalJSON } from '../digest.js';
import { METRIC_PRODUCTS, resolveDepthProduct } from './profiles.js';
import { METRIC_CATALOG_REVISION } from './chainPolicy.js';
export const ADAPTIVE_POLICY = 'metric-adaptive-v1';
export const PRODUCT_OVERRIDE_FIELDS = ['length', 'width', 'height', 'voltage', 'nominalW', 'nominalLm', 'beamAngleDeg', 'factoryPitchMm', 'singleFeedMax', 'bothEndFeedMax'];
export function createAdaptiveSettings(depth) {
  const r = resolveDepthProduct(depth);
  return {
    version: 3,
    policy: ADAPTIVE_POLICY,
    catalogRevision: METRIC_CATALOG_REVISION,
    product: structuredClone(r.status === 'selected' ? r.product : METRIC_PRODUCTS[0]),
    productChoice: { mode: 'auto' },
    target: { mode: 'auto' },
    edge: { mode: 'auto' },
    gap: { mode: 'auto' },
    defaultProvenance: 'software-preview-2mm-v1',
  };
}
const keys = (x, k) => Object.keys(x).length === k.length && k.every(n => Object.hasOwn(x, n));
const object = x => !!x && typeof x === 'object' && !Array.isArray(x);
function numberChoice(x, min) {
  return object(x) && (x.mode === 'auto' ? keys(x, ['mode']) : x.mode === 'value' && keys(x, ['mode', 'mm']) && typeof x.mm === 'number' && Number.isFinite(x.mm) && x.mm >= min && x.mm <= 2000);
}
export function validateAdaptiveSettings(x) {
  if (
    !object(x) ||
    !keys(x, [...(Object.hasOwn(x, 'productOverrides') ? ['productOverrides'] : []), ...(Object.hasOwn(x, 'manualLayout') ? ['manualLayout'] : []), 'version', 'policy', 'catalogRevision', 'product', 'productChoice', 'target', 'edge', 'gap', 'defaultProvenance']) ||
    (Object.hasOwn(x, 'manualLayout') && typeof x.manualLayout !== 'boolean') ||
    x.version !== 3 ||
    x.policy !== ADAPTIVE_POLICY ||
    x.catalogRevision !== METRIC_CATALOG_REVISION ||
    x.defaultProvenance !== 'software-preview-2mm-v1'
  )
    return false;
  if (Object.hasOwn(x, 'productOverrides')) {
    if (!object(x.productOverrides)) return false;
    for (const [key, value] of Object.entries(x.productOverrides)) {
      if (!PRODUCT_OVERRIDE_FIELDS.includes(key) || typeof value !== 'number' || !Number.isFinite(value) || value < 0.00001 || value > 1000000 || (key === 'beamAngleDeg' && (value < 1 || value > 179)) || (['singleFeedMax', 'bothEndFeedMax'].includes(key) && !Number.isInteger(value))) return false;
    }
  }
  const p = x.productChoice;
  if (!object(p) || !(p.mode === 'auto' ? keys(p, ['mode']) : p.mode === 'value' && keys(p, ['mode', 'id']) && (p.id === 'TN1' || p.id === 'TN3'))) return false;
  const original = METRIC_PRODUCTS.find(p => object(x.product) && p.id === x.product.id);
  if (!original) return false;
  try {
    if (canonicalJSON(x.product) !== canonicalJSON(original)) return false;
  } catch {
    return false;
  }
  return numberChoice(x.target, 1) && numberChoice(x.edge, 0) && numberChoice(x.gap, 0);
}
export function resolveAdaptiveSettings(settings, depth) {
  if (!validateAdaptiveSettings(settings)) return { status: 'needs-data', issue: 'Invalid adaptive settings. Previous layout retained.' };
  const resolved = settings.productChoice.mode === 'auto' ? resolveDepthProduct(depth) : { status: 'selected', product: METRIC_PRODUCTS.find(p => p.id === settings.productChoice.id) };
  if (resolved.status !== 'selected') return resolved;
  const baseProduct = resolved.product,
    overrides = settings.productOverrides ?? {},
    product = effectiveAdaptiveProduct(settings, baseProduct),
    notes = ['Preferred path target is a software heuristic, not minimum centre spacing or certified cable reach.', 'Auto body edge/gap 2 mm are provisional software preview defaults, not manufacturer facts.'];
  if (settings.productChoice.mode === 'value' && (depth < product.guide.minDepthMm || depth > product.guide.maxDepthMm)) notes.push('Explicit product outside manufacturer recommended depth; optical suitability unverified.');
  if (Object.keys(overrides).length) notes.push('User product overrides are unverified and do not alter manufacturer catalog facts.');
  return { status: 'selected', product, baseProduct, targetMm: settings.target.mode === 'value' ? settings.target.mm : product.factoryPitchMm, edgeMm: settings.edge.mode === 'value' ? settings.edge.mm : 2, gapMm: settings.gap.mode === 'value' ? settings.gap.mm : 2, notes };
}
export function effectiveAdaptiveProduct(settings, baseProduct = settings.product) {
  const overrides = settings.productOverrides ?? {};
  return {
    ...structuredClone(baseProduct),
    body: { length: overrides.length ?? baseProduct.body.length, width: overrides.width ?? baseProduct.body.width, height: overrides.height ?? baseProduct.body.height },
    ...Object.fromEntries(Object.entries(overrides).filter(([key]) => !['length', 'width', 'height'].includes(key))),
    overrides: Object.keys(overrides).map(key => 'USER OVERRIDE: ' + key),
  };
}

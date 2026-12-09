// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
import catalog from '../catalog.json' with { type: 'json' };
import { validateAdaptiveSettings } from './adaptiveSettings.js';
import { canonicalJSON } from '../digest.js';
import { METRIC_CATALOG_REVISION } from './chainPolicy.js';
function deepFreeze(value) {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}
export const METRIC_PRODUCTS = deepFreeze(catalog.metricProducts);
const object = x => !!x && typeof x === 'object' && !Array.isArray(x);
const keys = (x, names) => Object.keys(x).length === names.length && names.every(n => Object.hasOwn(x, n));
const positive = x => typeof x === 'number' && Number.isFinite(x) && x > 0;
const nullablePositive = x => x === null || positive(x);
const string = x => typeof x === 'string' && x.trim().length > 0;
const strings = x => Array.isArray(x) && x.every(string);
const fields = ['id', 'revision', 'name', 'body', 'voltage', 'nominalW', 'nominalLm', 'beamAngleDeg', 'factoryPitchMm', 'guide', 'singleFeedMax', 'bothEndFeedMax', 'sources', 'overrides'];
export function validateMetricProduct(value) {
  if (!object(value) || !keys(value, fields)) return false;
  if (![value.id, value.revision, value.name].every(string)) return false;
  if (!object(value.body) || !keys(value.body, ['length', 'width', 'height']) || !Object.values(value.body).every(positive)) return false;
  if (!positive(value.voltage) || !positive(value.nominalW)) return false;
  if (![value.nominalLm, value.factoryPitchMm].every(nullablePositive)) return false;
  if (value.beamAngleDeg !== null && (!positive(value.beamAngleDeg) || value.beamAngleDeg > 180)) return false;
  if (![value.singleFeedMax, value.bothEndFeedMax].every(x => x === null || (positive(x) && Number.isSafeInteger(x)))) return false;
  if (
    !strings(value.sources) ||
    !value.sources.length ||
    !value.sources.every(s => {
      try {
        const u = new URL(s);
        return u.protocol === 'https:' || u.protocol === 'http:';
      } catch {
        return false;
      }
    })
  )
    return false;
  if (!strings(value.overrides) || new Set(value.overrides).size !== value.overrides.length) return false;
  const g = value.guide;
  if (!object(g) || !positive(g.minDepthMm) || !positive(g.maxDepthMm) || g.minDepthMm > g.maxDepthMm) return false;
  if (g.kind === 'ratio') {
    if (!keys(g, ['kind', 'minDepthMm', 'maxDepthMm', 'ratio']) || !positive(g.ratio) || !Number.isFinite(g.ratio * g.maxDepthMm)) return false;
  } else if (g.kind === 'table') {
    if (!keys(g, ['kind', 'minDepthMm', 'maxDepthMm', 'rows']) || !Array.isArray(g.rows) || !g.rows.length) return false;
    let previous = -Infinity;
    for (const row of g.rows) {
      if (!object(row) || !keys(row, ['depthMm', 'pitchMm']) || !positive(row.depthMm) || !positive(row.pitchMm) || row.depthMm <= previous || row.depthMm < g.minDepthMm || row.depthMm > g.maxDepthMm) return false;
      previous = row.depthMm;
    }
    if (g.rows[0].depthMm !== g.minDepthMm || g.rows[g.rows.length - 1].depthMm !== g.maxDepthMm) return false;
  } else return false;
  const original = METRIC_PRODUCTS.find(p => p.id === value.id);
  if (original) {
    const paths = ['body.length', 'body.width', 'body.height', 'voltage', 'nominalW', 'nominalLm', 'beamAngleDeg', 'factoryPitchMm', 'guide.kind', 'guide.minDepthMm', 'guide.maxDepthMm', 'guide.ratio', 'guide.rows', 'singleFeedMax', 'bothEndFeedMax'];
    for (const path of paths) {
      const get = v =>
        path.split('.').reduce((a, k) => {
          if (!a || typeof a !== 'object') throw new Error('Invalid product field path');
          return a[k];
        }, v);
      if (canonicalJSON(get(value) ?? null) !== canonicalJSON(get(original) ?? null) && !value.overrides.some(p => p === path || path.startsWith(p + '.'))) return false;
    }
    const sources = value.sources;
    if (!original.sources.every(s => sources.includes(s))) return false;
    if (value.overrides.length && value.revision === original.revision) return false;
  }
  return true;
}
export function validateMetricSettings(value) {
  if (object(value) && value.version === 3) return validateAdaptiveSettings(value);
  if (object(value) && value.version === 2)
    return (
      keys(value, ['version', 'selection', 'catalogRevision', 'product']) &&
      value.selection === 'job-depth' &&
      value.catalogRevision === METRIC_CATALOG_REVISION &&
      validateMetricProduct(value.product) &&
      value.product.overrides.length === 0 &&
      METRIC_PRODUCTS.some(p => canonicalJSON(p) === canonicalJSON(value.product))
    );
  return object(value) && keys(value, ['version', 'product', 'depthMm', 'depthConfirmed']) && value.version === 1 && validateMetricProduct(value.product) && nullablePositive(value.depthMm) && typeof value.depthConfirmed === 'boolean' && !(value.depthConfirmed && value.depthMm === null);
}

export const DEPTH_RECOMMENDATIONS = deepFreeze([
  { id: 'TN1', min: 30, max: 60, optimalMin: 40, optimalMax: 50, priority: 0, source: METRIC_PRODUCTS[0].sources[1] },
  { id: 'TN3', min: 80, max: 120, optimalMin: 80, optimalMax: 120, priority: 1, source: METRIC_PRODUCTS[1].sources[2] },
]);
export function resolveDepthProduct(depth, catalogRevision = METRIC_CATALOG_REVISION, recommendations = DEPTH_RECOMMENDATIONS) {
  const issue = 'No supported LED for ' + (Number.isFinite(depth) ? depth + ' mm' : 'unknown') + ' depth (TN1: 30–60; TN3: 80–120 mm).';
  if (catalogRevision !== METRIC_CATALOG_REVISION || !Number.isFinite(depth) || depth <= 0) return { status: 'needs-data', issue };
  const choices = recommendations.filter(r => depth >= r.min && depth <= r.max).sort((a, b) => Number(depth >= b.optimalMin && depth <= b.optimalMax) - Number(depth >= a.optimalMin && depth <= a.optimalMax) || a.priority - b.priority || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const recommendation = choices[0], product = METRIC_PRODUCTS.find(p => p.id === recommendation?.id);
  if (!product || !product.factoryPitchMm) return { status: 'needs-data', issue };
  return { status: 'selected', product, centreDistanceMm: product.factoryPitchMm, recommendation };
}

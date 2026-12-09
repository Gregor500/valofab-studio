// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
import { createAdaptiveSettings } from './adaptiveSettings.js';
import { createLightingIntent } from '../intent.js';
import { METRIC_PRODUCTS, resolveDepthProduct } from './profiles.js';
import { METRIC_CATALOG_REVISION } from './chainPolicy.js';
export function metricProductSnapshot(p) {
  return {
    id: p.id,
    version: p.revision,
    name: p.name,
    body: { ...p.body },
    voltage: p.voltage,
    nominalW: p.nominalW,
    nominalLm: p.nominalLm,
    beamAngleDeg: p.beamAngleDeg,
    factoryPitchMm: p.factoryPitchMm,
    factoryLinkMm: null,
    source: { url: p.sources[0], page: 'Manufacturer module-level guide; job overrides: ' + (p.overrides.join(', ') || 'none') },
  };
}
export function createMetricIntent(depthMm) {
  const resolved = resolveDepthProduct(depthMm), product = structuredClone(resolved.status === 'selected' ? resolved.product : METRIC_PRODUCTS[0]);
  return { ...createLightingIntent(), product: metricProductSnapshot(product), reserveMm: 0, gapMm: 0, metric: { version: 2, selection: 'job-depth', catalogRevision: METRIC_CATALOG_REVISION, product } };
}

export function createAdaptiveIntent(depthMm) {
  const metric = createAdaptiveSettings(depthMm);
  return { ...createLightingIntent(), product: metricProductSnapshot(metric.product), reserveMm: 0, gapMm: 0, metric };
}

export function restoreLegacyLighting(i) {
  if (!i.legacyArchive) throw new Error('No legacy layout archive.');
  return structuredClone(i.legacyArchive);
}

export function adaptiveReplacementIntent(old) {
  return old.metric?.version === 3 && !old.metric.manualLayout ? { ...old, modules: old.modules.map(m => ({ ...m, pinned: false })), strands: [] } : old;
}

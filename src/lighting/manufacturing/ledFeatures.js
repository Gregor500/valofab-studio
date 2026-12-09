// Original Valofab manufacturing contracts and predicates; current geometry is injected.
import { buildProductionGeometry } from './requiredPipeline.js';
import { backingComponentId, backingContourDigest } from '../../geometry/identity.js';

import { engineeringEditor } from '../../project/lightingLifecycle.js';
import { canonicalJSON, engineeringDigest } from '../digest.js';

import { rectangle } from '../geometry.js';

import { deriveBackingEntries } from '../../geometry/entries.js';
import { deriveLedApertures } from './ledApertures.js';
import { validateLedManufacturing, LED_FEATURE_MODULE_LIMIT } from '../../project/ledManufacturingSettings.js';
/** Shape only. Admission and runtime cutting permission are deliberately separate. */
export function deriveModuleMark(m) {
  const body = m.product.body;
  if (!body || !/^M[1-9][0-9]{0,8}$/.test(m.label) || ![m.x, m.y, m.angle, body.length, body.width].every(Number.isFinite) || body.length <= 0 || body.width <= 0) throw Error('invalid-module-body-or-label');
  const height = Math.min(3, (body.width - 2) / 2, (body.length - 2) / m.label.length);
  if (height < 1.5) throw Error('readable-label-does-not-fit');
  const width = m.label.length * height, radians = (m.angle * Math.PI) / 180, c = Math.cos(radians), s = Math.sin(radians);
  const point = (x, y) => ({ x: m.x + x * c - y * s, y: m.y + x * s + y * c });
  return { moduleId: m.id, label: m.label, componentId: m.componentId, footprint: rectangle({ ...m, key: m.seatKey }, body), tick: [point(body.length / 2 - 1, 0), point(Math.max(0, body.length / 2 - 4), 0)], text: { anchor: point(-width / 2, height / 2), angle: m.angle, height, width } };
}
function sourceDigest(document, mode, independent = false) {
  const e = document.editors[mode];
  const physical = Object.fromEntries(Object.entries(engineeringEditor(e)).filter(([key]) => !['ledManufacturing', 'ledEngraving', 'lighting'].includes(key)));
  const { acceptedDigest: _a, stockSideConfirmed: _s, unitsConfirmed: _u, ...lighting } = e.lighting;
  return engineeringDigest({ job: document.id, mode, unitBasis: document.unitBasis, physical, lighting: independent ? Object.fromEntries(Object.entries(lighting).filter(([key]) => key !== 'enabled')) : lighting });
}
export function canApplyLedManufacturing(document, mode) {
  const e = document.editors[mode];
  const independent = request => request?.cable && request.cableRequests?.some(entry => entry.kind === 'existing-manual-hole' || entry.activity === 'independent');
  return !!e.ledManufacturing && (e.lighting.enabled || independent(e.ledManufacturing.request) || independent(e.ledManufacturing.applied?.request) || (!!e.ledManufacturing.applied && e.ledManufacturing.request.cable && e.ledManufacturing.request.cableRequests?.length === 0));
}
export function prepareLedManufacturing(document, mode, pipeline) {
  const e = document.editors[mode], setting = e.ledManufacturing;
  if (!setting || !canApplyLedManufacturing(document, mode)) throw Error('Choose a saved LED layout first');
  validateLedManufacturing(setting);
  if (e.lighting.modules.length > LED_FEATURE_MODULE_LIMIT) throw Error('LED manufacturing capacity exceeded');
  const production = pipeline ?? buildProductionGeometry(document, mode);
  const targets = production.backing.map(part => ({ componentId: backingComponentId(production, part), contourDigest: backingContourDigest(part) }));
  if (targets.length > 128 || new Set(targets.map(t => t.componentId)).size !== targets.length) throw Error('Ambiguous or oversized backing membership');
  const products = new Map();
  const modules = e.lighting.modules.map(({ product, ...m }) => {
    const productKey = engineeringDigest(product);
    products.set(productKey, product);
    return { ...m, productKey };
  });
  const next = {
    version: 1,
    request: structuredClone(setting.request),
    applied: {
      policy: 'backing-led-features-v1',
      request: structuredClone(setting.request),
      sourceDigest: sourceDigest(document, mode),
      independentSourceDigest: sourceDigest(document, mode, true),
      modules: structuredClone(modules),
      products: [...products].map(([key, product]) => ({ key, product: structuredClone(product) })),
      targets,
    },
  };
  validateLedManufacturing(next);
  // Construction failure cannot activate an older feature set.
  if (next.request.marks) appliedModules(next).forEach(deriveModuleMark);
  return canonicalJSON(next) === canonicalJSON(setting) ? setting : next;
}
export function appliedModules(settings) {
  const a = settings.applied;
  if (!a) return [];
  const products = new Map(a.products.map(p => [p.key, p.product]));
  return a.modules.map(({ productKey, ...m }) => ({ ...m, product: products.get(productKey) }));
}
export function inspectLedManufacturing(document, mode, pipeline, budget) {
  const e = document.editors[mode], settings = e.ledManufacturing;
  const marks = [], findings = [];
  if (!settings?.applied) return { status: 'unapplied', marks, findings, apertureCurrent: false, apertures: null };
  validateLedManufacturing(settings);
  const a = settings.applied;
  if (a.request.marks)
    marks.push(
      ...appliedModules(settings)
        .map(deriveModuleMark)
        .sort((a, b) => a.moduleId.localeCompare(b.moduleId)),
    );
  const operandsCurrent = canonicalJSON(a.request) === canonicalJSON(settings.request) && canonicalJSON(appliedModules(settings)) === canonicalJSON(e.lighting.modules);
  let current = operandsCurrent && a.sourceDigest === sourceDigest(document, mode);
  let apertureCurrent = operandsCurrent && (current || a.independentSourceDigest === sourceDigest(document, mode, true));
  let apertures = null;
  try {
    const p = pipeline ?? buildProductionGeometry(document, mode);
    const targetsCurrent = canonicalJSON(a.targets) === canonicalJSON(p.backing.map(part => ({ componentId: backingComponentId(p, part), contourDigest: backingContourDigest(part) })));
    current &&= targetsCurrent;
    apertureCurrent &&= targetsCurrent;
    apertures = deriveLedApertures(document, mode, a.request, appliedModules(settings), p, deriveBackingEntries(document, mode, p), budget);
    findings.push(...apertures.findings);
    findings.sort((x, y) => (x.family === y.family ? x.sourceId.localeCompare(y.sourceId) : x.family === 'mounting' ? -1 : 1));
  } catch {
    current = false;
    apertureCurrent = false;
  }
  const freeze = value => {
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return;
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  };
  freeze(marks);
  freeze(findings);
  freeze(apertures);
  return { status: !e.lighting.enabled ? 'suspended' : current ? 'current' : 'stale', marks, findings, apertureCurrent, apertures };
}

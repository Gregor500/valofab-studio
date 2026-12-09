// Original Valofab manufacturing contracts and predicates; current geometry is injected.

import { validateProduct } from '../lighting/validateIntent.js';
import { canonicalJSON, engineeringDigest } from '../lighting/digest.js';
import { validateLedApertureRequestFields } from './ledApertureSettings.js';

export const LED_FEATURE_MODULE_LIMIT = 2048;
function fields(v, keys) {
  if (!v || typeof v !== 'object' || Array.isArray(v) || Object.keys(v).length !== keys.length || keys.some(k => !Object.hasOwn(v, k))) throw Error('Invalid LED manufacturing fields');
}
function text(v) {
  if (typeof v !== 'string' || !v.length || v.length > 1000) throw Error('Invalid LED manufacturing identifier');
}
function request(v) {
  const withOmissions = !!v && typeof v === 'object' && Object.hasOwn(v, 'omissions');
  const apertureFields = ['cableRequests', 'mountingRecipes'].filter(key => !!v && typeof v === 'object' && Object.hasOwn(v, key));
  fields(v, ['marks', 'mounting', 'cable', ...(withOmissions ? ['omissions'] : []), ...apertureFields]);
  validateLedApertureRequestFields(v);
  if (['marks', 'mounting', 'cable'].some(k => typeof v[k] !== 'boolean')) throw Error('Invalid feature selection');
  if (withOmissions) {
    if (!Array.isArray(v.omissions) || v.omissions.length > 3) throw Error('Invalid feature omissions');
    const seen = new Set();
    for (const row of v.omissions) {
      fields(row, ['family', 'reason']);
      if (!['marks', 'mounting', 'cable'].includes(String(row.family)) || v[String(row.family)] !== false || seen.has(row.family) || typeof row.reason !== 'string' || !row.reason.trim() || row.reason.length > 500) throw Error('Invalid feature omission');
      seen.add(row.family);
    }
  }
}
export function validateLedManufacturing(v) {
  fields(v, ['version', 'request', 'applied']);
  if (v.version !== 1) throw Error('Unsupported LED manufacturing version');
  request(v.request);
  if (canonicalJSON(v.request).length > 2 * 1024 * 1024) throw Error('LED manufacturing operand capacity exceeded');
  if (v.applied === null) return;
  fields(v.applied, ['policy', 'request', 'sourceDigest', 'modules', 'products', 'targets', ...(v.applied && typeof v.applied === 'object' && Object.hasOwn(v.applied, 'independentSourceDigest') ? ['independentSourceDigest'] : [])]);
  const a = v.applied;
  if (a.policy !== 'backing-led-features-v1') throw Error('Unsupported feature policy');
  request(a.request);
  text(a.sourceDigest);
  if (Object.hasOwn(a, 'independentSourceDigest')) text(a.independentSourceDigest);
  for (const key of ['modules', 'products', 'targets']) if (!Array.isArray(a[key]) || a[key].length > LED_FEATURE_MODULE_LIMIT) throw Error('LED manufacturing capacity exceeded');
  const products = new Set(), modules = new Set(), seats = new Set(), labels = new Set(), targets = new Set();
  for (const p of a.products) {
    fields(p, ['key', 'product']);
    text(p.key);
    validateProduct(p.product);
    if (p.key !== engineeringDigest(p.product)) throw Error('Product snapshot digest mismatch');
    if (products.has(p.key)) throw Error('Duplicate product');
    products.add(p.key);
  }
  for (const t of a.targets) {
    fields(t, ['componentId', 'contourDigest']);
    text(t.componentId);
    text(t.contourDigest);
    if (targets.has(t.componentId)) throw Error('Duplicate target');
    targets.add(t.componentId);
  }
  for (const m of a.modules) {
    fields(m, ['id', 'label', 'seatKey', 'componentId', 'x', 'y', 'angle', 'rowAngle', 'pinned', 'productKey']);
    for (const k of ['id', 'label', 'seatKey', 'componentId', 'productKey']) text(m[k]);
    if (!/^M[1-9][0-9]{0,8}$/.test(m.label) || typeof m.pinned !== 'boolean') throw Error('Invalid applied module');
    for (const k of ['x', 'y', 'angle', 'rowAngle']) if (typeof m[k] !== 'number' || !Number.isFinite(m[k]) || Math.abs(m[k]) > (k === 'x' || k === 'y' ? 100000 : 360)) throw Error('Invalid applied pose');
    if (modules.has(m.id) || seats.has(m.seatKey) || labels.has(m.label) || !products.has(m.productKey) || !targets.has(m.componentId)) throw Error('Invalid applied membership');
    modules.add(m.id);
    seats.add(m.seatKey);
    labels.add(m.label);
  }
  if (a.targets.length > 128) throw Error('Backing target capacity exceeded');
  if (canonicalJSON(v).length > 2 * 1024 * 1024) throw Error('LED manufacturing operand capacity exceeded');
}

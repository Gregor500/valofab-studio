// Original Valofab manufacturing contracts and predicates; current geometry is injected.
import { authoredFields, authoredList, authoredId, authoredText, authoredNumber } from './installationSettings.js';

/** Operator values remain beside derived quantities, never overwrite them. */

export const MAX_SHOP_RECORDS = 128;
export const MAX_SHOP_COUNT = 1_000_000;
export const createShopSettings = () => ({ orderQuantity: null, materials: [], finishes: [], manualQuantities: [], packing: [] });
function choice(v, values) {
  if (typeof v !== 'string' || !values.includes(v)) throw new Error('Invalid shop choice.');
}
function optionalText(v) {
  if (v !== null) authoredText(v);
}
function count(v, min = 0) {
  authoredNumber(v, min, MAX_SHOP_COUNT);
  if (v !== null && !Number.isInteger(v)) throw new Error('Invalid shop count.');
}
export function validateShopSettings(v) {
  authoredFields(v, ['orderQuantity', 'materials', 'finishes', 'manualQuantities', 'packing']);
  count(v.orderQuantity, 1);
  const ids = new Set();
  for (const key of ['materials', 'finishes', 'manualQuantities', 'packing']) authoredList(v[key], MAX_SHOP_RECORDS);
  for (const m of v.materials) {
    authoredFields(m, ['id', 'componentId', 'role', 'material', 'thicknessMm']);
    authoredId(m.id, ids);
    authoredText(m.componentId);
    optionalText(m.material);
    authoredNumber(m.thicknessMm, Number.MIN_VALUE);
    choice(m.role, ['glass', 'backing', 'vinyl', 'rear-support', 'body']);
  }
  for (const f of v.finishes) {
    authoredFields(f, ['id', 'componentId', 'face', 'color', 'system', 'coats']);
    authoredId(f.id, ids);
    authoredText(f.componentId);
    optionalText(f.color);
    optionalText(f.system);
    count(f.coats, 1);
    choice(f.face, ['inner', 'outer', 'edge', 'all']);
  }
  for (const q of v.manualQuantities) {
    authoredFields(q, ['id', 'kind', 'label', 'value', 'unit', 'reason', 'sourceIds']);
    authoredId(q.id, ids);
    authoredText(q.label);
    authoredText(q.reason);
    authoredNumber(q.value, 0);
    choice(q.kind, ['driver', 'component', 'hook', 'fastener', 'cable', 'packing', 'other']);
    choice(q.unit, ['each', 'mm', 'mm2', 'g', 'ml']);
    if (q.unit === 'each') count(q.value);
    authoredList(q.sourceIds, MAX_SHOP_RECORDS);
    const refs = new Set();
    for (const id of q.sourceIds) {
      authoredText(id, 1024, true);
      if (refs.has(id)) throw new Error('Duplicate shop source ID.');
      refs.add(id);
    }
  }
  for (const p of v.packing) {
    authoredFields(p, ['id', 'label', 'parts', 'widthMm', 'heightMm', 'depthMm', 'protectionAllowanceMm', 'weightG', 'notes']);
    authoredId(p.id, ids);
    authoredText(p.label);
    authoredText(p.notes);
    for (const key of ['widthMm', 'heightMm', 'depthMm']) authoredNumber(p[key], Number.MIN_VALUE);
    authoredNumber(p.protectionAllowanceMm, 0);
    authoredNumber(p.weightG, 0);
    authoredList(p.parts, MAX_SHOP_RECORDS);
    const parts = new Set();
    for (const part of p.parts) {
      authoredFields(part, ['partId', 'count']);
      authoredText(part.partId, 1024, true);
      if (parts.has(part.partId)) throw new Error('Duplicate packing part.');
      parts.add(part.partId);
      count(part.count);
    }
  }
}

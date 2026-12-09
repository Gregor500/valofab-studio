// Manufacturer catalogue snapshots; null remains unknown.
import catalog from './catalog.json' with { type: 'json' };
export const PRODUCTS = Object.freeze(catalog.products.map(p => Object.freeze({ ...p, body: p.body ? Object.freeze(p.body) : null, source: Object.freeze(p.source) })));

export function cloneProduct(parent, id, patch, reasons = {}) {
  if (!id || id === parent.id) throw new Error('custom-product-id-required');
  const { parentSnapshot: _oldParent, ...parentSnapshot } = structuredClone(parent);
  const root = parent.sourceSnapshot ?? parent;
  const { parentSnapshot: _parent, sourceSnapshot: _root, parent: _identity, changes: _changes, changeReasons: _reasons, ...sourceSnapshot } = structuredClone(root);
  return {
    ...structuredClone(parent),
    ...structuredClone(patch),
    id,
    version: 'custom-1',
    parent: { id: parent.id, version: parent.version },
    parentSnapshot,
    sourceSnapshot,
    changes: [.../* @__PURE__ */ new Set([...(parent.changes ?? []), ...Object.keys(patch)])],
    changeReasons: { ...(parent.changeReasons ?? {}), ...Object.fromEntries(Object.keys(patch).map(k => [k, reasons[k] ?? 'Reason not supplied; workshop edit remains unreviewed.'])) },
  };
}

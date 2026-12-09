// Runtime mathematics and guards retained from Valofab 9e3c7408; type-only declarations removed.
import { canonicalJSON, engineeringDigest } from '../digest.js';
import { validateNative } from './model.js';
import { verifyBulgeLocus } from './verification.js';
function decompositionSize(n) {
  if (!Array.isArray(n.spans) || n.spans.length > 256) throw new Error('Native decomposition exceeds its support budget.');
  let count = 0;
  for (const s of n.spans) {
    count += s.curve.kind === 'polyline' ? s.curve.vertices.length - (s.curve.closed ? 0 : 1) : 1;
    if (count > 256) throw new Error('Native decomposition exceeds its support budget.');
  }
  return count;
}
function verifyDecomposition(raw, partId, borderId, result) {
  const count = decompositionSize(raw);
  validateNative(raw);
  if (
    Object.keys(result).sort().join(',') !== 'borderId,children,contour,partId,sourceDigest' ||
    result.partId !== partId ||
    result.borderId !== borderId ||
    result.sourceDigest !== engineeringDigest({ partId, borderId, contour: raw }) ||
    !Array.isArray(result.children) ||
    result.children.length !== count ||
    result.contour.spans.length !== count ||
    result.contour.closed !== raw.closed ||
    decompositionSize(result.contour) !== count
  )
    throw new Error('Invalid native decomposition owner/digest/count.');
  validateNative(result.contour);
  let cursor = 0;
  const ids = /* @__PURE__ */ new Set();
  for (const source of raw.spans) {
    const c = source.curve;
    const size = c.kind === 'polyline' ? c.vertices.length - (c.closed ? 0 : 1) : 1;
    for (let j = 0; j < size; j++, cursor++) {
      const edge = c.kind === 'polyline' ? (source.reversed ? size - 1 - j : j) : null;
      const child = result.contour.spans[cursor], map = result.children[cursor];
      const id = edge === null ? source.id : `${source.id}:edge:${edge}`;
      if (ids.has(id) || canonicalJSON(map) !== canonicalJSON({ sourceSpanId: source.id, edgeIndex: edge, outputSpanId: id })) throw new Error('Invalid native decomposition child correspondence.');
      ids.add(id);
      if (edge === null) {
        if (canonicalJSON(child) !== canonicalJSON(source)) throw new Error('Native decomposition changed an untouched support.');
        continue;
      }
      if (c.kind !== 'polyline') throw new Error('Invalid native edge source.');
      const expected = { ...source, id, curve: child.curve, interval: [0, 1], fidelity: 'exact-derived', operations: [...source.operations, 'decompose-authored-polyline'] };
      if (canonicalJSON(child) !== canonicalJSON(expected)) throw new Error('Native decomposition changed provenance, direction or interval.');
      const a = c.vertices[edge], b = c.vertices[(edge + 1) % c.vertices.length];
      verifyBulgeLocus(a.point, b.point, a.bulge, child.curve);
    }
  }
  return structuredClone(result.contour);
}
export { decompositionSize, verifyDecomposition };

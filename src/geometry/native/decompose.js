// Runtime mathematics and guards retained from Valofab 9e3c7408; type-only declarations removed.

import { engineeringDigest } from '../digest.js';
import { decompositionSize, verifyDecomposition } from './decompositionVerification.js';
import { validateNative } from './model.js';

function decomposeNative(raw, partId, borderId) {
  decompositionSize(raw);
  validateNative(raw);
  const result = { partId, borderId, sourceDigest: engineeringDigest({ partId, borderId, contour: raw }), contour: { ...raw, spans: [] }, children: [] };
  for (const s of raw.spans) {
    const c = s.curve;
    if (c.kind !== 'polyline') {
      result.contour.spans.push(structuredClone(s));
      result.children.push({ sourceSpanId: s.id, edgeIndex: null, outputSpanId: s.id });
      continue;
    }
    const count = c.vertices.length - (c.closed ? 0 : 1);
    for (let j = 0; j < count; j++) {
      const i = s.reversed ? count - 1 - j : j;
      const a = c.vertices[i].point, b = c.vertices[(i + 1) % c.vertices.length].point, bulge = c.vertices[i].bulge;
      let curve;
      if (bulge === 0) curve = { kind: 'line', a: { ...a }, b: { ...b } };
      else {
        const dx = b.x - a.x, dy = b.y - a.y, chord = Math.hypot(dx, dy);
        if (!chord) throw new Error('Zero-length native bulge edge.');
        const shift = (1 / bulge - bulge) / 4;
        const center = { x: a.x + dx / 2 - dy * shift, y: a.y + dy / 2 + dx * shift };
        curve = { kind: 'arc', center, radius: (chord * (Math.abs(bulge) + 1 / Math.abs(bulge))) / 4, start: Math.atan2(a.y - center.y, a.x - center.x), sweep: 4 * Math.atan(bulge) };
      }
      const id = `${s.id}:edge:${i}`;
      result.contour.spans.push({
        // Clone only retained metadata. Cloning the whole parent polyline for
        // each child would allocate quadratic scratch before discarding it.
        ...s,
        sourceNormal: [...s.sourceNormal],
        id,
        curve,
        interval: [0, 1],
        fidelity: 'exact-derived',
        operations: [...s.operations, 'decompose-authored-polyline'],
      });
      result.children.push({ sourceSpanId: s.id, edgeIndex: i, outputSpanId: id });
    }
  }
  verifyDecomposition(raw, partId, borderId, result);
  return result;
}
function operationContour(raw) {
  return decomposeNative(raw, 'synchronous-query', 'boundary').contour;
}

export { decomposeNative, operationContour };

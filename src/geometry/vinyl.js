import { normalizeSource } from './dxf.js';
import { certifyNativeSource } from './native/queries.js';
import { nativePoints } from './native/model.js';
import { canonicalJSON } from './digest.js';
import { GeometryError } from './math.js';

const fail = () => {
  throw new GeometryError('vinyl_ownership', 'A saved Vinyl fill no longer matches its source regions. Clear or restore the affected fills before export.');
};
const border = (b, role = b.role) => {
  const points = nativePoints(b.native);
  return { id: b.id, role, depth: b.depth, parentId: b.parentId, ...(b.manualRole || role !== b.role ? { manualRole: role } : {}), native: b.native, polygon: { points }, loop: { segments: [{ type: 'line', points: [...points, points[0]] }] } };
};
const faces = contours => contours.filter(b => b.role === 'perimeter').map(b => ({ id: `elem_${b.id}`, perimeter: border(b), holes: contours.filter(h => h.parentId === b.id).map(h => border(h, 'hole')) }));

/** A paint target stops at every immediate child, including selected inner faces. */
export function paintFaces(source) {
  const normalized = normalizeSource(source);
  const proof = certifyNativeSource(normalized.contours.map(b => ({ id: b.id, contour: b.native, ...(['perimeter', 'hole'].includes(b.role) ? { manualRole: b.role } : {}) })));
  if (proof.status !== 'verified') throw new GeometryError('vinyl_source', proof.message);
  const map = new Map(proof.contours.map(c => [c.id, c]));
  return structuredClone(faces(normalized.contours.map(b => ({ ...b, ...map.get(b.id) }))));
}

function sameBorder(a, b) {
  if (!a || a.id !== b.id || a.role !== b.role || a.depth !== b.depth || (a.parentId ?? null) !== (b.parentId ?? null)) return false;
  const native = normalizeSource([a]).contours[0].native;
  return canonicalJSON(native) === canonicalJSON(b.native);
}
const sameElement = (a, b) => !!a && !!b && sameBorder(a.perimeter, b.perimeter) && a.holes.length === b.holes.length && a.holes.every((h, i) => sameBorder(h, b.holes[i]));

/** Exact source correspondence and the original identical nested-boundary cancellation. */
export function coloredNativeParts(contours, regions) {
  if (!regions?.length) return [];
  const targets = faces(contours), byId = new Map(contours.map(b => [b.id, b]));
  const rootId = b => (!b ? null : byId.get(b.parentId)?.role === 'perimeter' ? rootId(byId.get(b.parentId)) : b.id);
  const materials = contours.filter(b => b.role === 'perimeter' && rootId(b) === b.id).map(b => ({ id: `elem_${b.id}`, perimeter: border(b), holes: contours.filter(h => h.role === 'hole' && byId.get(h.parentId)?.role !== 'hole' && rootId(byId.get(h.parentId)) === b.id).map(h => border(h)) }));
  const seen = new Set(), colors = new Set();
  return regions.map(group => {
    const color = group.color.toUpperCase();
    if (!/^#[0-9A-F]{6}$/.test(color) || colors.has(color) || !group.elements.length) fail();
    colors.add(color);
    const selected = [];
    for (const element of group.elements) {
      let candidates = targets.filter(e => e.perimeter.id === element.perimeter.id && sameElement(element, e));
      if (!candidates.length) {
        const old = materials.find(e => e.perimeter.id === element.perimeter.id && sameElement(element, e));
        if (!old) fail();
        candidates = targets.filter(e => rootId(byId.get(e.perimeter.id)) === old.perimeter.id);
      }
      for (const face of candidates) {
        if (seen.has(face.perimeter.id)) fail();
        seen.add(face.perimeter.id);
        selected.push({ ...face, holes: [...face.holes] });
      }
    }
    const removed = new Set();
    const equalRing = (a, b) => a.id === b.id && canonicalJSON(a.native) === canonicalJSON(b.native);
    for (const child of [...selected].sort((a, b) => b.perimeter.depth - a.perimeter.depth)) {
      const parent = selected.find(e => e !== child && !removed.has(e) && e.holes.some(h => equalRing(h, child.perimeter)));
      if (!parent) continue;
      parent.holes.splice(
        parent.holes.findIndex(h => equalRing(h, child.perimeter)),
        1,
        ...child.holes,
      );
      removed.add(child);
    }
    return { color, parts: selected.filter(e => !removed.has(e)).map(e => ({ id: e.id, outer: { id: e.perimeter.id, contour: e.perimeter.native }, holes: e.holes.map(h => ({ id: h.id, contour: h.native })) })) };
  });
}

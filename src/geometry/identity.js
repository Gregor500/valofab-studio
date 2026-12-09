import { engineeringDigest } from './digest.js';
import { canonicalDomain } from '../lighting/frame.js';

/** This rebuild retains source IDs because admitted native offsets preserve owners. */
export function preDrainageComponentId(pipeline, element) {
  const rows = pipeline.lineage.filter(r => r.layer === 'backing' && r.elementId === element.id);
  if (rows.length !== 1) throw new Error('Unresolved native component lineage.');
  if (rows[0].sourceElementId === element.id) return element.id;
  const source = pipeline.document.elements.find(e => e.id === rows[0].sourceElementId);
  if (source?.perimeter.native?.spans.every(s => ['legacy-authored-polygon', 'linear/generated-box'].includes(s.sourceType))) {
    const raw = canonicalDomain({ id: element.id, outer: element.perimeter.polygon.points, holes: element.holes.map(h => h.polygon.points) });
    return `${rows[0].sourceElementId}:piece:${engineeringDigest({ outer: raw.outer, holes: raw.holes }).slice(0, 20)}`;
  }
  const contour = border => ({ closed: border.native.closed, coordinates: border.native.coordinates, spans: border.native.spans.map(({ id, ...span }) => span) });
  return `${rows[0].sourceElementId}:piece:${engineeringDigest({ outer: contour(element.perimeter), holes: element.holes.map(contour) }).slice(0, 20)}`;
}

export const backingContourDigest = element => engineeringDigest({ perimeter: { native: element.perimeter.native, arcs: element.perimeter.cornerArcs || [] }, holes: element.holes.map(h => ({ native: h.native, arcs: h.cornerArcs || [] })) });

export function backingComponentId(pipeline, element) {
  if (!pipeline.drainage) return preDrainageComponentId(pipeline, element);
  const d = pipeline.drainage, rows = d.identityMap.filter(r => r.finalElementId === element.id);
  if (
    !d.valid ||
    !pipeline.backing.includes(element) ||
    rows.length !== 1 ||
    d.identityMap.length !== pipeline.backing.length ||
    d.preBacking.length !== pipeline.backing.length ||
    new Set(d.identityMap.map(r => r.finalElementId)).size !== pipeline.backing.length ||
    new Set(d.identityMap.map(r => r.preElementId)).size !== d.preBacking.length
  )
    throw Error('Unproven drainage component identity.');
  const row = rows[0], pre = d.preBacking.filter(e => e.id === row.preElementId);
  if (
    pre.length !== 1 ||
    preDrainageComponentId(pipeline, pre[0]) !== row.preDrainageComponentId ||
    backingContourDigest(pre[0]) !== row.preGeometryDigest ||
    backingContourDigest(element) !== row.finalGeometryDigest ||
    !['unchanged', 'single-exterior-span-splice', 'single-exterior-circle-subtraction'].includes(row.proof) ||
    d.identityMap.filter(r => r.preDrainageComponentId === row.preDrainageComponentId).length !== 1
  )
    throw Error('Stale or ambiguous drainage identity proof.');
  return row.preDrainageComponentId;
}

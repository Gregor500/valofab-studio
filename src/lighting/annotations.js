// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
import { rectangle } from './geometry.js';
export function createAnnotations(domains, seats, body, strands, entries, ids = {}, sourceEnvelope = null) {
  let minX = Infinity, maxX = -Infinity;
  for (const domain of domains)
    for (const point of domain.outer) {
      minX = Math.min(minX, point.x);
      maxX = Math.max(maxX, point.x);
    }
  const datumX = minX === Infinity ? 0 : (minX + maxX) / 2;
  return {
    domains: structuredClone(domains),
    modules: seats.map((s, i) => ({ id: ids[s.key] ?? 'draft-' + (i + 1), componentId: s.componentId, body: rectangle(s, body), centre: { x: s.x, y: s.y }, angle: s.angle, pinned: !!s.pinned })),
    strands: strands.map(s => ({ id: s.key, paths: structuredClone(s.paths), moduleIds: s.moduleKeys.map(k => ids[k] ?? k), proposed: true })),
    entries: entries.map(e => ({ id: e.anchor.id, point: e.point, proposed: true })),
    sourceEnvelope: sourceEnvelope ? rectangle({ key: 'source', componentId: 'source', x: sourceEnvelope.x + sourceEnvelope.width / 2, y: sourceEnvelope.y + sourceEnvelope.height / 2, angle: 0 }, { length: sourceEnvelope.width, width: sourceEnvelope.height }) : null,
    datumX,
    units: 'mm',
    release: 'DRAFT — NONCUT — physical qualification unreviewed',
  };
}
export const annotationPoint = (p, model, side) => ({ x: side === 'back-exterior' ? 2 * model.datumX - p.x : p.x, y: -p.y });

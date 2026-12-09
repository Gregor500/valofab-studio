import { buildRearFrame } from './builders/rearFrame.js';
import { placeBackingMountingHoles } from './mountingHoles.js';
import { calculateHole1DPositions } from './holePlacement.js';
import { DEFAULT_TOLERANCES } from './types.js';
import { boundsOf, signedArea, distance, pointInPart } from './math.js';
import { nativeFromPoints } from './dxf.js';

export const supportStations = calculateHole1DPositions;

export function legacyElements(parts) {
  return parts.map(p => ({
    id: p.id,
    perimeter: { id: p.loops[0].id, polygon: { points: p.loops[0].points }, native: p.loops[0].native, loop: { segments: [{ type: 'line', points: p.loops[0].points }] }, role: 'perimeter', depth: 0, parentId: null },
    holes: p.loops.slice(1).map(l => ({ id: l.id, polygon: { points: l.points }, native: l.native, loop: { segments: [{ type: 'line', points: l.points }] }, role: 'hole', depth: 1, parentId: p.loops[0].id })),
    mountingHoles: [],
  }));
}

/** Preserved straight-support producer, all Backing owners, one shared bore set. */
export function buildSupports(lines, settings, backingParts) {
  const issues = [], parts = [], bores = [];
  if (!lines?.length || !backingParts.length) return { parts, bores, issues };
  const profileWidth = Number(settings.rearFrameProfileWidth ?? 30);
  const spacing = Number(settings.rearFrameHoleSpacing ?? 200);
  const edgeGap = Number(settings.rearFrameEdgeClearance ?? 20);
  try {
    const elements = legacyElements(backingParts);
    const normalized = lines.map(l => ({ start: l.start || l.a, end: l.end || l.b, trimRole: l.trimRole || l.role || 'through' }));
    const { rearFrame } = buildRearFrame(elements[0], { inset: Number(settings.rearFrameInset || 20), profileWidth, targetSpacing: spacing, manualLines: normalized }, issues);
    const shared = placeBackingMountingHoles(rearFrame, elements, { profileWidth, spacing, edgeGap, tolerances: DEFAULT_TOLERANCES }, issues);
    rearFrame.holes = shared;
    for (let i = 0; i < rearFrame.outerOutline.length; i++) {
      const points = rearFrame.outerOutline[i].points, id = `rear-support-${i}`;
      const native = nativeFromPoints(points, id, 'authored-rear-support');
      const part = {
        id,
        kind: 'supports',
        name: `Rear support ${i + 1}`,
        rings: [points],
        loops: [{ id, points, native, role: 'perimeter', depth: 0 }],
        bores: [],
        guides: [{ kind: 'line', a: rearFrame.centerline[i].points[0], b: rearFrame.centerline[i].points[1], layer: 'RearFrame_Centerline' }],
        operations: [],
        bounds: boundsOf(points),
        area: Math.abs(signedArea(points)),
        issues: [],
      };
      parts.push(part);
    }
    for (let i = 0; i < shared.length; i++) {
      const center = shared[i];
      const owner = elements.find(e => e.mountingHoles.some(p => p.x === center.x && p.y === center.y));
      const support = parts.find(p => pointInPart(center, p));
      const bore = { id: `mount-${i}`, ...center, radius: 1.5, diameter: 3, supportId: support?.id, backingId: owner?.id, layer: 'Mounting_Holes' };
      if (bores.some(b => distance(b, center) <= 3)) issues.push({ code: 'support_bore_collision', severity: 'error', message: 'Two mounting bores touch or overlap. Move the members or adjust spacing.' });
      bores.push(bore);
      support?.bores.push({ ...bore, layer: 'RearFrame_Holes' });
    }
    const supportIntent = {
      version: 'rear-supports-v1',
      lines: normalized,
      profileWidthMm: profileWidth,
      targetSpacingMm: spacing,
      edgeGapMm: edgeGap,
      backing: elements.map(e => ({ id: e.id, perimeter: e.perimeter.native, holes: e.holes.map(h => h.native), bores: e.mountingHoles })),
      bores: shared,
    };
    return { parts, bores, issues, supportIntent };
  } catch (error) {
    issues.push({ code: 'support_geometry', severity: 'error', message: error.message });
    return { parts, bores, issues };
  }
}

// Adapted from Valofab source 9e3c7408; exact component and finished-member mapping retained.
import { backingComponentId } from '../geometry/identity.js';
import { canonicalDomain } from './frame.js';
import { engineeringDigest } from './digest.js';
import { entryObstacleRing } from '../geometry/entries.js';
const ring = (e, undoGlassMirror = false) => ({ id: e.id, outer: e.perimeter.polygon.points.map(p => ({ x: undoGlassMirror ? -p.x : p.x, y: p.y })), holes: e.holes.map(h => h.polygon.points.map(p => ({ x: undoGlassMirror ? -p.x : p.x, y: p.y }))) });
function mountingCircle(p) {
  const n = 32, r = 1.5 / Math.cos(Math.PI / n) + 0.01;
  return Array.from({ length: n }, (_, i) => ({ x: p.x + r * Math.cos((2 * Math.PI * i) / n), y: p.y + r * Math.sin((2 * Math.PI * i) / n) }));
}
const lineKey = (a, b) => engineeringDigest([a, b].sort((p, q) => p.x - q.x || p.y - q.y));
function recoverBasis(m) {
  const [a, b] = m.parameterInterval, dx = (m.end.x - m.start.x) / (b - a), dy = (m.end.y - m.start.y) / (b - a);
  return { start: { x: m.start.x - a * dx, y: m.start.y - a * dy }, end: { x: m.start.x + (1 - a) * dx, y: m.start.y + (1 - a) * dy } };
}
function descendant(a, b, parent) {
  const basis = recoverBasis(parent), dx = basis.end.x - basis.start.x, dy = basis.end.y - basis.start.y, l2 = dx * dx + dy * dy;
  if (l2 < 0.0001) return null;
  const param = p => ((p.x - basis.start.x) * dx + (p.y - basis.start.y) * dy) / l2, pa = param(a), pb = param(b), project = t => ({ x: basis.start.x + t * dx, y: basis.start.y + t * dy });
  if (pa < -0.000001 || pa > 1.000001 || pb < -0.000001 || pb > 1.000001 || Math.hypot(a.x - project(pa).x, a.y - project(pa).y) > 0.01 || Math.hypot(b.x - project(pb).x, b.y - project(pb).y) > 0.01) return null;
  const lo = Math.min(pa, pb), hi = Math.max(pa, pb);
  return {
    ...parent,
    id: Math.abs(lo - parent.parameterInterval[0]) < 1e-8 && Math.abs(hi - parent.parameterInterval[1]) < 1e-8 ? parent.id : parent.lineageRoot + ':trim:' + lo.toFixed(8) + ':' + hi.toFixed(8),
    parameterInterval: [lo, hi],
    start: project(lo),
    end: project(hi),
    revision: lineKey(a, b),
  };
}
export function requireCompleteLightingBacking(pipeline) {
  if (!pipeline.lineage && !('authority' in pipeline)) return;
  const blocked = pipeline.diagnostics.find(d => d.severity === 'error' && ['source', 'native-source', 'backing_build', 'native-backing'].includes(d.actionStage ?? ''));
  if (blocked) throw Error('Complete backing geometry unavailable: ' + blocked.message);
  const expected = new Set(pipeline.document.elements.map(e => e.id)), pre = pipeline.drainage?.preBacking ?? pipeline.backing;
  if (pipeline.drainage && (!pipeline.drainage.valid || pre.length !== pipeline.backing.length)) throw Error('Complete backing drainage ownership unavailable');
  const covered = new Set(), outputs = new Set();
  for (const e of pre) {
    if (outputs.has(e.id)) throw Error('Complete backing contains duplicate output ownership');
    outputs.add(e.id);
    const rows = pipeline.lineage?.filter(r => r.layer === 'backing' && r.elementId === e.id);
    if (rows?.length !== 1 || !expected.has(rows[0].sourceElementId)) throw Error('Complete backing source ownership is missing or ambiguous');
    covered.add(rows[0].sourceElementId);
  }
  if (covered.size !== expected.size || [...expected].some(id => !covered.has(id))) throw Error('Complete backing geometry is missing an intended source owner');
  if (pipeline.backing.some(e => e.perimeter.polygon.points.length < 3 || e.holes.some(h => h.polygon.points.length < 3))) throw Error('Complete backing contains an empty perimeter or counter');
}
function adaptBackingGeometry(pipeline, nominalDepthMm, registry = [], entryModel) {
  requireCompleteLightingBacking(pipeline);
  const domains = [], warnings = [];
  for (const element of pipeline.backing) {
    const raw = canonicalDomain(ring(element));
    const componentId = backingComponentId(pipeline, element);
    const mount = { ...raw, id: componentId, holes: raw.holes, obstacles: [...(element.mountingHoles ?? []).map(mountingCircle), ...(entryModel?.enabled ? entryModel.holes.filter(h => h.componentId === componentId).map(entryObstacleRing) : [])] };
    domains.push(mount);
  }
  const segments = [];
  for (const d of domains) for (let i = 0; i < d.outer.length; i++) segments.push({ a: d.outer[i], b: d.outer[(i + 1) % d.outer.length], kind: 'side-return' });
  const rearFrames = pipeline.backing.flatMap(e => (e.rearFrame ? [e.rearFrame] : []));
  if (rearFrames.length > 1) warnings.push('multiple-shared-rear-frame-records');
  if (rearFrames[0])
    for (const poly of rearFrames[0].centerline) {
      for (let i = 1; i < poly.points.length; i++) segments.push({ a: poly.points[i - 1], b: poly.points[i], kind: 'rear-support' });
      if (poly.points.length > 2) segments.push({ a: poly.points[poly.points.length - 1], b: poly.points[0], kind: 'rear-support' });
    }
  const members = [];
  const seen = new Set();
  for (const segment of segments) {
    const key = segment.kind + ':' + lineKey(segment.a, segment.b);
    if (seen.has(key)) continue;
    seen.add(key);
    const mapped = registry
      .filter(m => m.kind === segment.kind)
      .map(m => descendant(segment.a, segment.b, m))
      .filter(m => !!m);
    const roots = new Set(mapped.map(m => m.lineageRoot));
    if (roots.size === 1) {
      members.push(mapped.sort((a, b) => a.id.localeCompare(b.id))[0]);
    } else {
      if (roots.size > 1) warnings.push('ambiguous-finished-member-lineage:' + key);
      members.push({ kind: segment.kind, id: 'candidate:' + key, lineageRoot: 'candidate:' + key, parameterInterval: [0, 1], start: segment.a, end: segment.b, sectionFace: null, z: null, revision: key, eligible: true });
    }
  }
  return {
    purpose: 'placement-v1',
    domains: domains.sort((a, b) => a.id.localeCompare(b.id)),
    finishedMembers: members.sort((a, b) => a.id.localeCompare(b.id)),
    nominalDepthMm,
    unitBasis: 'legacy-assumed-mm',
    warnings: ['units-legacy-assumed-mm', ...warnings],
    frame: { origin: { x: 0, y: 0 }, angle: 0 },
  };
}
export function adaptLighting(pipeline, nominalDepthMm, registry = [], entryModel) {
  const shared = adaptBackingGeometry(pipeline, nominalDepthMm, registry, entryModel);
  const targets = [], targetAuthority = {}, warnings = [];
  for (const element of pipeline.backing) {
    const raw = canonicalDomain(ring(element));
    const root = pipeline.document.elements.find(e => e.id === element.id) ?? pipeline.document.elements.filter(e => element.id.startsWith(e.id + '_piece_')).sort((a, b) => b.id.length - a.id.length)[0];
    const componentId = backingComponentId(pipeline, element);
    const matching = pipeline.glassParts.filter(g => g.sourceElementId === element.id && (!root || element.id === root.id));
    if (matching.length === 1) {
      targets.push({ ...canonicalDomain(ring(matching[0], pipeline.glassMirrored !== false)), id: componentId });
      targetAuthority[componentId] = 'finished-visible-face';
    } else {
      targets.push({ ...raw, id: componentId });
      targetAuthority[componentId] = 'backing-proxy';
      warnings.push('visible-face-correspondence-unresolved:' + componentId);
    }
  }
  const { purpose: _purpose, ...base } = shared;
  return { ...base, targets: targets.sort((a, b) => a.id.localeCompare(b.id)), cableDomains: structuredClone(shared.domains), targetAuthority, warnings: [shared.warnings[0], ...warnings, ...shared.warnings.slice(1)] };
}

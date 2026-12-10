import { importNative } from './native/import.js';
import { certifyNativeSource } from './native/queries.js';
import { nativePoints, validateNative, transformNative, domain } from './native/model.js';
import { engineeringDigest } from './digest.js';
import { GeometryError, boundsOf, fingerprint } from './math.js';
import { stringBytes } from './sourceStorage.js';
import { assertSourceCapacity } from './sourceCapacity.js';

export const SOURCE_UNITS = Object.freeze({ mm: 1, cm: 10, m: 1000, in: 25.4, ft: 304.8 });
const HEADER_UNITS = { 1: 'in', 2: 'ft', 4: 'mm', 5: 'cm', 6: 'm' };
const SUPPORTED = new Set(['LINE', 'ARC', 'CIRCLE', 'LWPOLYLINE', 'POLYLINE', 'SPLINE', 'ELLIPSE']);

export function readGroups(text) {
  if (typeof text !== 'string' || text.startsWith('AutoCAD Binary DXF')) {
    throw new GeometryError('dxf_encoding', 'An ASCII DXF is required. Export the drawing as a text DXF.');
  }
  stringBytes(text);
  let lineCount = 1;
  for (let i = 0; i < text.length; i++)
    if (text[i] === '\r' || text[i] === '\n') {
      if (++lineCount > 524289) throw new GeometryError('dxf_groups', 'The DXF exceeds the group-count capacity.');
      if (text[i] === '\r' && text[i + 1] === '\n') i++;
    }
  const lines = text.split(/\r\n|\n|\r/);
  if (lines.at(-1)?.trim() === '') lines.pop();
  if (lines.length % 2 !== 0) throw new GeometryError('dxf_groups', 'The DXF has an incomplete group pair.');
  if (lines.length > 524288) throw new GeometryError('dxf_groups', 'The DXF exceeds the group-count capacity.');
  const groups = [];
  for (let i = 0; i < lines.length; i += 2) {
    const code = Number(lines[i].trim());
    if (!Number.isInteger(code) || code < 0 || code > 1071) throw new GeometryError('dxf_group_code', `Invalid group code at line ${i + 1}.`);
    groups.push([code, lines[i + 1].trim()]);
  }
  return groups;
}

export function inspectDxf(text, units) {
  const groups = readGroups(text);
  let declared = 0, section = '', sectionPending = false, inHeaderUnits = false, polyline = false;
  const inventory = {}, omissions = {}, records = [];
  for (const [code, value] of groups) {
    if (code === 0 && value === 'SECTION') {
      sectionPending = true;
      continue;
    }
    if (sectionPending && code === 2) {
      section = value;
      sectionPending = false;
      continue;
    }
    if (code === 0 && value === 'ENDSEC') {
      if (polyline) throw new GeometryError('dxf_entity_ownership', 'POLYLINE ownership is missing its SEQEND.');
      section = '';
      continue;
    }
    if (section === 'HEADER') {
      if (code === 9) inHeaderUnits = value === '$INSUNITS';
      if (inHeaderUnits && code === 70) {
        declared = Number(value);
        inHeaderUnits = false;
      }
    }
    if (section === 'ENTITIES' && code === 0) {
      if (value === 'VERTEX' || value === 'SEQEND') {
        if (!polyline) throw new GeometryError('dxf_entity_ownership', 'Orphan VERTEX/SEQEND records have no POLYLINE owner. Repair their ownership in CAD.');
        if (value === 'SEQEND') polyline = false;
        continue;
      }
      if (polyline) throw new GeometryError('dxf_entity_ownership', 'POLYLINE ownership is missing its SEQEND.');
      polyline = value === 'POLYLINE';
      records.push(value);
      inventory[value] = (inventory[value] || 0) + 1;
      if (!SUPPORTED.has(value)) omissions[value] = (omissions[value] || 0) + 1;
    }
  }
  if (declared !== 0 && !HEADER_UNITS[declared]) {
    throw new GeometryError('dxf_units_unsupported', `The DXF declares unsupported unit code ${declared}. Re-export in mm, cm, m, inches or feet.`);
  }
  const unit = declared ? HEADER_UNITS[declared] : units;
  if (!SOURCE_UNITS[unit]) throw new GeometryError('dxf_units_required', 'This DXF is unitless. Choose its source units before importing.', { options: Object.keys(SOURCE_UNITS) });
  return { inventory, omissions, records, units: { basis: declared ? 'declared' : 'user-selected', unit, headerCode: declared, scaleToMm: SOURCE_UNITS[unit] } };
}

/** Preserves every accepted native definition and the unchanged original text. */
export function parseDxf(text, options = {}) {
  if (options.filename && !/\.dxf$/i.test(options.filename)) throw new GeometryError('dxf_filename', 'Choose one .dxf file.');
  const byteLength = stringBytes(text);
  if (byteLength > 20 * 1024 * 1024) throw new GeometryError('dxf_size', 'The DXF exceeds the 20 MiB import limit.');
  const retainOriginal = options.retainOriginal !== false;
  if (retainOriginal && byteLength > 10 * 1024 * 1024) throw new GeometryError('dxf_original_size', 'An original larger than 10 MiB cannot be retained. Choose import without original retention.');
  const info = inspectDxf(text, options.units);
  const omittedCount = Object.values(info.omissions).reduce((a, b) => a + b, 0);
  if (omittedCount && !options.acknowledgeOmissions) {
    throw new GeometryError('dxf_omissions_confirmation', `This drawing contains ${omittedCount} unsupported entities. Confirm importing the supported closed geometry.`, info);
  }
  const identity = engineeringDigest(text);
  const borders = importNative(text, info.units.scaleToMm, 0.0001, identity.slice(0, 12));
  const covered = new Set();
  for (const border of borders)
    for (const span of border.native.spans) {
      const match = /^([0-9a-f]{64}):entity:(0|[1-9][0-9]*)$/.exec(span.id), index = match ? Number(match[2]) : -1;
      if (match?.[1] !== identity || !Number.isSafeInteger(index) || info.records[index] !== span.sourceType || covered.has(index)) throw new GeometryError('dxf_source_coverage', 'Native source entity coverage is inconsistent. Re-export closed contours in CAD.');
      covered.add(index);
    }
  if (covered.size !== info.records.filter(type => SUPPORTED.has(type)).length) throw new GeometryError('dxf_source_coverage', 'Native source entity coverage is incomplete. No partial candidate was accepted.');
  if (!borders.length) throw new GeometryError('dxf_empty', 'No supported closed material contours were found.');
  const sourceProof = certifyNativeSource(borders.map(b => ({ id: b.id, contour: b.native })));
  if (sourceProof.status !== 'verified') throw new GeometryError('dxf_source_unverified', sourceProof.message, sourceProof);
  const facts = new Map(sourceProof.contours.map(f => [f.id, f]));
  const contours = borders.map(b => {
    const f = facts.get(b.id);
    return { ...b, role: f.role, depth: f.depth, parentId: f.parentId, points: b.polygon.points, kind: contourKind(b.native) };
  });
  return {
    id: 'source-' + identity.slice(0, 20),
    filename: options.filename || 'drawing.dxf',
    contours,
    borders: contours.map(({ points, kind, ...border }) => border),
    units: info.units,
    originalText: retainOriginal ? text : null,
    originalByteLength: byteLength,
    originalDigest: identity,
    omissions: info.omissions,
    omissionAcknowledged: omittedCount > 0,
    diagnostics: omittedCount ? [{ severity: 'warning', code: 'omitted_entities', message: `${omittedCount} unsupported entities were omitted by explicit choice.` }] : [],
    bounds: boundsOf(contours.flatMap(c => c.points)),
    provenance: { kind: 'native-dxf', units: info.units, sourceDigest: identity },
  };
}

export function contourKind(native) {
  if (native?.spans.length === 1 && native.spans[0].curve.kind === 'circle') return 'circle';
  if (native?.spans.every(s => s.curve.kind === 'line' || (s.curve.kind === 'polyline' && s.curve.vertices.every(v => !v.bulge)))) return 'polyline';
  return 'path';
}

export function nativeFromPoints(points, id = 'polygon', sourceType = 'authored-polyline') {
  const vertices = points.map(point => ({ point: { x: point.x, y: point.y }, bulge: 0 }));
  if (vertices.length > 1 && Math.hypot(vertices[0].point.x - vertices.at(-1).point.x, vertices[0].point.y - vertices.at(-1).point.y) < 1e-8) vertices.pop();
  const curve = { kind: 'polyline', sourceType: 'LWPOLYLINE', closed: true, vertices };
  return { kind: 'native-curves-v1', coordinates: 'editor-y-down-mm', closed: true, spans: [{ id: `${id}:source`, sourceHandle: null, sourceType, sourceNormal: [0, 0, 1], curve, interval: domain(curve), reversed: false, fidelity: 'source-exact', operations: [sourceType] }] };
}

export function createBoxSource(width = 500, height = 300) {
  if (![width, height].every(v => Number.isFinite(v) && v > 0 && v <= 100000)) throw new GeometryError('box_dimensions', 'Box width and height must be positive and no greater than 100,000 mm.');
  const points = [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: width, y: height },
    { x: 0, y: height },
  ];
  const native = nativeFromPoints(points, 'box_perimeter', 'linear/generated-box');
  return { id: 'generated-box', provenance: { kind: 'linear/generated-box', width, height }, contours: [{ id: 'box_perimeter', authority: 'linear', kind: 'polyline', points, polygon: { points }, native, depth: 0, parentId: null, role: 'perimeter' }], bounds: boundsOf(points) };
}

export function normalizeSource(source) {
  if (!source) return { id: 'empty', contours: [], bounds: boundsOf([]) };
  const entries = Array.isArray(source) ? source : source.contours || source.borders || [];
  assertSourceCapacity(entries.map(b => (b.native ? { native: b.native } : { polygon: b.polygon || { points: b.points || [] }, loop: b.loop || { segments: [] } })));
  const contours = entries.map((b, i) => {
    const id = b.id || 'contour-' + i;
    let points = b.points || b.polygon?.points || b.loop?.segments?.flatMap(s => s.points || []) || [];
    const native = b.native || (points.length >= 3 ? nativeFromPoints(points, id, 'legacy-authored-polygon') : null);
    if (native) {
      validateNative(native);
      points = nativePoints(native);
    }
    return { ...b, id, native, authority: b.authority || (b.native ? 'native' : 'unresolved-legacy'), points, polygon: { points }, kind: contourKind(native), role: b.role || 'unknown', depth: b.depth ?? -1, parentId: b.parentId ?? null };
  });
  return { ...(Array.isArray(source) ? {} : source), id: source.id || 'source-' + fingerprint(contours.map(c => c.native)), contours, bounds: boundsOf(contours.flatMap(c => c.points)) };
}

export function mirroredContour(contour, sx = 1, sy = 1) {
  const native = transformNative(contour.native, sx, sy);
  return { ...contour, native, points: nativePoints(native), kind: contourKind(native) };
}

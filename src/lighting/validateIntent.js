// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
import { effectiveAdaptiveProduct } from './metric/adaptiveSettings.js';
import { validateMetricSettings } from './metric/profiles.js';
import { metricProductSnapshot } from './metric/integration.js';
import { createLightingIntent } from './intent.js';
import { canonicalJSON } from './digest.js';
import { validatePhysicalData } from './physicalData.js';
function fail(s) {
  throw new Error('Invalid lighting intent: ' + s);
}
function object(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) fail('object required');
}
function fields(v, required, optional = []) {
  object(v);
  if (required.some(k => !Object.hasOwn(v, k)) || Object.keys(v).some(k => !required.includes(k) && !optional.includes(k))) fail('unsupported fields');
}
function text(v, max = 1000) {
  if (typeof v !== 'string' || !v.length || v.length > max) fail('invalid text');
}
function number(v, min = 0, max = 1e6) {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) fail('invalid number');
}
function bool(v) {
  if (typeof v !== 'boolean') fail('invalid switch');
}
function list(v, max) {
  if (!Array.isArray(v) || v.length > max) fail('oversized list');
}
function ids(v, max = 50000) {
  list(v, max);
  v.forEach(s => text(s));
  if (new Set(v).size !== v.length) fail('duplicate identifiers');
}
function point(v) {
  fields(v, ['x', 'y']);
  number(v.x, -1e6);
  number(v.y, -1e6);
}
export function validateProduct(v, _depth = 0) {
  fields(v, ['id', 'version', 'name', 'body', 'voltage', 'nominalW', 'factoryLinkMm', 'factoryPitchMm', 'source'], ['parent', 'changes', 'changeReasons', 'parentSnapshot', 'sourceSnapshot', 'beamAngleDeg', 'nominalLm']);
  const p = v;
  for (const k of ['id', 'version', 'name']) text(p[k]);
  if (p.body !== null) {
    fields(p.body, ['length', 'width', 'height']);
    Object.values(p.body).forEach(n => number(n, 0.00001));
  }
  for (const k of ['voltage', 'nominalW', 'factoryLinkMm', 'factoryPitchMm']) if (p[k] !== null) number(p[k], 0.00001);
  if (p.beamAngleDeg != null) number(p.beamAngleDeg, 1, 179);
  if (p.nominalLm != null) number(p.nominalLm, 0.00001);
  fields(p.source, ['url', 'page']);
  text(p.source.url, 4000);
  if (!p.source.url.startsWith('https://') && !p.source.url.startsWith('http://')) fail('invalid source URL');
  text(p.source.page);
  if (p.parent !== undefined) {
    fields(p.parent, ['id', 'version']);
    text(p.parent.id);
    text(p.parent.version);
  }
  if (p.changes !== undefined) ids(p.changes, 100);
}
export function validateLightingIntent(v) {
  canonicalJSON(v, 32);
  const template = createLightingIntent();
  fields(v, Object.keys(template), ['metric', 'legacyArchive', 'placementOrigins']);
  const extra = v;
  if (extra.metric !== undefined) {
    if (!validateMetricSettings(extra.metric)) fail('invalid metric settings');
    if (canonicalJSON(extra.product) !== canonicalJSON(metricProductSnapshot(extra.metric.version === 3 ? effectiveAdaptiveProduct(extra.metric) : extra.metric.product))) fail('metric product snapshot mismatch');
  }
  if (extra.legacyArchive !== undefined) {
    object(extra.legacyArchive);
    if (extra.legacyArchive.legacyArchive !== undefined || extra.legacyArchive.metric !== undefined) fail('nested or metric legacy archive');
    validateLightingIntent(extra.legacyArchive);
  }
  const l = v;
  if (l.schemaVersion !== 1 || l.policyVersion !== 'auto-geometric-2026-10-05.1') fail('unsupported lighting version');
  bool(l.enabled);
  validateProduct(l.product);
  if (!['auto', 'manual', 'authored-curve'].some(option => option === l.distribution) || !['auto', 'manual'].some(option => option === l.connection)) fail('invalid method');
  for (const k of ['factor', 'qx', 'qy']) number(l[k], 0.00001);
  for (const k of ['reserveMm', 'gapMm']) number(l[k], 0, 1000);
  for (const k of ['angle', 'opticalGapMm', 'surfaceGapMm', 'confirmedSourceDepthMm']) if (l[k] !== null) number(l[k], k === 'angle' ? -360 : 0.00001, k === 'angle' ? 360 : 1e6);
  if (l.manualSpacing !== null) {
    fields(l.manualSpacing, ['alongMm', 'crossMm']);
    number(l.manualSpacing.alongMm, 0.00001);
    number(l.manualSpacing.crossMm, 0.00001);
  }
  for (const k of ['totalCount', 'strandCount'])
    if (l[k] !== null) {
      number(l[k], 0, k === 'totalCount' ? 50000 : 10000);
      if (!Number.isInteger(l[k])) fail('fractional count');
    }
  object(l.componentCounts);
  if (Object.keys(l.componentCounts).length > 50000) fail('component count cap');
  for (const [id, n] of Object.entries(l.componentCounts)) {
    text(id);
    number(n, 0, 50000);
    if (!Number.isInteger(n)) fail('fractional component count');
  }
  if (!['auto', 'source-provisional', 'common-spec', 'manual'].some(option => option === l.densityMode)) fail('invalid density method');
  text(l.faceRecipe);
  fields(l.stack, ['faceInnerZMm', 'mountZMm', 'emissionOriginMm', 'authority']);
  for (const k of ['faceInnerZMm', 'mountZMm', 'emissionOriginMm']) if (l.stack[k] !== null) number(l.stack[k], -1e6);
  if (l.stack.authority !== null) text(l.stack.authority, 4000);
  bool(l.unitsConfirmed);
  if (l.physicalData !== null) validatePhysicalData(l.physicalData);
  if (l.brightness !== null) {
    fields(l.brightness, ['fluxLm', 'transmission', 'utilization', 'targetCdM2']);
    for (const k of Object.keys(l.brightness)) if (l.brightness[k] !== null) number(l.brightness[k], 0.00001, k === 'transmission' || k === 'utilization' ? 1 : 1e6);
  }
  list(l.modules, 50000);
  const moduleIds = new Set(), seatKeys = new Set();
  for (const m of l.modules) {
    fields(m, ['id', 'label', 'seatKey', 'componentId', 'x', 'y', 'angle', 'rowAngle', 'product', 'pinned']);
    for (const k of ['id', 'label', 'seatKey', 'componentId']) text(m[k]);
    text(m.id);
    text(m.seatKey);
    if (moduleIds.has(m.id) || seatKeys.has(m.seatKey)) fail('duplicate module identity');
    moduleIds.add(m.id);
    seatKeys.add(m.seatKey);
    number(m.x, -1e6);
    number(m.y, -1e6);
    number(m.angle, -360, 360);
    number(m.rowAngle, -360, 360);
    bool(m.pinned);
    validateProduct(m.product);
  }
  if (l.placementOrigins !== undefined) {
    fields(l.placementOrigins, ['version', 'entries']);
    if (l.placementOrigins.version !== 1) fail('unsupported placement origin version');
    list(l.placementOrigins.entries, 50000);
    const seen = new Set();
    for (const origin of l.placementOrigins.entries) {
      fields(origin, ['id', 'seatKey', 'role', 'regionId', 'mapDigest', 'recordDigest']);
      for (const key of ['id', 'seatKey', 'regionId', 'mapDigest', 'recordDigest']) text(origin[key]);
      if (!['narrow', 'broad', 'transition', 'unknown'].some(option => option === origin.role)) fail('invalid placement origin role');
      text(origin.id);
      if (
        seen.has(origin.id) ||
        !l.modules.some(m => {
          object(m);
          return m.id === origin.id && m.seatKey === origin.seatKey;
        })
      )
        fail('invalid placement origin identity');
      seen.add(origin.id);
    }
  }
  ids(l.tombstones);
  ids(l.excludedSeatKeys);
  if (l.tombstones.some(id => moduleIds.has(id))) fail('live tombstone');
  list(l.strands, 10000);
  const strandIds = new Set(), owned = new Set();
  for (const s of l.strands) {
    fields(s, ['id', 'moduleIds', 'waypoints', 'locked']);
    text(s.id);
    if (strandIds.has(s.id)) fail('duplicate strand');
    strandIds.add(s.id);
    ids(s.moduleIds);
    for (const id of s.moduleIds) {
      if (!moduleIds.has(id) || owned.has(id)) fail('dangling or duplicate strand ownership');
      owned.add(id);
    }
    list(s.waypoints, 10000);
    s.waypoints.forEach(point);
    bool(s.locked);
  }
  list(l.members, 5000);
  const memberIds = new Set();
  for (const m of l.members) {
    fields(m, ['kind', 'id', 'lineageRoot', 'parameterInterval', 'start', 'end', 'sectionFace', 'z', 'revision', 'eligible']);
    text(m.id);
    if (memberIds.has(m.id)) fail('duplicate member');
    memberIds.add(m.id);
    if (!['side-return', 'rear-support'].some(option => option === m.kind)) fail('invalid finished member kind');
    text(m.lineageRoot);
    list(m.parameterInterval, 2);
    if (m.parameterInterval.length !== 2) fail('member parameter interval');
    m.parameterInterval.forEach(n => number(n, 0, 1));
    if (m.parameterInterval[1] <= m.parameterInterval[0]) fail('member interval order');
    point(m.start);
    point(m.end);
    if (m.sectionFace !== null) text(m.sectionFace);
    if (m.z !== null) number(m.z, -1e6);
    text(m.revision);
    bool(m.eligible);
  }
  list(l.entries, 5000);
  const entryIds = new Set();
  for (const a of l.entries) {
    fields(a, ['id', 'memberId', 'lineageRoot', 'sourceT', 'sectionFace', 'z', 'revision', 'locked', 'glandAuthority', 'approvalDigest'], ['orphaned']);
    for (const k of ['id', 'memberId', 'lineageRoot', 'revision']) text(a[k]);
    text(a.id);
    text(a.memberId);
    if (entryIds.has(a.id)) fail('duplicate entry');
    entryIds.add(a.id);
    if (!memberIds.has(a.memberId) && a.orphaned !== true) fail('dangling entry');
    number(a.sourceT, 0, 1);
    for (const k of ['sectionFace', 'glandAuthority', 'approvalDigest']) if (a[k] !== null) text(a[k], 4000);
    if (a.z !== null) number(a.z, -1e6);
    bool(a.locked);
    if (a.orphaned !== undefined) bool(a.orphaned);
  }
  fields(l.source, ['id', 'voltage', 'permissibleW', 'permissibleA', 'applicableCapsW', 'reserveFraction', 'location', 'envelope', 'authority']);
  for (const k of ['id', 'authority']) if (l.source[k] !== null) text(l.source[k], 4000);
  for (const k of ['voltage', 'permissibleW', 'permissibleA']) if (l.source[k] !== null) number(l.source[k], 0.00001);
  list(l.source.applicableCapsW, 100);
  l.source.applicableCapsW.forEach(n => number(n, 0.00001));
  number(l.source.reserveFraction, 0, 0.999999);
  const sourceLocation = l.source.location;
  if (!['external', 'internal'].some(option => option === sourceLocation)) fail('source location');
  if (l.source.envelope !== null) {
    fields(l.source.envelope, ['x', 'y', 'width', 'height']);
    number(l.source.envelope.x, -1e6);
    number(l.source.envelope.y, -1e6);
    number(l.source.envelope.width, 0.00001);
    number(l.source.envelope.height, 0.00001);
  }
  if (!['front-interior', 'back-exterior'].some(option => option === l.stockSide)) fail('stock side');
  bool(l.stockSideConfirmed);
  list(l.authoredCurves, 5000);
  const curves = new Set();
  for (const c of l.authoredCurves) {
    fields(c, ['id', 'componentId', 'points']);
    text(c.id);
    text(c.componentId);
    if (curves.has(c.id)) fail('duplicate curve');
    curves.add(c.id);
    list(c.points, 50000);
    if (c.points.length < 2) fail('curve needs two points');
    c.points.forEach(point);
  }
  if (l.acceptedDigest !== null) text(l.acceptedDigest);
  number(l.nextModuleId, 1, 1e9);
  if (!Number.isInteger(l.nextModuleId)) fail('invalid identity counter');
}

import defaults from './defaultCore.json' with { type: 'json' };
import { validateJoint } from '../profile/index.js';
import { validateJointProcess } from './jointProcess.js';
import { validateLayout, emptyLayout } from '../lighting/pointLayout.js';
import { createLightingIntent } from '../lighting/intent.js';
import { validateLightingIntent } from '../lighting/validateIntent.js';
import { validateInstallationSettings } from './installationSettings.js';
import { validateBackingDrainageSettings } from './drainageSettings.js';
import { validateShopSettings } from './shopSettings.js';
import { validateLedManufacturing } from './ledManufacturingSettings.js';
import { validateBackingEntrySettings } from './entryHoleSettings.js';
import { validateLedEngravingSettings } from './engravingSettings.js';
import { validateGlassMachiningSettings } from './glassMachiningSettings.js';
import { validateLightingPreviewSettings } from './lightingPreviewSettings.js';
import { createUUID } from '../lighting/uuid.js';
import { canonicalJSON, engineeringDigest } from '../lighting/digest.js';
import { sha256 } from '@noble/hashes/sha2.js';

export const MAX_PROJECT_BYTES = 20 * 1024 * 1024;
export const clone = value => structuredClone(value);
export const nowISO = () => new Date().toISOString();
export const emptyContext = () => ({ importIds: [], legacyBorderIds: [] });
export const emptyProvenance = () => ({ manifestVersion: 1, assets: [], imports: [] });

/** Reject executable properties before clone/stringify can invoke them. */
export function assertPlainData(value, maxDepth = 40) {
  const active = new Set();
  let count = 0;
  const visit = (item, depth) => {
    if (++count > 1500000 || depth > maxDepth) throw new Error('The job is too complex.');
    if (item === null || typeof item === 'string' || typeof item === 'boolean') return;
    if (typeof item === 'number') {
      if (!Number.isFinite(item)) throw new Error('A job value is not a finite number.');
      return;
    }
    if (!item || typeof item !== 'object') throw new Error('The job contains an unsupported field value.');
    const prototype = Object.getPrototypeOf(item);
    if (!Array.isArray(item) && prototype !== Object.prototype && prototype !== null) throw new Error('The job contains an unsupported object.');
    if (active.has(item)) throw new Error('The job contains circular references.');
    active.add(item);
    for (const [key, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(item))) {
      if (['__proto__', 'constructor', 'prototype'].includes(key) || descriptor.get || descriptor.set) throw new Error('The job contains an unsafe field.');
      if (Array.isArray(item) && key === 'length') continue;
      visit(descriptor.value, depth + 1);
    }
    active.delete(item);
  };
  visit(value, 0);
  canonicalJSON(value, maxDepth);
}

function object(value, name) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`Invalid ${name}.`);
}
function keys(value, required, optional = [], name = 'document fields') {
  object(value, name);
  if (required.some(key => !Object.hasOwn(value, key)) || Object.keys(value).some(key => !required.includes(key) && !optional.includes(key))) throw new Error(`Missing or unsupported ${name}.`);
}
function number(value, name, { min = -1e7, max = 1e7, nullable = false } = {}) {
  if (nullable && value === null) return;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) throw new Error(`Invalid ${name}.`);
}
function text(value, name, max = 1000) {
  if (typeof value !== 'string' || value.length > max) throw new Error(`Invalid ${name}.`);
}
function array(value, name, max = 50000) {
  if (!Array.isArray(value) || value.length > max) throw new Error(`Invalid or oversized ${name}.`);
}
function point(value) {
  keys(value, ['x', 'y'], [], 'point');
  number(value.x, 'point X');
  number(value.y, 'point Y');
}
export function corners(value) {
  if (value.cornerTreatment !== undefined) {
    keys(value.cornerTreatment, ['kind', 'radiusMm']);
    if (!['chamfer', 'fillet'].includes(value.cornerTreatment.kind)) throw new Error('Invalid corner treatment.');
    number(value.cornerTreatment.radiusMm, 'corner radius', { min: 0, max: 2000 });
  }
  if (value.glassRelation !== undefined && !['fixed-finished', 'pure-offset'].includes(value.glassRelation)) throw new Error('Invalid glass contour relation.');
}

function border(value, allowNative) {
  keys(value, ['id', 'loop', 'polygon', 'role', 'depth', 'parentId'], ['manualRole', 'native'], 'source border fields');
  text(value.id, 'border identifier');
  number(value.depth, 'border depth', { min: -1 });
  if (!Number.isInteger(value.depth)) throw new Error('Invalid border depth.');
  if (value.parentId !== null) text(value.parentId, 'parent identifier');
  if (!['perimeter', 'hole', 'unknown'].includes(value.role)) throw new Error('Invalid border role.');
  if (value.manualRole !== undefined && !['perimeter', 'hole', 'unknown'].includes(value.manualRole)) throw new Error('Invalid manual border role.');
  keys(value.polygon, ['points']);
  array(value.polygon.points, 'border points');
  if (value.polygon.points.length < 3) throw new Error('A border needs at least three points.');
  value.polygon.points.forEach(point);
  keys(value.loop, ['segments']);
  array(value.loop.segments, 'curve segments');
  value.loop.segments.forEach(segment => {
    keys(segment, ['type', 'points']);
    if (!['line', 'arc', 'circle', 'ellipse', 'spline'].includes(segment.type)) throw new Error('Unsupported source segment.');
    array(segment.points, 'source segment points');
    segment.points.forEach(point);
  });
  if (value.native !== undefined) {
    if (!allowNative) throw new Error('Native source is incompatible with this historical project version.');
    object(value.native, 'native source definition');
    if (value.native.kind !== 'native-curves-v1' || value.native.coordinates !== 'editor-y-down-mm' || value.native.closed !== true || !Array.isArray(value.native.spans)) throw new Error('Unsupported native source definition.');
    for (const span of value.native.spans) {
      if (!span?.curve || !['line', 'circle', 'arc', 'ellipse', 'spline', 'polyline'].includes(span.curve.kind)) throw new Error('Invalid native source curve.');
      if (!Array.isArray(span.interval) || span.interval.length !== 2 || !span.interval.every(Number.isFinite)) throw new Error('Invalid native source interval.');
    }
  }
}

const additions = {
  3: ['lighting', 'lightingPreview', 'ledEngraving', 'backingEntries'],
  5: ['cornerTreatment', 'glassRelation', 'chamferLength'],
  7: ['installation', 'backingDrainage', 'shop'],
  9: ['glassMachining'],
  11: ['customGlassType', 'customMaterialColor', 'glassRouterLinkedToChamfer', 'pointLayout', 'joint', 'jointProcess', 'ledManufacturing'],
};
const optional = ['lightingPreview', 'ledEngraving', 'backingEntries', 'installation', 'backingDrainage', 'shop', 'customGlassType', 'customMaterialColor', 'glassRouterLinkedToChamfer', 'pointLayout', 'joint', 'jointProcess', 'ledManufacturing', 'cornerTreatment', 'glassRelation'];

export function validateLightingRecord(lighting) {
  assertPlainData(lighting);
  validateLightingIntent(lighting);
}

export function validateProject(project, { historical = false } = {}) {
  assertPlainData(project);
  const version = project.schemaVersion;
  if (![1, 3, 5, 7, 9, 11].includes(version) || (!historical && version !== 11)) throw new Error('Unsupported project version. Use a compatible Valofab version.');
  const rootKeys = ['schemaVersion', 'engineVersion', 'unitBasis', 'id', 'name', 'createdAt', 'updatedAt', 'activeMode', 'editors'];
  if (version > 1) rootKeys.push('format');
  keys(project, rootKeys);
  if (version > 1 && project.format !== 'lightbox-project-core') throw new Error('Unsupported project format.');
  if (project.engineVersion !== 'v4-local-projects-1' || project.unitBasis !== 'legacy-assumed-mm') throw new Error('Unsupported geometry engine or unit basis.');
  text(project.id, 'job identifier');
  text(project.name, 'job name', 160);
  for (const field of ['createdAt', 'updatedAt']) if (typeof project[field] !== 'string' || !Number.isFinite(Date.parse(project[field]))) throw new Error('Invalid job timestamp.');
  if (!['letter', 'box'].includes(project.activeMode)) throw new Error('Invalid editor mode.');
  keys(project.editors, ['letter', 'box']);
  for (const mode of ['letter', 'box']) {
    const editor = project.editors[mode];
    const allowed = new Set(Object.keys(defaults.editors[mode]));
    for (const [introduced, fields] of Object.entries(additions)) {
      for (const field of fields)
        if (version < Number(introduced)) allowed.delete(field);
        else allowed.add(field);
    }
    if (mode === 'letter') {
      allowed.delete('chamferLength');
      allowed.delete('cornerTreatment');
      allowed.delete('glassRelation');
    }
    keys(
      editor,
      [...allowed].filter(field => !optional.includes(field)),
      [...allowed].filter(field => optional.includes(field)),
      `${mode} settings`,
    );
    for (const [field, value] of Object.entries(editor)) {
      const sample = defaults.editors[mode][field];
      if (typeof sample === 'number') number(value, field);
      if (typeof sample === 'string') text(value, field, 1000);
      if (typeof sample === 'boolean' && typeof value !== 'boolean') throw new Error(`Invalid ${field}.`);
    }
    array(editor.manualRearFrameLines, 'rear supports', 5000);
    for (const member of editor.manualRearFrameLines) {
      point(member.start);
      point(member.end);
    }
    if (editor.pointLayout) validateLayout(editor.pointLayout);
    if (editor.joint) validateJoint(editor.joint);
    if (editor.jointProcess !== undefined) validateJointProcess(editor.jointProcess);
    if (editor.lighting) validateLightingRecord(editor.lighting);
    for (const [field, validator] of Object.entries({
      installation: validateInstallationSettings,
      backingDrainage: validateBackingDrainageSettings,
      shop: validateShopSettings,
      ledManufacturing: validateLedManufacturing,
      backingEntries: validateBackingEntrySettings,
      ledEngraving: validateLedEngravingSettings,
      glassMachining: validateGlassMachiningSettings,
      lightingPreview: validateLightingPreviewSettings,
    }))
      if (editor[field] !== undefined) validator(editor[field]);
    if (editor.ledManufacturing && (editor.ledManufacturing.version !== 1 || editor.ledEngraving?.enabled !== editor.ledManufacturing.request?.marks)) throw new Error('Invalid or contradictory LED manufacturing selection.');
    for (const field of ['customGlassType', 'customMaterialColor'])
      if (editor[field] !== undefined) {
        text(editor[field], field, 160);
        if (/[\u0000-\u001f\u007f]/.test(editor[field])) throw new Error('Material labels cannot contain control characters.');
      }
    if (mode === 'letter') {
      array(editor.borders, 'source borders');
      editor.borders.forEach(value => border(value, version === 11));
      if (new Set(editor.borders.map(value => value.id)).size !== editor.borders.length) throw new Error('Duplicate source border identifiers.');
      object(editor.profiles, 'legacy profiles');
      if (!editor.profiles[editor.activeProfile]) throw new Error('The selected legacy profile is missing.');
      for (const profile of Object.values(editor.profiles)) {
        for (const field of ['glassOffset', 'backingOffset', 'chamferLength']) number(profile[field], field);
        corners(profile);
      }
      array(editor.vinylRegions, 'vinyl regions');
      for (const region of editor.vinylRegions) {
        text(region.color, 'vinyl color');
        array(region.elements, 'vinyl elements');
        for (const element of region.elements) {
          border(element.perimeter, version === 11);
          array(element.holes, 'vinyl holes');
          element.holes.forEach(value => border(value, version === 11));
        }
      }
    } else {
      number(editor.boxWidth, 'Box width', { min: Number.MIN_VALUE });
      number(editor.boxHeight, 'Box height', { min: Number.MIN_VALUE });
      corners(editor);
    }
    if (editor.glassRouterLinkedToChamfer) {
      const active = mode === 'letter' ? editor.profiles[editor.activeProfile] : editor;
      if (active.cornerTreatment?.kind === 'chamfer' && editor.glassRouterBitDiameter !== active.chamferLength) throw new Error('Linked router diameter differs from the active chamfer.');
    }
  }
  return project;
}

export function createProject({ mode = 'letter', name = 'Untitled job', sample = true } = {}) {
  const project = clone(defaults);
  project.id = `job-${createUUID()}`;
  project.name = name;
  project.createdAt = project.updatedAt = nowISO();
  project.activeMode = mode;
  if (!sample) project.editors.letter.borders = [];
  return project;
}

function migrateCore(value) {
  validateProject(value, { historical: true });
  const originalVersion = value.schemaVersion;
  const project = clone(value);
  project.format = 'lightbox-project-core';
  project.schemaVersion = 11;
  for (const mode of ['letter', 'box']) {
    const editor = project.editors[mode];
    if (originalVersion === 1) editor.lighting = createLightingIntent();
    if (originalVersion <= 3) {
      if (mode === 'box') Object.assign(editor, { cornerTreatment: { kind: 'chamfer', radiusMm: 1 }, glassRelation: 'fixed-finished', chamferLength: 0 });
      else for (const profile of Object.values(editor.profiles)) Object.assign(profile, { cornerTreatment: { kind: 'chamfer', radiusMm: 1 }, glassRelation: 'fixed-finished' });
    }
    for (const field of ['lightingPreview', 'ledEngraving', 'backingEntries', 'installation', 'backingDrainage', 'shop', 'customGlassType', 'customMaterialColor']) {
      if (!Object.hasOwn(editor, field)) editor[field] = clone(defaults.editors[mode][field]);
    }
    if (!editor.glassMachining) editor.glassMachining = { contract: 'through-profile-and-rebate-v1', rebateDepthMm: editor.cutDepth, rebateFace: 'unresolved', confirmation: 'unconfirmed' };
    // Historical missing router linkage means independent. Do not infer the modern link.
    if (originalVersion === 1) editor.glassRouterLinkedToChamfer = false;
  }
  return validateProject(project);
}

export function asPortable(value) {
  if (value.format === 'lightbox-project') return clone(value);
  return { format: 'lightbox-project', schemaVersion: 12, project: clone(value), sourceContext: { importIds: [], legacyBorderIds: value.editors.letter.isImported ? value.editors.letter.borders.map(border => border.id) : [] }, provenance: emptyProvenance(), revisions: [] };
}

export function synchronizeLinks(project) {
  for (const mode of ['letter', 'box']) {
    const editor = project.editors[mode], active = mode === 'letter' ? editor.profiles[editor.activeProfile] : editor;
    if (editor.glassRouterLinkedToChamfer && active.cornerTreatment?.kind === 'chamfer') editor.glassRouterBitDiameter = active.chamferLength;
  }
  return project;
}

const checkedAssets = new WeakSet(), hashPattern = /^[0-9a-f]{64}$/;
function identifier(value, name, maximum = 1000) {
  text(value, name, maximum);
  if (!value.length) throw new Error(`Empty ${name}.`);
}
function timestamp(value) {
  identifier(value, 'saved timestamp', 255);
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) throw new Error('Invalid saved timestamp.');
}
function identifiers(values, name, maximum = 50000) {
  array(values, name, maximum);
  values.forEach(value => identifier(value, name));
  if (new Set(values).size !== values.length) throw new Error('Duplicate ' + name + '.');
}
function sourceContext(context, project, imports, borderOwners) {
  keys(context, ['importIds', 'legacyBorderIds']);
  identifiers(context.importIds, 'source imports', 256);
  identifiers(context.legacyBorderIds, 'legacy borders');
  const owned = new Set(context.legacyBorderIds);
  if (context.legacyBorderIds.some(id => borderOwners.has(id))) throw new Error('Legacy source context conflicts with retained provenance.');
  for (const id of context.importIds) {
    if (!imports.has(id)) throw new Error('Source context references a missing import.');
    imports.get(id).borderIds.forEach(borderId => owned.add(borderId));
  }
  if (project.editors.letter.isImported && project.editors.letter.borders.some(border => !owned.has(border.id))) throw new Error('Imported border is missing its source context.');
}

export function validatePortable(value) {
  assertPlainData(value);
  keys(value, ['format', 'schemaVersion', 'project', 'sourceContext', 'provenance', 'revisions']);
  if (value.format !== 'lightbox-project' || value.schemaVersion !== 12) throw new Error('Unsupported portable job version.');
  validateProject(value.project);
  keys(value.provenance, ['manifestVersion', 'assets', 'imports']);
  if (value.provenance.manifestVersion !== 1) throw new Error('Unsupported original-source manifest.');
  array(value.provenance.assets, 'source assets', 256);
  array(value.provenance.imports, 'source imports', 256);
  const assetIds = new Set();
  for (const asset of value.provenance.assets) {
    keys(asset, ['id', 'byteLength', 'bytesBase64']);
    if (!hashPattern.test(asset.id) || assetIds.has(asset.id)) throw new Error('Invalid or duplicate original-source asset.');
    assetIds.add(asset.id);
    if (checkedAssets.has(asset)) continue;
    if (!Number.isInteger(asset.byteLength) || asset.byteLength < 0 || asset.byteLength > 10 * 1024 * 1024 || typeof asset.bytesBase64 !== 'string' || asset.bytesBase64.length !== 4 * Math.ceil(asset.byteLength / 3))
      throw new Error('Invalid original-source asset; each drawing is limited to 10 MiB.');
    const bytes = decodeBase64(asset.bytesBase64);
    if (bytes.length !== asset.byteLength || encodeBase64(bytes) !== asset.bytesBase64 || hex(sha256(bytes)) !== asset.id) throw new Error('An original drawing fails its byte-length or SHA-256 integrity check.');
    Object.freeze(asset);
    checkedAssets.add(asset);
  }
  const imports = new Map(), borderOwners = new Set();
  for (const entry of value.provenance.imports) {
    keys(entry, ['id', 'assetId', 'displayName', 'importedAt', 'decoderVersion', 'textEncoding', 'units', 'flipY', 'borderIds', 'geometrySha256', 'canonicalizationVersion', 'diagnostics', 'warningsAcknowledged'], [], 'import provenance');
    identifier(entry.id, 'import identifier');
    identifier(entry.displayName, 'original filename', 255);
    timestamp(entry.importedAt);
    if (
      imports.has(entry.id) ||
      !assetIds.has(entry.assetId) ||
      !hashPattern.test(entry.geometrySha256) ||
      /[\\/\u0000-\u001f]/.test(entry.displayName) ||
      !['v4-dxf-1', 'v4-dxf-native-1'].includes(entry.decoderVersion) ||
      entry.textEncoding !== 'utf-8' ||
      entry.flipY !== true ||
      entry.canonicalizationVersion !== 1
    )
      throw new Error('Invalid import provenance.');
    keys(entry.units, ['basis', 'unit', 'headerCode', 'scaleToMm'], [], 'import units');
    const unit = { mm: [4, 1], cm: [5, 10], m: [6, 1000], in: [1, 25.4], ft: [2, 304.8] }[entry.units.unit];
    if (!unit || entry.units.scaleToMm !== unit[1] || (entry.units.basis === 'declared' ? entry.units.headerCode !== unit[0] : entry.units.basis !== 'user-selected' || ![null, 0].includes(entry.units.headerCode))) throw new Error('Invalid import units.');
    identifiers(entry.borderIds, 'import border identifiers');
    if (!entry.borderIds.length || entry.borderIds.some(id => borderOwners.has(id))) throw new Error('Ambiguous import border ownership.');
    entry.borderIds.forEach(id => borderOwners.add(id));
    array(entry.diagnostics, 'import diagnostics', 1000);
    if (typeof entry.warningsAcknowledged !== 'boolean') throw new Error('Invalid import warning acknowledgment.');
    for (const diagnostic of entry.diagnostics) {
      keys(diagnostic, ['code', 'severity', 'message', 'actionStage', 'repairApplied'], ['entityRef', 'rootId', 'borderId'], 'import diagnostic');
      for (const [field, maximum] of Object.entries({ code: 255, actionStage: 255, message: 4000, entityRef: 1000, rootId: 1000, borderId: 1000 })) if (Object.hasOwn(diagnostic, field)) identifier(diagnostic[field], 'diagnostic ' + field, maximum);
      if (!['info', 'warning'].includes(diagnostic.severity) || typeof diagnostic.repairApplied !== 'boolean' || (diagnostic.severity === 'warning' && !entry.warningsAcknowledged)) throw new Error('An import has errors or unacknowledged warnings.');
    }
    imports.set(entry.id, entry);
  }
  sourceContext(value.sourceContext, value.project, imports, borderOwners);
  array(value.revisions, 'saved versions', 25);
  if (value.revisions.filter(revision => revision.kind === 'named').length > 20 || value.revisions.filter(revision => revision.kind === 'before-restore').length > 5) throw new Error('Saved version retention limit exceeded.');
  const revisionIds = new Set();
  for (const revision of value.revisions) {
    keys(revision, ['id', 'name', 'savedAt', 'kind', 'snapshot']);
    identifier(revision.id, 'version identifier', 255);
    timestamp(revision.savedAt);
    if (!['named', 'before-restore'].includes(revision.kind) || revisionIds.has(revision.id)) throw new Error('Invalid saved version.');
    revisionIds.add(revision.id);
    identifier(revision.name, 'version name', 160);
    keys(revision.snapshot, ['project', 'sourceContext'], [], 'version snapshot');
    validateProject(revision.snapshot.project);
    if (revision.snapshot.project.id !== value.project.id) throw new Error('A saved version belongs to a different job.');
    sourceContext(revision.snapshot.sourceContext, revision.snapshot.project, imports, borderOwners);
  }
  return value;
}

export function parsePortable(textOrValue) {
  let value;
  if (typeof textOrValue === 'string') {
    if (new TextEncoder().encode(textOrValue).length > MAX_PROJECT_BYTES) throw new Error('Cannot open this job: file exceeds 20 MiB.');
    try {
      value = JSON.parse(textOrValue);
    } catch {
      throw new Error('Cannot open this job: invalid JSON.');
    }
  } else value = textOrValue;
  assertPlainData(value);
  const version = value.schemaVersion;
  if (value.format === 'lightbox-project' && [2, 4, 6, 8, 10, 12].includes(version)) {
    keys(value, ['format', 'schemaVersion', 'project', 'sourceContext', 'provenance', 'revisions']);
    if (value.project.schemaVersion !== version - 1) throw new Error('Portable wrapper and project versions disagree.');
    const portable = clone(value);
    portable.schemaVersion = 12;
    portable.project = migrateCore(portable.project);
    portable.revisions = portable.revisions.map(revision => ({ ...revision, snapshot: { ...revision.snapshot, project: migrateCore(revision.snapshot.project) } }));
    return validatePortable(portable);
  }
  if ((value.format === 'lightbox-project-core' && [3, 5, 7, 9, 11].includes(version)) || (!Object.hasOwn(value, 'format') && version === 1)) {
    return validatePortable(asPortable(migrateCore(value)));
  }
  throw new Error('Unsupported project format/version. Use a compatible Valofab version.');
}

export function serializePortable(value, { kind = 'full', pretty = true } = {}) {
  const portable = asPortable(value);
  validatePortable(portable);
  let output = portable;
  if (kind === 'drawing') output = portable.project;
  else if (kind === 'current') {
    portable.revisions = [];
    const ids = new Set(portable.sourceContext.importIds);
    portable.provenance.imports = portable.provenance.imports.filter(entry => ids.has(entry.id));
    const assetIds = new Set(portable.provenance.imports.map(entry => entry.assetId));
    portable.provenance.assets = portable.provenance.assets.filter(asset => assetIds.has(asset.id));
  } else if (kind !== 'full') throw new Error('This export would discard modern job fields. Use a current portable copy.');
  const text = JSON.stringify(output, null, pretty ? 2 : 0);
  if (new TextEncoder().encode(text).length > MAX_PROJECT_BYTES) throw new Error('Cannot save this job: file exceeds 20 MiB.');
  return text;
}

const hex = bytes => [...bytes].map(value => value.toString(16).padStart(2, '0')).join('');
export function decodeBase64(value) {
  if (typeof value !== 'string' || value.length > MAX_PROJECT_BYTES * 1.4 || !/^[A-Za-z0-9+/]*={0,2}$/.test(value) || value.length % 4) throw new Error('Invalid original-source encoding.');
  const raw = atob(value);
  return Uint8Array.from(raw, character => character.charCodeAt(0));
}
export function encodeBase64(bytes) {
  let raw = '';
  for (let offset = 0; offset < bytes.length; offset += 16384) raw += String.fromCharCode(...bytes.subarray(offset, offset + 16384));
  return btoa(raw);
}
export function makeSourceAsset(bytes) {
  const array = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  return { id: hex(sha256(array)), byteLength: array.byteLength, bytesBase64: encodeBase64(array) };
}
/** Prepare provenance before replacing source. Original bytes are optional; their identity is not inferred. */
export function createSourceProvenance(result, originalBytes, { retainOriginal = true, displayName } = {}) {
  const id = 'import-' + createUUID();
  const borders = (result.borders ?? result.contours ?? []).map(border => {
    const { points, kind, ...saved } = border;
    return { ...clone(saved), id: id + ':' + saved.id, parentId: saved.parentId === null ? null : id + ':' + saved.parentId };
  });
  if (!retainOriginal) return { borders };
  const bytes = originalBytes instanceof Uint8Array ? originalBytes : typeof originalBytes === 'string' ? new TextEncoder().encode(originalBytes) : new Uint8Array(originalBytes);
  const asset = makeSourceAsset(bytes);
  const canonical = [...borders]
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map(border => ({
      id: border.id,
      ...(border.native ? { native: border.native } : { polygon: border.polygon.points.map(point => [point.x, point.y]), segments: border.loop.segments.map(segment => ({ type: segment.type, points: segment.points.map(point => [point.x, point.y]) })) }),
      role: border.role,
      manualRole: border.manualRole ?? null,
      depth: border.depth,
      parentId: border.parentId,
    }));
  const record = {
    id,
    assetId: asset.id,
    displayName: displayName ?? result.name ?? result.filename ?? 'Drawing.dxf',
    importedAt: nowISO(),
    decoderVersion: 'v4-dxf-native-1',
    textEncoding: 'utf-8',
    units: clone(result.units),
    flipY: true,
    borderIds: borders.map(border => border.id),
    geometrySha256: hex(sha256(new TextEncoder().encode(JSON.stringify(canonical)))),
    canonicalizationVersion: 1,
    diagnostics: clone(result.diagnostics ?? []),
    warningsAcknowledged: Object.values(result.omissions ?? {}).every(count => count === 0) || result.omissionAcknowledged === true,
  };
  return { borders, record, asset };
}
export { engineeringDigest, emptyLayout };

// Original physical identity scopes; immutable transformations are shared across approvals.
import { drainageGeometrySettings } from './drainageSettings.js';
import { canonicalJSON } from '../lighting/digest.js';
import { mapEditors, omitFields, stripConfirmations, clearConfirmations, hasConfirmations } from './editorTransforms.js';

/** Activation changes require fresh Apply, including history restoration. */
export const invalidateToggledLighting = (before, after) => mapEditors(after, (next, mode) => (before.editors[mode].lighting.enabled === next.lighting.enabled ? next : { ...next, lighting: { ...next.lighting, acceptedDigest: null }, ledEngraving: { ...next.ledEngraving, faceConfirmed: false } }));
/** A replacement drawing cannot inherit references into the previous drawing. */
export function clearSourceBoundLighting(intent) {
  const { placementOrigins: _origins, legacyArchive: _archive, ...settings } = intent;
  return {
    ...settings,
    modules: [],
    tombstones: [],
    excludedSeatKeys: [],
    strands: [],
    entries: [],
    members: [],
    authoredCurves: [],
    componentCounts: {},
    acceptedDigest: null,
    nextModuleId: 1,
    source: { ...intent.source, envelope: null },
    physicalData: intent.physicalData ? { ...intent.physicalData, feeds: [], distribution: null } : null,
  };
}
export const engineeringEditor = editor => ({
  ...omitFields(editor, ['pointLayout', 'customGlassType', 'customMaterialColor', 'installation', 'shop', 'backingDrainage', 'currentView', 'showVinylMapping', 'backingEntries', 'lightingPreview']),
  backingDrainage: drainageGeometrySettings(editor.backingDrainage),
  backingEntries: stripConfirmations(editor.backingEntries, 'holes'),
});
/** Face confirmation belongs to the current physical setup, not an old audit. */
export function invalidateChangedEngraving(before, after) {
  const setup = editor => JSON.stringify(omitFields(engineeringEditor(editor), ['ledEngraving']));
  return mapEditors(after, (next, mode) => (next.ledEngraving?.faceConfirmed && setup(before.editors[mode]) !== setup(next) ? { ...next, ledEngraving: { ...next.ledEngraving, faceConfirmed: false } } : next));
}
/** Per-mode physical edits revoke low-point approval without deleting authored intent. */
export function invalidateChangedDrainage(before, after, acceptedBacking) {
  const setup = editor => canonicalJSON({ physical: engineeringEditor(editor), componentMarks: editor.installation.componentMarks });
  return mapEditors(after, (next, mode) => {
    if (!hasConfirmations(next.backingDrainage, 'cutouts') || (before.id === after.id && before.unitBasis === after.unitBasis && setup(before.editors[mode]) === setup(next))) return next;
    return { ...next, backingDrainage: clearConfirmations(next.backingDrainage, 'cutouts', acceptedBacking?.mode === mode ? acceptedBacking.drainage : null) };
  });
}
function lightingSetup(document, mode, includeLighting, acceptedFeatures = false) {
  const editor = document.editors[mode];
  const lighting = omitFields(editor.lighting, ['acceptedDigest', 'nextModuleId', 'stockSideConfirmed', 'unitsConfirmed', 'legacyArchive']);
  const physical = omitFields(engineeringEditor(editor), ['lighting', 'ledEngraving']);
  if (acceptedFeatures && physical.ledManufacturing) physical.ledManufacturing = omitFields(physical.ledManufacturing, ['applied']);
  return canonicalJSON({
    id: document.id,
    unitBasis: document.unitBasis,
    engineVersion: document.engineVersion,
    physical,
    ...(includeLighting
      ? { lighting: { ...lighting, ...(lighting.metric?.version === 1 ? { metric: { ...lighting.metric, depthConfirmed: false } } : {}), modules: lighting.modules.map(({ label: _label, ...module }) => module), entries: lighting.entries.map(({ approvalDigest: _approval, ...entry }) => entry) } }
      : {}),
  });
}
/** Generic edits preserve an unchanged receipt, never mint or replace one.
 * Only an explicit, audited Apply can accept a changed roster; it cannot also
 * authorize unrelated physical editor changes. View annotations retain acceptance. */
export const invalidateChangedLightingAcceptance = (before, after, acceptedMode, acceptedFeatures = false) =>
  mapEditors(after, (next, mode) => {
    if (!next.lighting.acceptedDigest) return next;
    if (acceptedMode === mode && lightingSetup(before, mode, false, acceptedFeatures) === lightingSetup(after, mode, false, acceptedFeatures)) return next;
    if (before.editors[mode].lighting.acceptedDigest === next.lighting.acceptedDigest && lightingSetup(before, mode, true) === lightingSetup(after, mode, true)) return next;
    return { ...next, lighting: { ...next.lighting, acceptedDigest: null } };
  });

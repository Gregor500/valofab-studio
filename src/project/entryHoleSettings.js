// Original Valofab portable contract; unknown values remain editable drafts.
import { editorModes, mapEditors, omitFields, stripConfirmations, clearConfirmations, hasConfirmations } from './editorTransforms.js';

export const MAX_BACKING_ENTRY_HOLES = 32;
export const MAX_BACKING_ENTRY_MM = 1_000_000;
export const createBackingEntrySettings = () => ({ enabled: false, holes: [] });

/** Draft nulls are not manufacturing admission; geometry validation owns that gate. */
export function validateBackingEntrySettings(value) {
  const fail = () => {
    throw new Error('Invalid backing entry settings.');
  };
  const object = v => !!v && typeof v === 'object' && !Array.isArray(v);
  if (!object(value) || Object.keys(value).length !== 2 || typeof value.enabled !== 'boolean' || !Array.isArray(value.holes) || value.holes.length > MAX_BACKING_ENTRY_HOLES) fail();
  const settings = value;
  const ids = new Set();
  const keys = ['id', 'componentId', 'x', 'y', 'diameterMm', 'clearanceMm', 'installationDiameterMm', 'installationUnknown', 'confirmationDigest'];
  for (const hole of settings.holes) {
    if (!object(hole) || Object.keys(hole).length !== keys.length || keys.some(key => !Object.hasOwn(hole, key))) fail();
    if (typeof hole.id !== 'string' || !hole.id.trim() || hole.id.length > 256 || ids.has(hole.id)) fail();
    ids.add(hole.id);
    // An unselected component is a valid unfinished draft.
    if (typeof hole.componentId !== 'string' || hole.componentId.length > 1024 || typeof hole.installationUnknown !== 'boolean') fail();
    if (hole.confirmationDigest !== null && (typeof hole.confirmationDigest !== 'string' || !hole.confirmationDigest.length || hole.confirmationDigest.length > 256)) fail();
    for (const key of ['x', 'y', 'diameterMm', 'clearanceMm', 'installationDiameterMm']) {
      const n = hole[key];
      if (n === null) continue;
      if (typeof n !== 'number' || !Number.isFinite(n) || Math.abs(n) > MAX_BACKING_ENTRY_MM) fail();
      if (key === 'clearanceMm' && n < 0) fail();
      if ((key === 'diameterMm' || key === 'installationDiameterMm') && n <= 0) fail();
    }
  }
}

/** Confirmation-only edits are excluded from the physical identity, never hole edits. */
export function invalidateChangedBackingEntries(before, after, acceptedBacking) {
  if (before === after || !editorModes.some(mode => hasConfirmations(after.editors[mode].backingEntries, 'holes'))) return after;
  const content = project =>
    JSON.stringify({
      ...project,
      updatedAt: undefined,
      editors: Object.fromEntries(editorModes.map(mode => [mode, { ...omitFields(project.editors[mode], ['currentView', 'showVinylMapping', 'lightingPreview', 'pointLayout']), backingEntries: stripConfirmations(project.editors[mode].backingEntries ?? {}, 'holes') }])),
    });
  return content(before) === content(after)
    ? after
    : mapEditors(after, (editor, mode) => {
        const backingEntries = clearConfirmations(editor.backingEntries, 'holes', acceptedBacking?.mode === mode ? acceptedBacking.entries : null);
        return backingEntries === editor.backingEntries ? editor : { ...editor, backingEntries };
      });
}

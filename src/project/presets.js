import data from './presetsData.json' with { type: 'json' };
import defaults from './defaultCore.json' with { type: 'json' };
import { clone, validateProject, assertPlainData, synchronizeLinks, corners, engineeringDigest } from './schema.js';
import { validateJoint } from '../profile/index.js';
import { validateGlassMachiningSettings } from './glassMachiningSettings.js';
import { createUUID } from '../lighting/uuid.js';

export const PRESET_KEY = 'valofab-studio-presets-v1';
const builtins = [...data.jointLetter, ...data.letter, ...data.jointBox, ...data.box];
const defaultCorners = () => ({ cornerTreatment: { kind: 'chamfer', radiusMm: 1 }, glassRelation: 'fixed-finished' });
const isRecord = value => value && typeof value === 'object' && !Array.isArray(value);
export const createPresetLibrary = () => ({ version: 6, presets: clone(builtins), defaults: {} });

function editorSettings(project, mode) {
  const editor = project.editors[mode], settings = {};
  for (const key of data.keys) if (Object.hasOwn(editor, key)) settings[key] = clone(editor[key]);
  if (editor.joint) settings.joint = clone(editor.joint);
  if (mode === 'letter') Object.assign(settings, { profiles: clone(editor.profiles), activeProfile: editor.activeProfile });
  else settings.boxCorners = { chamferLength: editor.chamferLength, cornerTreatment: clone(editor.cornerTreatment), glassRelation: editor.glassRelation };
  return settings;
}

function checkedPreset(preset, legacyLabels = false) {
  const invalid = () => {
    throw new Error('Invalid saved profile or manufacturing preset. Existing settings were retained.');
  };
  if (!isRecord(preset) || typeof preset.id !== 'string' || !preset.id.length || preset.id.length > 160 || typeof preset.name !== 'string' || !preset.name.trim() || preset.name.length > 80 || !['letter', 'box'].includes(preset.mode) || !isRecord(preset.settings)) invalid();
  const builtin = builtins.find(value => value.id === preset.id);
  if (preset.origin === 'built-in') {
    if (!builtin || engineeringDigest(preset) !== engineeringDigest(builtin)) invalid();
    return clone(builtin);
  }
  if (preset.origin !== 'custom' || builtin) invalid();
  const settings = clone(preset.settings);
  if (Object.hasOwn(settings, 'jointProcess') || Object.hasOwn(settings, 'ledManufacturing')) invalid();
  try {
    if (Object.hasOwn(settings, 'joint')) validateJoint(settings.joint);
    for (const key of ['customGlassType', 'customMaterialColor']) {
      if (legacyLabels && !Object.hasOwn(settings, key)) settings[key] = '';
      if (typeof settings[key] !== 'string' || settings[key].length > 160 || /[\u0000-\u001f\u007f]/.test(settings[key])) invalid();
    }
    settings.glassMachining ??= { contract: 'through-profile-and-rebate-v1', rebateDepthMm: typeof settings.cutDepth === 'number' ? settings.cutDepth : 1, rebateFace: 'unresolved', confirmation: 'unconfirmed' };
    validateGlassMachiningSettings(settings.glassMachining);
    if (!Object.hasOwn(settings, 'glassRouterLinkedToChamfer')) settings.glassRouterLinkedToChamfer = false;
    if (!Object.hasOwn(settings, 'rearFrameEdgeClearance')) settings.rearFrameEdgeClearance = defaults.editors.letter.rearFrameEdgeClearance;
    for (const key of data.keys) if (typeof settings[key] !== typeof defaults.editors.letter[key] || (typeof settings[key] === 'number' && (!Number.isFinite(settings[key]) || Math.abs(settings[key]) > 1e7))) invalid();
    if (settings.frameHoleSpacing < 1 || settings.rearFrameHoleSpacing < 1 || settings.rearFrameEdgeClearance < 0 || settings.rearFrameEdgeClearance > 1000) invalid();
    if (preset.mode === 'letter') {
      if (!isRecord(settings.profiles) || !Object.keys(settings.profiles).length || Object.keys(settings.profiles).length > 100 || typeof settings.activeProfile !== 'string' || !Object.hasOwn(settings.profiles, settings.activeProfile)) invalid();
      for (const [name, profile] of Object.entries(settings.profiles)) {
        if (
          !name.length ||
          name.length > 80 ||
          !isRecord(profile) ||
          Object.keys(profile).some(key => !['glassOffset', 'backingOffset', 'chamferLength', 'cornerTreatment', 'glassRelation'].includes(key)) ||
          ['glassOffset', 'backingOffset', 'chamferLength'].some(key => !Number.isFinite(profile[key]) || Math.abs(profile[key]) > 1e7)
        )
          invalid();
        corners(profile);
        settings.profiles[name] = { ...defaultCorners(), ...profile };
      }
    } else {
      if ('profiles' in settings || 'activeProfile' in settings) invalid();
      settings.boxCorners ??= { ...defaultCorners(), chamferLength: 0 };
      const box = settings.boxCorners;
      if (!isRecord(box) || Object.keys(box).some(key => !['cornerTreatment', 'glassRelation', 'chamferLength'].includes(key)) || !Number.isFinite(box.chamferLength) || box.chamferLength < 0 || box.chamferLength > 2000) invalid();
      corners(box);
      settings.boxCorners = { ...defaultCorners(), ...box };
    }
  } catch {
    invalid();
  }
  return { id: preset.id, name: preset.name.trim(), mode: preset.mode, origin: 'custom', settings };
}

function checkedLibrary(value) {
  assertPlainData(value);
  if (!isRecord(value) || ![1, 2, 3, 4, 5, 6].includes(value.version) || !Array.isArray(value.presets) || !isRecord(value.defaults)) throw new Error('The preset library needs a compatible Valofab version.');
  const presets = value.presets.map(preset => checkedPreset(preset, value.version < 4));
  if (new Set(presets.map(preset => preset.id)).size !== presets.length) throw new Error('Duplicate saved profile identifiers.');
  const library = { version: 6, presets: [...clone(builtins), ...presets.filter(preset => preset.origin === 'custom')], defaults: {} };
  for (const mode of ['letter', 'box']) {
    const id = value.defaults[mode];
    if (id !== undefined && id !== null && typeof id !== 'string') throw new Error('Invalid saved profile default.');
    if (id) library.defaults[mode] = presetById(library, mode, id)?.id ?? id;
  }
  return library;
}

export function capturePreset(project, name) {
  return checkedPreset({ id: createUUID(), name: String(name).trim(), mode: project.activeMode, origin: 'custom', settings: editorSettings(project, project.activeMode) });
}
export const presetById = (library, mode, id) => library.presets.find(preset => preset.mode === mode && (preset.id === id || (preset.origin === 'built-in' && preset.id === `builtin-joint-${mode}-${id}`)));
export const settingsMatchPreset = (project, preset) => engineeringDigest(editorSettings(project, preset.mode)) === engineeringDigest(preset.settings);

/** Presets replace reusable settings while measured process, source and job records survive. */
export function applyPreset(project, value) {
  assertPlainData(value);
  const preset = checkedPreset(value), next = clone(project), editor = next.editors[preset.mode];
  for (const key of data.keys) editor[key] = clone(preset.settings[key]);
  if (preset.settings.joint) editor.joint = clone(preset.settings.joint);
  else delete editor.joint;
  if (preset.mode === 'letter') Object.assign(editor, { profiles: clone(preset.settings.profiles), activeProfile: preset.settings.activeProfile });
  else Object.assign(editor, clone(preset.settings.boxCorners));
  return validateProject(synchronizeLinks(next));
}
export function applyDefaultPresets(project, library) {
  for (const mode of ['letter', 'box']) {
    const preset = presetById(library, mode, library.defaults[mode]);
    if (preset) project = applyPreset(project, preset);
  }
  return project;
}
export function loadPresets(storage = globalThis.localStorage) {
  const raw = storage?.getItem(PRESET_KEY) ?? storage?.getItem('lightbox-manufacturing-presets-v1');
  return raw ? checkedLibrary(JSON.parse(raw)) : createPresetLibrary();
}
export function savePresets(value, storage = globalThis.localStorage) {
  const library = checkedLibrary(value);
  storage.setItem(PRESET_KEY, JSON.stringify({ ...library, presets: library.presets.filter(preset => preset.origin === 'custom') }));
  return library;
}

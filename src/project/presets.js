import data from './presetsData.json' with { type: 'json' };
import { clone, validateProject, assertPlainData } from './schema.js';
import { createUUID } from '../lighting/uuid.js';

export const PRESET_KEY = 'valofab-studio-presets-v1';
export const createPresetLibrary = () => ({ version: 6, presets: [...clone(data.letter), ...clone(data.box)], defaults: {} });
export function capturePreset(project, name) {
  const mode = project.activeMode;
  const editor = project.editors[mode];
  const settings = {};
  for (const key of data.keys) if (Object.hasOwn(editor, key)) settings[key] = clone(editor[key]);
  if (editor.joint) settings.joint = clone(editor.joint);
  if (mode === 'letter') {
    settings.profiles = clone(editor.profiles);
    settings.activeProfile = editor.activeProfile;
  } else settings.boxCorners = { chamferLength: editor.chamferLength, cornerTreatment: clone(editor.cornerTreatment), glassRelation: editor.glassRelation };
  return { id: createUUID(), name: String(name).trim().slice(0, 160), mode, origin: 'custom', settings };
}
export function applyPreset(project, preset) {
  assertPlainData(preset);
  if (preset.mode !== project.activeMode) throw new Error('This preset belongs to the other editor mode.');
  const next = clone(project);
  const editor = next.editors[next.activeMode];
  for (const key of data.keys) if (Object.hasOwn(preset.settings, key)) editor[key] = clone(preset.settings[key]);
  if (preset.settings.joint) editor.joint = clone(preset.settings.joint);
  else delete editor.joint;
  delete editor.jointProcess;
  if (next.activeMode === 'letter') {
    if (preset.settings.profiles) editor.profiles = clone(preset.settings.profiles);
    if (preset.settings.activeProfile) editor.activeProfile = preset.settings.activeProfile;
  } else if (preset.settings.boxCorners) Object.assign(editor, clone(preset.settings.boxCorners));
  validateProject(next);
  return next;
}
export function loadPresets(storage = globalThis.localStorage) {
  const raw = storage?.getItem(PRESET_KEY) ?? storage?.getItem('lightbox-manufacturing-presets-v1');
  if (!raw) return createPresetLibrary();
  const value = JSON.parse(raw);
  assertPlainData(value);
  if (![1, 2, 3, 4, 5, 6].includes(value.version) || !Array.isArray(value.presets)) throw new Error('The preset library needs a compatible Valofab version.');
  return { ...value, version: 6 };
}
export function savePresets(library, storage = globalThis.localStorage) {
  assertPlainData(library);
  if (library.version !== 6 || !Array.isArray(library.presets)) throw new Error('Invalid preset library.');
  storage.setItem(PRESET_KEY, JSON.stringify(library));
}

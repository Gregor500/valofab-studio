import { asPortable, assertPlainData, clone, createProject, emptyContext, nowISO, parsePortable, validateProject, validatePortable, engineeringDigest } from './schema.js';
import { createUUID } from '../lighting/uuid.js';
import { invalidateChangedBackingEntries } from './entryHoleSettings.js';
import { clearSourceBoundLighting, invalidateToggledLighting, invalidateChangedEngraving, invalidateChangedDrainage, invalidateChangedLightingAcceptance } from './lightingLifecycle.js';

const MAX_HISTORY = 40;
const MAX_HISTORY_BYTES = 32 * 1024 * 1024;
const freeze = value => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(freeze);
  }
  return value;
};

function synchronizeLinks(project) {
  for (const mode of ['letter', 'box']) {
    const editor = project.editors[mode];
    const active = mode === 'letter' ? editor.profiles[editor.activeProfile] : editor;
    if (editor.glassRouterLinkedToChamfer && active.cornerTreatment?.kind === 'chamfer') editor.glassRouterBitDiameter = active.chamferLength;
  }
}

function invalidatePhysicalChanges(before, after, acceptedMode, acceptedFeatures, acceptedBacking) {
  const entries = invalidateChangedBackingEntries(before, after, acceptedBacking);
  const toggled = invalidateToggledLighting(before, entries);
  const engraving = invalidateChangedEngraving(before, toggled);
  const drainage = invalidateChangedDrainage(before, engraving, acceptedBacking);
  return invalidateChangedLightingAcceptance(before, drainage, acceptedMode, acceptedFeatures);
}

/** Committed state, revision and history share one owner. Pointer ghosts belong to the view. */
export class ProjectStore {
  #portable;
  #past = [];
  #future = [];
  #listeners = new Set();
  #revision = 0;
  #group = null;
  #drafts = new Map();

  constructor(value = createProject()) {
    this.#portable = freeze(parsePortable(value));
  }

  getSnapshot = () => this.#portable.project;
  subscribe = listener => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };
  get snapshot() {
    return this.getSnapshot();
  }
  get portable() {
    return this.#portable;
  }
  get revision() {
    return this.#revision;
  }
  get canUndo() {
    return this.#past.length > 0;
  }
  get canRedo() {
    return this.#future.length > 0;
  }
  get undoLabel() {
    return this.#past.at(-1)?.label ?? '';
  }
  get redoLabel() {
    return this.#future.at(-1)?.label ?? '';
  }
  get history() {
    return this.#past.map(entry => ({ label: entry.label, time: entry.time }));
  }
  get versions() {
    return this.#portable.revisions;
  }
  get sourceContext() {
    return this.#portable.sourceContext;
  }

  #notify() {
    this.#revision++;
    for (const listener of this.#listeners) listener();
  }

  #record(before, after, label) {
    const bytes = new TextEncoder().encode(JSON.stringify(before) + JSON.stringify(after)).length;
    this.#past.push({ before, after, label, bytes, time: nowISO() });
    let total = this.#past.reduce((sum, entry) => sum + entry.bytes, 0);
    while (this.#past.length > MAX_HISTORY || (total > MAX_HISTORY_BYTES && this.#past.length)) {
      total -= this.#past.shift().bytes;
    }
    this.#future = [];
  }

  transact(label, mutateDraft, { expectedRevision = this.#revision, context, preserveDrafts = true, acceptedMode, acceptedFeatures, acceptedBacking } = {}) {
    if (expectedRevision !== this.#revision) throw new Error('The job changed before this edit could apply.');
    const before = this.#portable;
    const draft = clone(before.project);
    const result = mutateDraft(draft);
    let project = result?.format === 'lightbox-project-core' ? result : draft;
    assertPlainData(project);
    synchronizeLinks(project);
    validateProject(project);
    project = invalidatePhysicalChanges(before.project, project, acceptedMode, acceptedFeatures, acceptedBacking);
    // Timestamps do not turn an otherwise identical command into a new revision.
    const compared = { ...project, updatedAt: before.project.updatedAt };
    const nextContext = context ?? before.sourceContext;
    if (engineeringDigest(compared) === engineeringDigest(before.project) && engineeringDigest(nextContext) === engineeringDigest(before.sourceContext)) return false;
    project.updatedAt = nowISO();
    const after = freeze({ ...clone(before), project, sourceContext: clone(nextContext) });
    if (!this.#group) this.#record(before, after, label || 'Edit job');
    this.#portable = after;
    if (!preserveDrafts) this.#drafts.clear();
    this.#notify();
    return true;
  }

  updateEditor(label, mutate, options) {
    return this.transact(label, project => mutate(project.editors[project.activeMode], project), options);
  }

  begin(label) {
    if (this.#group) throw new Error('An edit transaction is already active.');
    this.#group = { label, before: this.#portable };
  }
  end() {
    const group = this.#group;
    this.#group = null;
    if (group && group.before !== this.#portable) this.#record(group.before, this.#portable, group.label);
  }
  cancelGroup() {
    const group = this.#group;
    this.#group = null;
    if (group && group.before !== this.#portable) {
      this.#portable = group.before;
      this.#notify();
    }
  }

  undo = () => {
    if (this.#group) this.cancelGroup();
    const entry = this.#past.pop();
    if (!entry) return false;
    this.#future.push(entry);
    this.#portable = this.#historySnapshot(entry.before);
    this.#drafts.clear();
    this.#notify();
    return true;
  };
  redo = () => {
    const entry = this.#future.pop();
    if (!entry) return false;
    this.#past.push(entry);
    this.#portable = this.#historySnapshot(entry.after);
    this.#drafts.clear();
    this.#notify();
    return true;
  };

  #historySnapshot(portable) {
    return freeze({ ...portable, revisions: this.#portable.revisions, project: invalidatePhysicalChanges(this.#portable.project, clone(portable.project)) });
  }

  /** Parsing finishes first; a rejected replacement cannot clear current drafts. */
  replace(value, { expectedRevision = this.#revision, keepHistory = false } = {}) {
    const parsed = parsePortable(value);
    const portable = freeze({ ...parsed, project: invalidatePhysicalChanges(this.#portable.project, parsed.project) });
    if (expectedRevision !== this.#revision) throw new Error('The job changed before replacement completed.');
    if (keepHistory) this.#record(this.#portable, portable, 'Open job');
    else {
      this.#past = [];
      this.#future = [];
    }
    this.#portable = portable;
    this.#group = null;
    this.#drafts.clear();
    this.#notify();
  }

  setDraft(key, value) {
    this.#drafts.set(key, value);
  }
  getDraft(key) {
    return this.#drafts.get(key);
  }
  discardDraft(key) {
    this.#drafts.delete(key);
  }
  cancelDrafts() {
    this.#drafts.clear();
  }

  addVersion(name, kind = 'named') {
    if (!['named', 'before-restore'].includes(kind)) throw new Error('Invalid version kind.');
    const label = String(name).trim();
    if (!label || label.length > 160) throw new Error('Enter a version name of 1–160 characters.');
    const revision = { id: createUUID(), name: label, kind, savedAt: nowISO(), snapshot: { project: clone(this.#portable.project), sourceContext: clone(this.#portable.sourceContext) } };
    const maximum = kind === 'named' ? 20 : 5;
    const retained = this.#portable.revisions.filter(item => item.kind === kind).slice(-(maximum - 1));
    const revisions = [...this.#portable.revisions.filter(item => item.kind !== kind), ...retained, revision];
    this.#portable = freeze({ ...this.#portable, project: clone(this.#portable.project), revisions });
    this.#notify();
    return revision.id;
  }

  deleteVersion(id) {
    const revisions = this.#portable.revisions.filter(item => item.id !== id);
    if (revisions.length === this.#portable.revisions.length) return false;
    this.#portable = freeze({ ...this.#portable, project: clone(this.#portable.project), revisions });
    this.#notify();
    return true;
  }

  /** A destructive follow-up may start only after this exact revision is durable. */
  async checkpoint(name, persist, kind = 'named') {
    if (typeof persist !== 'function') throw new Error('A durable save is required before continuing.');
    const id = this.addVersion(name, kind);
    const revision = this.#revision;
    await persist(this.#portable);
    if (revision !== this.#revision) throw new Error('The job changed while its recovery version was saving. Try again.');
    return Object.freeze({ id, revision });
  }

  async restoreVersion(id, persist) {
    const revision = this.#portable.revisions.find(item => item.id === id);
    if (!revision) throw new Error('This saved version no longer exists.');
    validateProject(revision.snapshot.project);
    await this.checkpoint('Before restoring ' + revision.name, persist, 'before-restore');
    const before = this.#portable;
    const after = freeze({ ...clone(this.#portable), project: invalidatePhysicalChanges(before.project, clone(revision.snapshot.project)), sourceContext: clone(revision.snapshot.sourceContext) });
    this.#record(before, after, 'Restore ' + revision.name);
    this.#portable = after;
    this.#drafts.clear();
    this.#notify();
  }

  /** Add source bytes and provenance only with a successful import transaction. */
  importSource({ borders, record, asset, expectedRevision = this.#revision }) {
    if (expectedRevision !== this.#revision) throw new Error('Import became stale. The current drawing was retained.');
    const candidate = clone(this.#portable);
    const editor = candidate.project.editors.letter;
    editor.borders = clone(borders);
    editor.isImported = true;
    editor.vinylRegions = [];
    editor.manualRearFrameLines = [];
    delete editor.pointLayout;
    delete editor.ledManufacturing;
    editor.lighting = clearSourceBoundLighting(editor.lighting);
    editor.backingEntries = { enabled: false, holes: [] };
    editor.backingDrainage = { enabled: false, installationDownDeg: null, cutouts: [] };
    editor.installation = { routes: [], componentMarks: [] };
    candidate.project.activeMode = 'letter';
    candidate.project.updatedAt = nowISO();
    candidate.sourceContext = record ? { importIds: [record.id], legacyBorderIds: [] } : { importIds: [], legacyBorderIds: borders.map(value => value.id) };
    if (record) candidate.provenance.imports.push(clone(record));
    if (asset && !candidate.provenance.assets.some(value => value.id === asset.id)) candidate.provenance.assets.push(clone(asset));
    candidate.project = invalidatePhysicalChanges(this.#portable.project, candidate.project);
    validatePortable(candidate);
    const after = freeze(candidate);
    this.#record(this.#portable, after, 'Import drawing');
    this.#portable = after;
    this.#drafts.clear();
    this.#notify();
  }
}

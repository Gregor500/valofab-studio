import { assertPlainData, clone, createProject, nowISO, parsePortable, validateProject, validatePortable, serializePortable, engineeringDigest, synchronizeLinks } from './schema.js';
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
  #pending = false;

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
    before = { project: before.project, sourceContext: before.sourceContext };
    after = { project: after.project, sourceContext: after.sourceContext };
    const bytes = new TextEncoder().encode(JSON.stringify(before) + JSON.stringify(after)).length;
    this.#past.push({ before, after, label, bytes, time: nowISO() });
    let total = this.#past.reduce((sum, entry) => sum + entry.bytes, 0);
    while (this.#past.length > MAX_HISTORY || (total > MAX_HISTORY_BYTES && this.#past.length > 1)) {
      total -= this.#past.shift().bytes;
    }
    this.#future = [];
  }

  transact(label, mutateDraft, { expectedRevision = this.#revision, context, preserveDrafts = true, acceptedMode, acceptedFeatures, acceptedBacking } = {}) {
    this.#writable();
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
    const after = freeze({ ...before, project, sourceContext: clone(nextContext) });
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
    this.#writable();
    if (this.#group) throw new Error('An edit transaction is already active.');
    this.#group = { label, before: this.#portable };
  }
  end() {
    this.#writable();
    const group = this.#group;
    this.#group = null;
    if (group && group.before !== this.#portable) this.#record(group.before, this.#portable, group.label);
  }
  cancelGroup() {
    this.#writable();
    const group = this.#group;
    this.#group = null;
    if (group && group.before !== this.#portable) {
      this.#portable = group.before;
      this.#notify();
    }
  }

  #travel(backward) {
    this.#writable();
    if (backward && this.#group) this.cancelGroup();
    const source = backward ? this.#past : this.#future, target = backward ? this.#future : this.#past;
    const entry = source.pop();
    if (!entry) return false;
    target.push(entry);
    this.#portable = this.#historySnapshot(entry[backward ? 'before' : 'after']);
    this.#drafts.clear();
    this.#notify();
    return true;
  }
  undo = () => this.#travel(true);
  redo = () => this.#travel(false);

  #historySnapshot(portable) {
    return freeze({ ...this.#portable, ...portable, project: invalidatePhysicalChanges(this.#portable.project, clone(portable.project)) });
  }

  #writable() {
    if (this.#pending) throw new Error('A durable save is in progress. Wait before editing.');
  }

  #publish(portable, action, label) {
    if (action === 'replace') {
      this.#past = [];
      this.#future = [];
    }
    if (action === 'edit') this.#record(this.#portable, portable, label);
    this.#portable = portable;
    if (action !== 'metadata') {
      this.#group = null;
      this.#drafts.clear();
    }
    this.#notify();
  }

  /** Private candidates become visible only after both outgoing and incoming saves commit. */
  async #persist(candidate, persist, action, label) {
    this.#writable();
    if (this.#group || typeof persist !== 'function') throw new Error('Finish the edit and provide a durable save before continuing.');
    serializePortable(candidate, { pretty: false });
    const portable = freeze(candidate);
    this.#pending = true;
    try {
      await persist(this.#portable);
      await persist(portable);
      this.#publish(portable, action, label);
    } finally {
      this.#pending = false;
    }
  }

  /** Parsing finishes first; a rejected replacement cannot clear current drafts. */
  replace(value, { expectedRevision = this.#revision, keepHistory = false } = {}) {
    this.#writable();
    const parsed = parsePortable(value);
    const portable = freeze({ ...parsed, project: invalidatePhysicalChanges(this.#portable.project, parsed.project) });
    if (expectedRevision !== this.#revision) throw new Error('The job changed before replacement completed.');
    this.#publish(portable, keepHistory ? 'edit' : 'replace', 'Open job');
  }

  async replaceDurably(value, persist, { expectedRevision = this.#revision } = {}) {
    const parsed = parsePortable(value);
    if (expectedRevision !== this.#revision) throw new Error('The job changed before replacement completed.');
    return this.#persist({ ...parsed, project: invalidatePhysicalChanges(this.#portable.project, parsed.project) }, persist, 'replace');
  }

  setDraft(key, value) {
    this.#writable();
    this.#drafts.set(key, value);
  }
  getDraft(key) {
    return this.#drafts.get(key);
  }
  discardDraft(key) {
    this.#writable();
    this.#drafts.delete(key);
  }
  cancelDrafts() {
    this.#writable();
    this.#drafts.clear();
  }

  #version(name, kind) {
    this.#writable();
    if (!['named', 'before-restore'].includes(kind)) throw new Error('Invalid version kind.');
    const label = String(name).trim();
    if (!label || label.length > 160) throw new Error('Enter a version name of 1–160 characters.');
    const revision = { id: createUUID(), name: label, kind, savedAt: nowISO(), snapshot: { project: clone(this.#portable.project), sourceContext: clone(this.#portable.sourceContext) } };
    const maximum = kind === 'named' ? 20 : 5;
    if (this.#portable.revisions.filter(item => item.kind === kind).length >= maximum) throw new Error(`The ${maximum} ${kind} version limit is reached. Download and delete a saved version before adding another.`);
    return revision;
  }

  async deleteVersion(id, persist) {
    this.#writable();
    const revisions = this.#portable.revisions.filter(item => item.id !== id);
    if (revisions.length === this.#portable.revisions.length) return false;
    await this.#persist({ ...this.#portable, project: clone(this.#portable.project), revisions }, persist, 'metadata');
    return true;
  }

  /** A destructive follow-up may start only after this exact revision is durable. */
  async checkpoint(name, persist, kind = 'named') {
    const version = this.#version(name, kind);
    await this.#persist({ ...this.#portable, project: clone(this.#portable.project), revisions: [...this.#portable.revisions, version] }, persist, 'metadata');
    return Object.freeze({ id: version.id, revision: this.#revision });
  }

  async restoreVersion(id, persist) {
    const revision = this.#portable.revisions.find(item => item.id === id);
    if (!revision) throw new Error('This saved version no longer exists.');
    const recovery = this.#version(('Before restoring ' + revision.name).slice(0, 160), 'before-restore');
    await this.#persist({ ...this.#portable, revisions: [...this.#portable.revisions, recovery], project: invalidatePhysicalChanges(this.#portable.project, clone(revision.snapshot.project)), sourceContext: clone(revision.snapshot.sourceContext) }, persist, 'edit', 'Restore ' + revision.name);
  }

  /** Add source bytes and provenance only with a successful import transaction. */
  importSource({ borders, record, asset, expectedRevision = this.#revision }) {
    this.#writable();
    if (expectedRevision !== this.#revision) throw new Error('Import became stale. The current drawing was retained.');
    const candidate = { ...this.#portable, project: clone(this.#portable.project), provenance: { ...this.#portable.provenance, assets: [...this.#portable.provenance.assets], imports: [...this.#portable.provenance.imports] } };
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
    this.#publish(after, 'edit', 'Import drawing');
  }
}

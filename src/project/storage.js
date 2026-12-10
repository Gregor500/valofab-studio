import { parsePortable, serializePortable, clone, nowISO } from './schema.js';

export class StorageConflictError extends Error {
  constructor() {
    super('Another tab saved a newer revision. Download your current job before reopening the saved copy.');
    this.name = 'StorageConflictError';
  }
}

/** Separate database prevents this new app from overwriting the Classic recovery store. */
export class BrowserStorage {
  constructor({ name = 'valofab-studio-projects-v1', indexedDB = globalThis.indexedDB } = {}) {
    this.name = name;
    this.indexedDB = indexedDB;
    this.database = null;
    this.ready = false;
    this.corrupt = false;
  }
  async open() {
    if (this.database) return this.database;
    if (!this.indexedDB) throw new Error('Browser storage is unavailable. Download a portable job to keep your work.');
    return new Promise((resolve, reject) => {
      const request = this.indexedDB.open(this.name, 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains('jobs')) request.result.createObjectStore('jobs');
      };
      request.onerror = () => reject(new Error('Cannot open local job storage.'));
      request.onblocked = () => reject(new Error('Close the other tab before upgrading local job storage.'));
      request.onsuccess = () => {
        this.database = request.result;
        this.database.onversionchange = () => {
          this.database.close();
          this.database = null;
          this.ready = false;
        };
        resolve(this.database);
      };
    });
  }
  async readRaw(key = 'current') {
    const database = await this.open();
    return new Promise((resolve, reject) => {
      const request = database.transaction('jobs', 'readonly').objectStore('jobs').get(key);
      request.onsuccess = () => resolve(request.result ?? null);
      request.onerror = () => reject(new Error('Cannot read the saved local job.'));
    });
  }
  async load() {
    const raw = await this.readRaw();
    if (!raw) {
      this.ready = true;
      return null;
    }
    try {
      const portable = parsePortable(raw.portable ?? raw.document ?? raw);
      if (!Number.isInteger(raw.revision) || raw.revision < 0) throw new Error('Saved revision is malformed.');
      this.ready = true;
      return { portable, revision: raw.revision, savedAt: raw.savedAt };
    } catch (error) {
      this.corrupt = true;
      this.ready = false;
      const failure = new Error('The saved job needs recovery. It has not been overwritten. ' + error.message);
      failure.raw = raw;
      throw failure;
    }
  }
  async save(portable, expectedRevision = 0) {
    if (!this.ready || this.corrupt) throw new Error('Read or recover existing storage before saving.');
    // Validate before entering the atomic IndexedDB transaction.
    const value = JSON.parse(serializePortable(portable, { pretty: false }));
    const database = await this.open();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction('jobs', 'readwrite');
      const store = transaction.objectStore('jobs');
      let error;
      let nextRevision;
      const request = store.get('current');
      request.onsuccess = () => {
        try {
          const current = request.result, revision = current?.revision ?? 0;
          if (revision !== expectedRevision) throw new StorageConflictError();
          nextRevision = revision + 1;
          if (current) store.put(current, 'previous');
          store.put({ portable: value, revision: nextRevision, savedAt: nowISO(), writer: 'valofab-studio-1', schemaVersion: 12 }, 'current');
        } catch (failure) {
          error = failure;
          transaction.abort();
        }
      };
      transaction.oncomplete = () => resolve(nextRevision);
      transaction.onabort = transaction.onerror = () => reject(error || transaction.error || new Error('Local save failed. Download the current job to keep your work.'));
    });
  }
  async recoverPrevious() {
    const previous = await this.readRaw('previous');
    if (!previous) throw new Error('No previous local save is available.');
    return { portable: parsePortable(previous.portable), revision: previous.revision, savedAt: previous.savedAt };
  }
  async listLegacyStores() {
    if (!this.indexedDB?.databases) return [];
    const databases = await this.indexedDB.databases();
    return databases.filter(value => ['lightbox-local-projects', 'lightbox-local-projects-v2'].includes(value.name));
  }
  close() {
    this.database?.close();
    this.database = null;
    this.ready = false;
  }
}

/** Serializes autosaves; no late request can publish an earlier in-memory snapshot. */
export function attachAutosave(store, storage, { delay = 400, revision = 0, saved, onStatus = () => {} } = {}) {
  let savedRevision = revision;
  let timer;
  let disposed = false;
  let queue = Promise.resolve();
  let lastSaved = saved;
  const flush = (portable = store.portable) => {
    clearTimeout(timer);
    queue = queue
      .then(async () => {
        if (disposed) throw new Error('The storage owner is closed. Reopen the job before saving.');
        if (lastSaved === portable) return;
        onStatus('saving');
        savedRevision = await storage.save(clone(portable), savedRevision);
        if (disposed) throw new Error('The storage owner closed before activation.');
        lastSaved = Object.isFrozen(portable) ? portable : undefined;
        onStatus('saved');
      })
      .catch(error => {
        onStatus('error', error);
        throw error;
      });
    // Preserve the rejected flush for callers, while avoiding unhandled UI event promises.
    queue.catch(() => {});
    return queue;
  };
  const unsubscribe = store.subscribe(() => {
    clearTimeout(timer);
    if (store.portable === lastSaved) return;
    onStatus('unsaved');
    timer = setTimeout(flush, delay);
  });
  return {
    flush,
    get revision() {
      return savedRevision;
    },
    dispose() {
      clearTimeout(timer);
      unsubscribe();
      disposed = true;
    },
  };
}

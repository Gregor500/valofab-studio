/* Standalone read-only recovery. No editor, schema migration, geometry or default autosave is imported. */
const namespaces = { studio: ['valofab-studio-projects-v1'], classic: ['lightbox-local-projects-v2', 'lightbox-local-projects'] };
const keys = ['current', 'previous', 'legacyBackup'];
const status = document.getElementById('status'), records = document.getElementById('records'), cancelButton = document.getElementById('cancel');
let operation = null, serial = 0, rosterRevision = 0;
function report(message, error = false) {
  status.textContent = message;
  status.dataset.error = String(error);
}
function element(tag, text, parent) {
  const node = document.createElement(tag);
  node.textContent = text;
  parent?.append(node);
  return node;
}
function button(text, parent, click) {
  const node = element('button', text, parent);
  node.onclick = click;
  return node;
}
function cancel() {
  if (operation) {
    clearTimeout(operation.timer);
    operation.worker.terminate();
    operation = null;
  }
  cancelButton.disabled = true;
}
function save(bytes, name, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([bytes], { type })), anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function openExisting(name) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name);
    let absent = false;
    request.onupgradeneeded = () => {
      absent = true;
      request.transaction.abort();
    };
    request.onerror = () => (absent ? resolve(null) : reject(request.error));
    request.onblocked = () => reject(Error('Close other Valofab tabs, then try recovery again.'));
    request.onsuccess = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains('jobs')) {
        database.close();
        resolve(null);
      } else resolve(database);
    };
  });
}
async function readNamespace(name) {
  const database = await openExisting(name);
  if (!database) return [];
  try {
    const store = database.transaction('jobs', 'readonly').objectStore('jobs');
    return await Promise.all(
      keys.map(
        key =>
          new Promise((resolve, reject) => {
            const request = store.get(key);
            request.onsuccess = () => resolve({ name, key, value: request.result });
            request.onerror = () => reject(request.error);
          }),
      ),
    );
  } finally {
    database.close();
  }
}
function inspect(record, target = null) {
  if (operation) {
    report('Finish or cancel the current inspection first.', true);
    return;
  }
  let worker;
  try {
    const source = globalThis.__VALOFAB_RECOVERY_WORKER_SOURCE__;
    if (source) {
      const url = URL.createObjectURL(new Blob([source], { type: 'application/javascript' }));
      try {
        worker = new Worker(url);
      } finally {
        URL.revokeObjectURL(url);
      }
    } else worker = new Worker('recovery-worker.js');
  } catch {
    report('Inspection is unavailable. Download the original retained job.', true);
    return;
  }
  const owned = { worker, id: ++serial, target };
  operation = owned;
  cancelButton.disabled = false;
  owned.timer = setTimeout(() => {
    if (operation === owned) {
      cancel();
      report('Inspection exceeded 15 seconds. The original job is still downloadable.', true);
    }
  }, 15000);
  report(target ? 'Preparing the selected retained artifact…' : 'Inspecting retained versions and originals…');
  worker.onerror = () => {
    if (operation === owned) {
      cancel();
      report('Inspection could not start. Download the original retained job.', true);
    }
  };
  worker.onmessage = event => {
    if (operation !== owned || event.data?.id !== owned.id) return;
    try {
      const reply = event.data;
      if (reply.error) throw Error(reply.error);
      if (!target) {
        if (!Array.isArray(reply.descriptors) || reply.descriptors.length > 281 || new TextEncoder().encode(JSON.stringify(reply.descriptors)).length > 2 * 1024 * 1024) throw Error('Recovery metadata exceeds its safe bounds.');
        record.artifacts.replaceChildren();
        for (const descriptor of reply.descriptors) {
          if (!['original', 'version'].includes(descriptor.kind) || !Number.isSafeInteger(descriptor.index) || descriptor.index < 0 || typeof descriptor.name !== 'string') throw Error('Malformed recovery metadata.');
          const row = element('div', '', record.artifacts);
          row.className = 'artifact';
          element('strong', descriptor.name, row);
          element('small', descriptor.kind === 'original' ? 'Retained original drawing' : 'Saved version · ' + (descriptor.savedAt || ''), row);
          button('Download ' + descriptor.kind, row, () => inspect(record, descriptor));
        }
        cancel();
        report(reply.descriptors.length ? 'Retained artifacts are ready to download.' : 'This record has no inspectable saved versions or originals.');
      } else {
        const bytes = typeof reply.text === 'string' ? new TextEncoder().encode(reply.text) : reply.bytes;
        if (!(bytes instanceof ArrayBuffer) && !(bytes instanceof Uint8Array)) throw Error('Malformed recovered artifact.');
        if (bytes.byteLength > (target.kind === 'original' ? 10 : 20) * 1024 * 1024) throw Error('Recovered artifact exceeds its size limit.');
        const filename = String(reply.filename || 'recovered-job.lightbox.json')
          .replace(/[^a-zA-Z0-9._ -]/g, '-')
          .slice(0, 160);
        if (operation !== owned) return;
        save(bytes, filename, target.kind === 'original' ? 'application/dxf' : 'application/json');
        cancel();
        report('Retained artifact downloaded.');
      }
    } catch (error) {
      cancel();
      report(error.message + ' The original retained job is still available.', true);
    }
  };
  worker.postMessage({ id: owned.id, text: record.text, target });
}
async function scan() {
  cancel();
  const revision = ++rosterRevision;
  records.replaceChildren();
  report('Reading retained records…');
  const selected = namespaces[document.getElementById('namespace').value];
  const found = await Promise.allSettled(selected.map(readNamespace));
  if (revision !== rosterRevision) return;
  let count = 0;
  const failures = [];
  for (const result of found) {
    if (result.status === 'rejected') {
      failures.push(result.reason?.message || 'Browser storage unavailable.');
      continue;
    }
    for (const saved of result.value) {
      if (saved.value == null) continue;
      const raw = saved.value, text = typeof raw === 'string' ? raw : typeof raw.text === 'string' ? raw.text : JSON.stringify(raw.portable ?? raw.document ?? raw);
      const card = element('section', '', records), record = { text, artifacts: document.createElement('div') };
      count++;
      element('h2', saved.key === 'current' ? 'Current saved job' : saved.key === 'previous' ? 'Previous saved job' : 'Legacy backup', card);
      element('small', saved.name + (Number.isSafeInteger(raw.revision) ? ' · revision ' + raw.revision : ''), card);
      button('Download retained job', card, () => {
        cancel();
        save(text, 'retained-job.lightbox.json');
        report('Exact retained job downloaded.');
      });
      button('Inspect versions & originals', card, () => inspect(record));
      card.append(record.artifacts);
    }
  }
  report(failures.length ? failures.join(' ') : count ? `${count} retained record${count === 1 ? '' : 's'}.` : 'No retained jobs were found in this workspace.', failures.length > 0);
}
cancelButton.onclick = () => {
  cancel();
  report('Inspection cancelled. Saved records are unchanged.');
};
document.getElementById('refresh').onclick = scan;
document.getElementById('namespace').onchange = scan;
window.addEventListener('pagehide', cancel);
scan().catch(error => report(error.message, true));

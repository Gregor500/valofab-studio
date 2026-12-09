import { geometryInput } from './core.js';
import { engineeringDigest } from './digest.js';

let sequence = 0;
const receipts = new WeakMap();

export function isVerifiedGeometry(model, project) {
  const receipt = receipts.get(model);
  return !!receipt && receipt.digest === engineeringDigest(geometryInput(project));
}

/** Request ownership, cancellation and deadline are terminal, including late replies. */
export function runNativeTask(type, project, options = {}) {
  const importing = type === 'inspect-import' || type === 'parse-import';
  if (!importing && type !== 'geometry' && type !== 'packet') return Promise.reject(new Error('Unknown geometry worker task.'));
  if (importing && (typeof project?.text !== 'string' || project.text.length > 20 * 1024 * 1024 || new TextEncoder().encode(project.text).length > 20 * 1024 * 1024)) return Promise.reject(new Error('DXF import exceeds the 20 MiB source capacity.'));
  const input = importing ? { text: project.text, options: project.options || {} } : geometryInput(project), digest = engineeringDigest(input), id = `native-${++sequence}`;
  if (typeof Worker === 'undefined') return Promise.reject(new Error('Exact geometry needs a browser worker. No unverified main-thread fallback is used.'));
  if (options.signal?.aborted) return Promise.reject(new DOMException('Cancelled', 'AbortError'));
  const source = globalThis.__VALOFAB_NATIVE_WORKER_SOURCE__;
  const blobUrl = source ? URL.createObjectURL(new Blob([source], { type: 'application/javascript' })) : null;
  const worker = new Worker(blobUrl || new URL('native-worker.js', document.baseURI), blobUrl ? undefined : { type: 'module' });
  return new Promise((resolve, reject) => {
    let settled = false;
    const cleanup = () => {
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', abort);
      worker.terminate();
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      cleanup();
      error ? reject(error) : resolve(value);
    };
    const abort = () => finish(new DOMException('Cancelled', 'AbortError'));
    const timer = setTimeout(() => finish(new Error('The exact geometry request reached its 90-second deadline. Current project data was preserved.')), 90000);
    options.signal?.addEventListener('abort', abort, { once: true });
    worker.onerror = event => finish(new Error(event.message || 'The exact geometry worker failed.'));
    worker.onmessage = ({ data }) => {
      if (settled || data.id !== id || data.digest !== digest) return;
      if (data.error) {
        const error = new Error(data.error.message);
        error.code = data.error.code;
        finish(error);
        return;
      }
      if (data.geometry) receipts.set(data.geometry, { digest, id });
      if (data.result?.geometry) receipts.set(data.result.geometry, { digest, id });
      if (type === 'geometry') {
        receipts.set(data.result, { digest, id });
        finish(null, data.result);
      } else finish(null, data.result);
    };
    worker.postMessage({ id, type, input, digest, scope: options.scope || 'production', assetBase: document.baseURI, nativeAssets: importing ? null : globalThis.__VALOFAB_NATIVE_ASSET_URLS__?.() || null, ...(importing ? {} : { project }) });
  });
}

export const buildGeometryExact = (project, options = {}) => runNativeTask('geometry', project, options);

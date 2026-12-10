import { geometryInput } from './core.js';
import { engineeringDigest } from './digest.js';
import { boundedDigest, checkDeadline, requestDigest, resultDigest, nativeNow, intersectDeadlines, advanceNativePhase } from './native-protocol.js';

let sequence = 0;
const receipts = new WeakMap(), families = new Map();
const familyKey = input => engineeringDigest(input.text !== undefined ? { text: input.text } : { job: input.jobId || 'local', mode: input.mode, source: input.source.contours.map(c => ({ id: c.id, native: c.native })) });
export function resetNativePreparation(project) {
  const key = familyKey(project?.text !== undefined ? project : geometryInput(project)), family = families.get(key);
  if (family) {
    family.revoked = true;
    for (const cancel of family.active) cancel();
    families.delete(key);
  }
}
export function isVerifiedGeometry(model, project) {
  try {
    const receipt = receipts.get(model);
    return !!receipt && !receipt.family.revoked && receipt.project === project && receipt.digest === boundedDigest(geometryInput(project)) && receipt.content === boundedDigest(model);
  } catch {
    return false;
  }
}

/** A source family survives failed/cancelled retries; explicit reset revokes its receipts. */
export async function runNativeTask(type, project, options = {}) {
  const started = { mono: nativeNow(), wall: Date.now() }, importing = type === 'inspect-import' || type === 'parse-import';
  if (!importing && type !== 'geometry' && type !== 'packet') throw Error('Unknown geometry worker task.');
  const scope = options.scope || 'production';
  if (!['production', 'inspection'].includes(scope)) throw Error('Unknown packet scope.');
  const initial = { mono: started.mono + (importing ? 131072 : 90000), wall: started.wall + (importing ? 131072 : 90000) };
  const ownerDigest = boundedDigest(project);
  if (importing && typeof project.text !== 'string') throw Error('DXF import requires bounded text.');
  const input = importing ? { text: project.text, options: project.options || {} } : geometryInput(project), inputDigest = boundedDigest(input), key = familyKey(input), id = 'native-' + ++sequence;
  let family = families.get(key);
  if (!family || (!importing && family.completed && family.input !== inputDigest)) {
    if (family) family.revoked = true;
    family = { mono: started.mono + (importing ? 131072 : 240000), wall: started.wall + (importing ? 131072 : 240000), phases: { source: initial }, active: new Set(), input: inputDigest, completed: false, revoked: false };
    families.set(key, family);
  }
  if (!importing && family.completed) family.phases = { source: initial };
  family.completed = false;
  const deadline = intersectDeadlines(initial, family, family.phases.source);
  let phase = { name: 'source', index: 0, deadline };
  checkDeadline(deadline);
  if (typeof Worker === 'undefined') throw Error('Exact geometry needs a browser worker. No unverified main-thread fallback is used.');
  if (options.signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
  const data = { id, type, scope, input, deadline, owner: { mono: family.mono, wall: family.wall }, leases: { ...family.phases }, ...(importing ? {} : { project }) }, digest = requestDigest(data), source = globalThis.__VALOFAB_NATIVE_WORKER_SOURCE__;
  const blobUrl = source ? URL.createObjectURL(new Blob([source], { type: 'application/javascript' })) : null;
  let worker;
  try {
    checkDeadline(deadline);
    worker = new Worker(blobUrl || new URL('native-worker.js', document.baseURI), blobUrl ? undefined : { type: 'module' });
  } catch (error) {
    if (blobUrl) URL.revokeObjectURL(blobUrl);
    throw error;
  }
  return new Promise((resolve, reject) => {
    let settled = false, timer;
    const abort = () => finish(new DOMException('Cancelled', 'AbortError'));
    const check = () => {
      checkDeadline(phase.deadline);
      if (family.revoked || options.signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
    };
    const cleanup = () => {
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', abort);
      family.active.delete(abort);
      worker.onmessage = worker.onerror = null;
      try {
        worker.terminate();
      } finally {
        if (blobUrl) URL.revokeObjectURL(blobUrl);
      }
    };
    const finish = (error, value, geometry, content, transfer) => {
      if (settled) return;
      settled = true;
      try {
        if (!error) check();
      } catch (failure) {
        error = failure;
      }
      try {
        cleanup();
        if (!error) {
          check();
          if (ownerDigest !== boundedDigest(project)) throw Error('The native task owner changed before publication.');
          if (transfer !== resultDigest(type, value)) throw Error('Native result changed during publication.');
          check();
          family.completed = family.active.size === 0;
          family.input = inputDigest;
          if (geometry) receipts.set(geometry, { project, digest: inputDigest, content, family });
        }
      } catch (failure) {
        family.revoked = true;
        error = failure;
      }
      error ? reject(error) : resolve(value);
    };
    family.active.add(abort);
    options.signal?.addEventListener('abort', abort, { once: true });
    const arm = () => {
      clearTimeout(timer);
      timer = setTimeout(() => finish(Object.assign(Error('The exact preparation deadline expired. Reset exact checks before retrying.'), { code: 'native_expired' })), Math.max(0, Math.min(phase.deadline.mono - nativeNow(), phase.deadline.wall - Date.now())));
    };
    arm();
    worker.onerror = event => finish(Error(event.message || 'The exact geometry worker failed.'));
    worker.onmessage = ({ data: reply }) => {
      if (settled) return;
      try {
        check();
        if (reply?.id !== id || reply.digest !== digest) throw Error('Native worker request binding changed.');
        if (reply.error) throw Object.assign(Error(reply.error.message), { code: reply.error.code, details: reply.error.details });
        if (reply.phase) {
          phase = advanceNativePhase(phase, reply.phase.name, family, family.phases, type, reply.phase.deadline);
          family.phases[phase.name] = phase.deadline;
          arm();
          return;
        }
        if (!importing && phase.name !== (type === 'packet' ? 'delivery' : 'finish')) throw Error('Native preparation phase inventory is incomplete.');
        if (reply.content !== resultDigest(type, reply.result)) throw Error('Native worker result content digest changed.');
        const geometry = type === 'geometry' ? reply.result : type === 'packet' ? reply.result.geometry : null;
        if (geometry && (geometry.fingerprint !== inputDigest || boundedDigest(geometry.input) !== inputDigest || geometry.manufacturing?.verified !== true)) throw Error('Native geometry verification binding is incomplete.');
        const content = geometry && boundedDigest(geometry);
        check();
        finish(null, reply.result, geometry, content, reply.content);
      } catch (error) {
        finish(error);
      }
    };
    try {
      check();
      worker.postMessage({ ...data, digest, assetBase: document.baseURI, nativeAssets: importing ? null : globalThis.__VALOFAB_NATIVE_ASSET_URLS__?.() || null });
      check();
    } catch (error) {
      finish(error);
    }
  });
}
export const buildGeometryExact = (project, options = {}) => runNativeTask('geometry', project, options);

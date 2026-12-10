import { createUUID } from './uuid.js';
import { preparePlacementRequest, acceptPreparedPlacement, validatePlacementReply, applyPlacementProposal } from './mapped/adapter.js';
import { lightingSnapshot } from './retained.js';

let cleanupBlocked = false;
/** Absolute ownership and time checks surround startup, decoding and teardown. */
export function runLightingWorker(payload, { signal, workerUrl = new URL('./centres-worker.js', globalThis.location?.href ?? 'http://localhost/'), isCurrent = () => true, deadlineMs = 10000, owner: identity = {}, read = reply => reply.result, onPrepared } = {}) {
  const maximum = payload.request?.generationPolicy === 'extended' || payload.options?.extended ? 30000 : 10000;
  const duration = Math.min(maximum, deadlineMs), monotonicEnd = performance.now() + duration, wallEnd = Date.now() + duration;
  return new Promise((resolve, reject) => {
    const owner = { ...identity, requestId: createUUID() };
    let worker, timer, settled = false, prepared = false;
    const check = () => {
      if (signal?.aborted) throw new DOMException('Calculation cancelled.', 'AbortError');
      if (!Number.isFinite(duration) || duration <= 0 || performance.now() >= monotonicEnd || Date.now() >= wallEnd) throw Error('Calculation reached its time limit. The current layout was retained.');
      if (!isCurrent()) throw Error('The job changed before calculation completed.');
      if (cleanupBlocked) throw Error('Calculation worker cleanup failed. Reload the app before starting another calculation.');
    };
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      try {
        if (worker) worker.onmessage = worker.onerror = worker.onmessageerror = null;
      } catch {
        cleanupBlocked = true;
      }
      try {
        worker?.terminate();
      } catch {
        cleanupBlocked = true;
      }
      try {
        check();
      } catch (failure) {
        error ||= failure;
      }
      if (error) reject(error);
      else resolve(value);
    };
    const abort = () => finish(new DOMException('Calculation cancelled.', 'AbortError'));
    try {
      check();
      worker = new Worker(workerUrl, { type: 'module' });
      check();
      signal?.addEventListener('abort', abort, { once: true });
      timer = setTimeout(() => finish(Error('Calculation reached its time limit. The current layout was retained.')), Math.max(0, monotonicEnd - performance.now()));
      worker.onerror = event => finish(Error(event.message || 'Calculation worker failed.'));
      worker.onmessageerror = () => finish(Error('Invalid calculation worker response.'));
      worker.onmessage = event => {
        if (settled) return;
        const reply = event.data;
        try {
          check();
          if (JSON.stringify(reply?.owner) !== JSON.stringify(owner)) throw Error('The job changed before calculation completed.');
          if (!reply.ok) throw Error(reply.error || 'Calculation failed.');
          if (Object.hasOwn(reply, 'preparedPlan')) {
            if (prepared || typeof onPrepared !== 'function' || Object.hasOwn(reply, 'result')) throw Error('Invalid calculation preparation response.');
            prepared = true;
            onPrepared(reply.preparedPlan);
            check();
            return;
          }
          if ((onPrepared && !prepared) || (!Object.hasOwn(reply, 'result') && !Object.hasOwn(reply, 'points'))) throw Error('Missing calculation preparation or result.');
          finish(null, read(reply));
        } catch (error) {
          finish(error);
        }
      };
      check();
      worker.postMessage({ ...payload, owner, remainingMs: Math.max(0, Math.min(monotonicEnd - performance.now(), wallEnd - Date.now())) });
    } catch (error) {
      finish(error);
    }
  });
}

export function calculateLightingAsync(intent, parts, options = {}, workerOptions = {}) {
  if (intent.metric?.version === 3) return calculatePlacementAsync(preparePlacementRequest(intent, lightingSnapshot(parts, options), { action: options.regenerate ? 'whole' : 'calculate', consent: options.regenerate === true, extended: options.extended }), workerOptions);
  return runLightingWorker({ kind: 'calculate', intent, parts, options }, { deadlineMs: options.extended ? 30000 : 10000, ...workerOptions });
}

export function calculatePlacementAsync(request, workerOptions = {}) {
  let prepared;
  return runLightingWorker(
    { kind: 'placement', request },
    {
      deadlineMs: request.generationPolicy === 'extended' ? 30000 : 10000,
      ...workerOptions,
      onPrepared:
        request.action === 'check' || (request.action !== 'whole' && request.intent.metric.manualLayout)
          ? undefined
          : envelope => {
              prepared = acceptPreparedPlacement(request, envelope);
            },
      read: reply => validatePlacementReply(request, prepared, reply.result),
    },
  );
}

/** Review time does not consume a new calculation; the reviewed poses remain binding. */
export async function revalidatePlacementAsync(intent, snapshot, proposal, workerOptions = {}) {
  const previous = proposal.request;
  const request = preparePlacementRequest(intent, snapshot, { ...previous, extended: previous.generationPolicy === 'extended' });
  if (request.identity !== previous.identity) throw Error('The reviewed lighting inputs changed. Calculate again.');
  const fresh = await calculatePlacementAsync(request, workerOptions);
  if (fresh.mapped?.trace.poseDigest !== proposal.mapped?.trace.poseDigest) throw Error('Revalidation changed the reviewed layout; nothing applied.');
  if (workerOptions.signal?.aborted || workerOptions.isCurrent?.() === false) throw Error('The job changed before Apply.');
  return applyPlacementProposal(intent, snapshot, fresh);
}

export function autoWireAsync(request, workerOptions = {}) {
  return runLightingWorker({ kind: 'wire', request }, workerOptions);
}

export function prepareFeatureApplicationAsync(project, model, workerOptions = {}) {
  return runLightingWorker({ kind: 'features', project, model }, workerOptions);
}
export function influenceFrameAsync(input, version, radius, workerOptions = {}) {
  return runLightingWorker({ kind: 'influence', input, version, radius }, workerOptions);
}

/** Centre validation runs after the same owned-worker termination protocol. */
export function generateCentresAsync(parts, pitch, options = {}) {
  return runLightingWorker(
    { kind: 'centres', pitch, parts: parts.map(part => ({ id: part.componentId ?? part.id, rings: part.rings, bores: (part.bores ?? []).map(bore => ({ x: bore.x, y: bore.y, r: bore.r ?? bore.radius })) })) },
    {
      ...options,
      read: reply => {
        const points = reply.points;
        if (!Array.isArray(points) || !points.length || points.length > 2000 || points.some(point => !point || typeof point.id !== 'string' || typeof point.partId !== 'string' || !Number.isFinite(point.x) || !Number.isFinite(point.y))) throw new Error('Invalid or empty centre generation response.');
        return points;
      },
    },
  );
}

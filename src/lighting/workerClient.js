import { createUUID } from './uuid.js';
import { preparePlacementRequest, acceptPreparedPlacement, validatePlacementReply } from './mapped/adapter.js';
import { lightingSnapshot } from './retained.js';

/** Legacy/metric calculation and wiring share the same one-owner termination protocol. */
export function runLightingWorker(payload, { signal, workerUrl = new URL('./centres-worker.js', globalThis.location?.href ?? 'http://localhost/'), isCurrent = () => true, deadlineMs = 10000, owner: identity = {}, read = reply => reply.result, onPrepared } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Calculation cancelled.', 'AbortError'));
      return;
    }
    const owner = { ...identity, requestId: createUUID() };
    let worker, timer, settled = false, prepared = false;
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      try {
        worker?.terminate();
      } catch {
        error ||= new Error('Calculation worker could not terminate safely.');
      }
      if (error) reject(error);
      else resolve(value);
    };
    const abort = () => finish(new DOMException('Calculation cancelled.', 'AbortError'));
    signal?.addEventListener('abort', abort, { once: true });
    timer = setTimeout(() => finish(new Error('Calculation reached its time limit. The current layout was retained.')), deadlineMs);
    try {
      worker = new Worker(workerUrl, { type: 'module' });
      worker.onerror = event => finish(new Error(event.message || 'Calculation worker failed.'));
      worker.onmessageerror = () => finish(new Error('Invalid calculation worker response.'));
      worker.onmessage = event => {
        if (settled) return;
        const reply = event.data;
        try {
          if (JSON.stringify(reply?.owner) !== JSON.stringify(owner) || !isCurrent()) throw new Error('The job changed before calculation completed.');
          if (!reply.ok) throw new Error(reply.error || 'Calculation failed.');
          if (Object.hasOwn(reply, 'preparedPlan')) {
            if (prepared || typeof onPrepared !== 'function' || Object.hasOwn(reply, 'result')) throw new Error('Invalid calculation preparation response.');
            prepared = true;
            onPrepared(reply.preparedPlan);
            return;
          }
          finish(null, read(reply));
        } catch (error) {
          finish(error);
        }
      };
      worker.postMessage({ ...payload, owner });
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
      onPrepared: envelope => {
        prepared = acceptPreparedPlacement(request, envelope);
      },
      read: reply => validatePlacementReply(request, prepared, reply.result),
    },
  );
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

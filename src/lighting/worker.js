import { generateCentres } from './generateCentres.js';
import { calculateLighting, autoWire, prepareFeatureApplication } from './retained.js';
import { computeHalftoneFrame } from './influencePreview.js';
import { computeRelativeField } from './relativeInfluence.js';
import { calculatePlacement } from './mapped/adapter.js';

self.onmessage = async event => {
  const { owner, parts, pitch, kind = 'centres', intent, options, request, project, model, input, version, radius, remainingMs } = event.data;
  try {
    if (kind === 'placement') {
      self.postMessage({ owner, ok: true, result: calculatePlacement(request, preparedPlan => self.postMessage({ owner, ok: true, preparedPlan }), remainingMs) });
      return;
    }
    if (kind === 'influence') {
      self.postMessage({ owner, ok: true, result: await (version === 2 ? computeRelativeField(input) : computeHalftoneFrame(input, radius)) });
      return;
    }
    if (kind === 'features') {
      self.postMessage({ owner, ok: true, result: prepareFeatureApplication(project, model) });
      return;
    }
    if (kind === 'calculate') {
      self.postMessage({ owner, ok: true, result: calculateLighting(intent, parts, { ...options, remainingMs }) });
      return;
    }
    if (kind === 'wire') {
      self.postMessage({ owner, ok: true, result: autoWire(request) });
      return;
    }
    const points = generateCentres(parts, pitch);
    self.postMessage({ owner, ok: true, points });
  } catch (error) {
    self.postMessage({ owner, ok: false, error: error.message, reason: error.reason });
  }
};

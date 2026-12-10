import { prepareGeometry } from './core.js';
import { kernelLoader } from './native-runtime.js';
import { makePacket } from '../export/core.js';
import { inspectDxf, parseDxf } from './dxf.js';
import { checkDeadline, requestDigest, resultDigest, advanceNativePhase } from './native-protocol.js';

self.onmessage = async ({ data }) => {
  const { id, type, input, digest, scope, assetBase, nativeAssets, project, deadline } = data;
  try {
    let phase = { name: 'source', index: 0, deadline };
    checkDeadline(phase.deadline);
    if (digest !== requestDigest(data)) throw new Error('The native request identity is invalid.');
    const advance = name => {
      phase = advanceNativePhase(phase, name, data.owner, data.leases, type);
      self.postMessage({ id, digest, phase });
    };
    let result;
    if (type === 'inspect-import' || type === 'parse-import') {
      if (typeof input.text !== 'string' || input.text.length > 20 * 1024 * 1024 || new TextEncoder().encode(input.text).length > 20 * 1024 * 1024) throw new Error('DXF import exceeds the 20 MiB source capacity.');
      result = type === 'inspect-import' ? inspectDxf(input.text, input.options.units) : parseDxf(input.text, input.options);
    } else {
      if (type !== 'geometry' && type !== 'packet') throw new Error('Unknown geometry worker task.');
      const geometry = await prepareGeometry(input, { loadKernel: kernelLoader(assetBase, nativeAssets), phase: advance });
      checkDeadline(phase.deadline);
      if (type === 'packet') advance('delivery');
      result = type === 'packet' ? makePacket(geometry, { scope, project }) : geometry;
    }
    const content = resultDigest(type, result);
    checkDeadline(phase.deadline);
    self.postMessage({ id, digest, result, content });
  } catch (error) {
    self.postMessage({ id, digest, error: { code: error.code || 'native_geometry', message: error.message || String(error), details: error.details || error.target || null } });
  }
};

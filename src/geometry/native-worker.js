import { prepareGeometry } from './core.js';
import { kernelLoader } from './native-runtime.js';
import { makePacket } from '../export/core.js';
import { engineeringDigest } from './digest.js';
import { inspectDxf, parseDxf } from './dxf.js';

self.onmessage = async ({ data }) => {
  const { id, type, input, digest, scope, assetBase, nativeAssets, project } = data;
  try {
    if (digest !== engineeringDigest(input)) throw new Error('The native request identity is invalid.');
    let result;
    if (type === 'inspect-import' || type === 'parse-import') {
      if (typeof input.text !== 'string' || input.text.length > 20 * 1024 * 1024 || new TextEncoder().encode(input.text).length > 20 * 1024 * 1024) throw new Error('DXF import exceeds the 20 MiB source capacity.');
      result = type === 'inspect-import' ? inspectDxf(input.text, input.options) : parseDxf(input.text, input.options);
    } else {
      if (type !== 'geometry' && type !== 'packet') throw new Error('Unknown geometry worker task.');
      const geometry = await prepareGeometry(input, { loadKernel: kernelLoader(assetBase, nativeAssets) });
      result = type === 'packet' ? makePacket(geometry, { scope, project }) : geometry;
    }
    self.postMessage({ id, digest, result });
  } catch (error) {
    self.postMessage({ id, digest, error: { code: error.code || 'native_geometry', message: error.message || String(error) } });
  }
};

import { sha256 } from '@noble/hashes/sha2.js';

const pins = {
  smooth: { wasm: '669ae02a9cb08ef854c3ace6d9c49e1fa8bfd355dcc1409e4c95751fcd271e40', glue: 'ea778b64472de91cf6d49f1e6f3d1a648d0e0a9235f274343da2a0764b46be7b' },
  analytic: { wasm: 'e81d5c9c99d36eca319d3388d83ec53935875ebb81e16a6c53c97ca0e79f6fc3', glue: '43017c31911ed46c7c4d7ef6fd00d1195681dd3acec1dc744558a0ae30ef6283' },
};
const hex = bytes => Array.from(sha256(bytes), b => b.toString(16).padStart(2, '0')).join('');

/** Official pinned libcascade/OCCT vendor bindings. No custom hidden native algorithm. */
export function kernelLoader(assetBase, nativeAssets = null) {
  const cache = new Map();
  return async function loadKernel(kind) {
    if (!pins[kind]) throw new Error('Unsupported native kernel.');
    if (!cache.has(kind))
      cache.set(
        kind,
        (async () => {
          const base = new URL('native-kernel/', assetBase);
          const readAsset = value => (value instanceof Blob ? Promise.resolve(value) : fetch(value));
          const [wasm, glue] = await Promise.all([readAsset(nativeAssets?.[kind]?.wasm || new URL(kind + '.wasm', base)), readAsset(nativeAssets?.[kind]?.glue || new URL(kind + '.js', base))]);
          if ((!(wasm instanceof Blob) && !wasm.ok) || (!(glue instanceof Blob) && !glue.ok)) throw new Error('Native geometry assets are unavailable. Open the complete app package through its local launcher.');
          const [bytes, script] = await Promise.all([wasm.arrayBuffer().then(a => new Uint8Array(a)), glue.arrayBuffer().then(a => new Uint8Array(a))]);
          if (hex(bytes) !== pins[kind].wasm || (pins[kind].glue && hex(script) !== pins[kind].glue)) throw new Error('The native runtime failed its pinned asset integrity check.');
          const compiled = await WebAssembly.compile(bytes);
          const url = URL.createObjectURL(new Blob([script], { type: 'application/javascript' }));
          try {
            const module = await import(/* @vite-ignore */ url);
            return await module.default({
              wasmBinary: bytes,
              instantiateWasm(imports, receive) {
                const instance = new WebAssembly.Instance(compiled, imports);
                receive(instance);
                return instance.exports;
              },
            });
          } finally {
            URL.revokeObjectURL(url);
          }
        })(),
      );
    return cache.get(kind);
  };
}

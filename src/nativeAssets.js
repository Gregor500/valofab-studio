/** Optional offline vendor assets. Decoding is delayed until the first exact operation. */
export function installNativeAssets() {
  let urls;
  globalThis.__VALOFAB_NATIVE_ASSET_URLS__ = () => {
    if (urls) return urls;
    const element = document.getElementById('native-assets');
    if (!element) return undefined;
    const assets = JSON.parse(element.textContent);
    urls = {};
    for (const [kind, data] of Object.entries(assets)) {
      const binary = atob(data.wasm);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      urls[kind] = { wasm: new Blob([bytes], { type: 'application/wasm' }), glue: new Blob([data.glue], { type: 'application/javascript' }) };
    }
    element.remove();
    return urls;
  };
}

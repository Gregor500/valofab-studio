/* Bounded metadata and artifact extraction; this worker never opens storage or executes geometry. */
const MiB = 1024 * 1024, encoder = new TextEncoder();
const bytesOf = text => encoder.encode(text).byteLength;
function require(condition, message) {
  if (!condition) throw Error(message);
}
function inspect(text) {
  require(typeof text === 'string' && text.length <= 20 * MiB && bytesOf(text) <= 20 * MiB, 'This record is too large for metadata inspection.');
  const value = JSON.parse(text), document = value?.portable ?? value?.document ?? value;
  require(document && typeof document === 'object' && !Array.isArray(document), 'The saved record has no inspectable project object.');
  require(['lightbox-project', 'lightbox-project-core'].includes(document.format), 'The retained document format is unrecognized.');
  const assets = document.provenance?.assets ?? [], revisions = document.revisions ?? [], imports = document.provenance?.imports ?? [];
  require(Array.isArray(assets) && Array.isArray(revisions) && Array.isArray(imports), 'The artifact inventory is malformed.');
  require(assets.length <= 256 && revisions.length <= 25 && imports.length <= 1000, 'The artifact inventory exceeds its descriptor limit.');
  return { document, assets, revisions, imports };
}
function descriptors(record) {
  const originals = record.assets.map((asset, index) => {
    require(asset && typeof asset.id === 'string', 'An original drawing descriptor is malformed.');
    const imported = record.imports.find(item => item.assetId === asset.id);
    return { kind: 'original', index, name: String(imported?.displayName || 'Original drawing ' + (index + 1)).slice(0, 1000) };
  });
  const versions = record.revisions.map((revision, index) => {
    require(revision && typeof revision.name === 'string' && revision.snapshot?.project, 'A saved version descriptor is malformed.');
    return { kind: 'version', index, name: revision.name.slice(0, 1000), savedAt: String(revision.savedAt || '').slice(0, 100) };
  });
  const result = [...originals, ...versions];
  require(result.length <= 281 && bytesOf(JSON.stringify(result)) <= 2 * MiB, 'Recovery metadata exceeds its limit.');
  return result;
}
async function extract(record, target) {
  require(target && Number.isSafeInteger(target.index) && target.index >= 0, 'Invalid artifact selection.');
  if (target.kind === 'version') {
    const version = record.revisions[target.index];
    require(version?.snapshot?.project && version.snapshot.sourceContext, 'This saved version has no complete snapshot.');
    const text = JSON.stringify({ ...record.document, project: version.snapshot.project, sourceContext: version.snapshot.sourceContext, revisions: [] });
    require(bytesOf(text) <= 20 * MiB, 'The recovered version exceeds 20 MiB.');
    return { text, filename: version.name + '.lightbox.json' };
  }
  require(target.kind === 'original', 'Unknown artifact kind.');
  const asset = record.assets[target.index];
  require(asset && Number.isSafeInteger(asset.byteLength) && asset.byteLength >= 0 && asset.byteLength <= 10 * MiB, 'The original drawing exceeds its 10 MiB limit.');
  require(typeof asset.bytesBase64 === 'string' && asset.bytesBase64.length <= Math.ceil((10 * MiB) / 3) * 4 && asset.bytesBase64.length % 4 === 0 && /^[A-Za-z0-9+/]*={0,2}$/.test(asset.bytesBase64), 'The original drawing encoding is malformed.');
  const bytes = Uint8Array.from(atob(asset.bytesBase64), char => char.charCodeAt(0));
  require(bytes.byteLength === asset.byteLength, 'The original drawing byte count does not match.');
  const digest = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(byte => byte.toString(16).padStart(2, '0')).join('');
  require(asset.id === digest || asset.id === 'sha256:' + digest, 'The original drawing integrity check failed.');
  return { bytes: bytes.buffer, filename: record.imports.find(item => item.assetId === asset.id)?.displayName || 'original.dxf' };
}
self.onmessage = async event => {
  const { id, text, target } = event.data || {};
  try {
    require(Number.isSafeInteger(id), 'Invalid recovery operation.');
    const record = inspect(text);
    const result = target ? await extract(record, target) : { descriptors: descriptors(record) };
    self.postMessage({ id, ...result }, result.bytes ? [result.bytes] : []);
  } catch (error) {
    self.postMessage({ id, error: String(error.message || error).slice(0, 1000) });
  }
};

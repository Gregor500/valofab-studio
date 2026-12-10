import { engineeringDigest, hashBytes } from './digest.js';
import { inspectSourceStorage } from './sourceStorage.js';
export const nativeNow = () => performance.timeOrigin + performance.now();
export const deadlineAfter = ms => ({ mono: nativeNow() + ms, wall: Date.now() + ms });
export const intersectDeadlines = (...deadlines) => ({ mono: Math.min(...deadlines.map(d => d.mono)), wall: Math.min(...deadlines.map(d => d.wall)) });
const phases = ['source', 'glass-through', 'backing', 'vinyl', 'glass-shoulder', 'drainage', 'finish', 'delivery'];
export const boundedDigest = value => {
  inspectSourceStorage(value, 40);
  return engineeringDigest(value);
};
export function checkDeadline(deadline) {
  if (!deadline || !Number.isFinite(deadline.mono) || !Number.isFinite(deadline.wall) || nativeNow() >= deadline.mono || Date.now() >= deadline.wall)
    throw Object.assign(Error('The exact preparation deadline expired. Reset exact checks explicitly before preparing again.'), { code: 'native_expired' });
}
export function advanceNativePhase(current, name, owner, leases, type, proposed = deadlineAfter(90000)) {
  checkDeadline(current.deadline);
  const index = phases.indexOf(name);
  if (!['geometry', 'packet'].includes(type) || index <= current.index || (name === 'delivery' && type !== 'packet')) throw Error('Native phase is repeated, out of order or outside its task purpose.');
  const deadline = intersectDeadlines(owner, proposed, deadlineAfter(90000), leases[name] || proposed);
  checkDeadline(deadline);
  return { name, index, deadline };
}
export const requestDigest = data => engineeringDigest({ id: data.id, type: data.type, scope: data.scope, input: boundedDigest(data.input), project: data.project ? boundedDigest(data.project) : null, deadline: data.deadline, owner: data.owner, leases: data.leases });
export function resultDigest(type, result) {
  if (type !== 'packet') return boundedDigest(result);
  if (!Array.isArray(result.files) || result.files.length > 100 || !(result.zip instanceof Uint8Array) || result.zip.length > 20 * 1024 * 1024) throw Error('Invalid verified packet envelope.');
  let bytes = 0;
  const files = result.files.map(file => {
    if (typeof file.name !== 'string' || typeof file.mime !== 'string' || !(file.bytes instanceof Uint8Array) || (bytes += file.bytes.length) > 20 * 1024 * 1024) throw Error('Invalid verified member envelope.');
    return { name: file.name, mime: file.mime, bytes: file.bytes.length, sha256: hashBytes(file.bytes) };
  });
  return boundedDigest({ name: result.name, manifest: result.manifest, geometry: boundedDigest(result.geometry), files, zip: hashBytes(result.zip) });
}

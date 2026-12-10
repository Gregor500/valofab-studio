// Runtime mathematics and guards retained from Valofab 9e3c7408; type-only declarations removed.
import { sha256 } from '@noble/hashes/sha2.js';
import { inspectSourceStorage } from './sourceStorage.js';
function canonicalJSON(value, maxDepth = 36) {
  // Canonical data uses enumerable fields; ingress additionally checks hidden known fields.
  inspectSourceStorage(value, maxDepth, false);
  function visit(v) {
    if (v === undefined) throw new Error('Invalid field value.');
    if (v === null || typeof v !== 'object') return v;
    if (Array.isArray(v)) return v.map(visit);
    return Object.fromEntries(
      Object.keys(v)
        .sort()
        .map(key => [key, visit(v[key])]),
    );
  }
  return JSON.stringify(visit(value));
}
function engineeringDigest(value) {
  return Array.from(sha256(new TextEncoder().encode(canonicalJSON(value))), b => b.toString(16).padStart(2, '0')).join('');
}
const hashBytes = bytes => Array.from(sha256(bytes), b => b.toString(16).padStart(2, '0')).join('');
export { canonicalJSON, engineeringDigest, hashBytes };

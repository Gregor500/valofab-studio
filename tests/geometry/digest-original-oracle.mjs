// Test-only original Studio baseline 12a667bc, retained to prove the shared-primitive refactor.
// Runtime mathematics and guards retained from Valofab 9e3c7408; type-only declarations removed.
import { sha256 } from '@noble/hashes/sha2.js';
import { stringBytes } from '../../src/geometry/sourceStorage.js';
function canonicalJSON(value, maxDepth = 36) {
  const seen = /* @__PURE__ */ new Set();
  const encoder = new TextEncoder();
  let nodes = 0, estimatedBytes = 0;
  const cap = 20 * 1024 * 1024;
  const charge = text2 => {
    estimatedBytes += stringBytes(text2, Number.MAX_SAFE_INTEGER);
    if (estimatedBytes > cap) throw new Error('Input exceeds the 20 MiB aggregate limit.');
  };
  function visit(v, depth) {
    if (++nodes > 15e5 || depth > maxDepth) throw new Error('Input is too complex.');
    if (typeof v === 'number' && !Number.isFinite(v)) throw new Error('Invalid numeric value.');
    if (v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
      charge(typeof v === 'string' ? v : String(v));
      return v;
    }
    if (typeof v !== 'object') throw new Error('Invalid field value.');
    if (seen.has(v)) throw new Error('Cyclic input.');
    seen.add(v);
    let out;
    if (Array.isArray(v)) {
      out = v.map(x => visit(x, depth + 1));
    } else {
      out = {};
      for (const k of Object.keys(v).sort()) {
        if (['__proto__', 'constructor', 'prototype'].includes(k)) throw new Error('Unsupported field name.');
        charge(k);
        out[k] = visit(v[k], depth + 1);
      }
    }
    seen.delete(v);
    return out;
  }
  const text = JSON.stringify(visit(value, 0));
  if (encoder.encode(text).length > cap) throw new Error('Input exceeds the 20 MiB aggregate limit.');
  return text;
}
function engineeringDigest(value) {
  return Array.from(sha256(new TextEncoder().encode(canonicalJSON(value))), b => b.toString(16).padStart(2, '0')).join('');
}
const hashBytes = bytes => Array.from(sha256(bytes), b => b.toString(16).padStart(2, '0')).join('');
export { canonicalJSON, engineeringDigest, hashBytes };

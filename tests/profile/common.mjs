import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const pack = path.dirname(fileURLToPath(import.meta.url));
export const data = name => JSON.parse(readFileSync(path.join(pack, 'data', name), 'utf8'));
export const json = file => JSON.parse(readFileSync(path.resolve(file), 'utf8'));
export const adapterModule = async location => {
  if (!location) throw new Error('Provide --adapter <ESM .mjs/.js/.ts module>. The harness cannot manufacture a candidate implementation.');
  const a = await import(pathToFileURL(path.resolve(location)).href);
  return a.default ?? a;
};
export const flag = (name, fallback = null) => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? fallback : process.argv[i + 1];
};
export function compare(actual, expected, p = '$', eps = 1e-8) {
  const fail = why => {
    throw new Error(`${p}: ${why}`);
  };
  if (typeof expected === 'number') {
    if (typeof actual !== 'number' || !Number.isFinite(actual)) fail(`expected finite ${expected}, got ${String(actual)}`);
    if (Math.abs(actual - expected) > eps * Math.max(1, Math.abs(expected))) fail(`expected ${expected}, got ${actual}`);
    return;
  }
  if (expected === null || typeof expected !== 'object') {
    if (actual !== expected) fail(`expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
    return;
  }
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual) || actual.length !== expected.length) fail(`array length/type mismatch: ${actual?.length} vs ${expected.length}`);
    expected.forEach((v, i) => compare(actual[i], v, `${p}[${i}]`, eps));
    return;
  }
  if (!actual || typeof actual !== 'object' || Array.isArray(actual)) fail('expected object');
  const ek = Object.keys(expected).sort(),
    ak = Object.keys(actual).sort();
  if (ek.join('\0') !== ak.join('\0')) fail(`keys differ expected ${ek.join(', ')} actual ${ak.join(', ')}`);
  for (const k of ek) compare(actual[k], expected[k], `${p}.${k}`, eps);
}
export function quantile(values, q) {
  const a = [...values].sort((a, b) => a - b);
  if (!a.length) throw Error('Empty timing sample array');
  const x = (a.length - 1) * q,
    lo = Math.floor(x),
    hi = Math.ceil(x);
  return a[lo] + (a[hi] - a[lo]) * (x - lo);
}

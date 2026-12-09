// Original Valofab authored reference contract; acceptance remains transient.
/** Small shared validation primitives for the three authored contracts. */
export function authoredFields(v, keys) {
  if (!v || typeof v !== 'object' || Array.isArray(v) || Object.keys(v).length !== keys.length || keys.some(k => !Object.hasOwn(v, k))) throw new Error('Invalid authored manufacturing fields.');
}
export function authoredText(v, max = 1024, nonempty = false) {
  if (typeof v !== 'string' || v.length > max || (nonempty && !v.trim())) throw new Error('Invalid authored manufacturing text.');
}
export function authoredNumber(v, min = -1_000_000, max = 1_000_000, nullable = true) {
  if (nullable && v === null) return;
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) throw new Error('Invalid authored manufacturing number.');
}
export function authoredList(v, max) {
  if (!Array.isArray(v) || v.length > max) throw new Error('Authored manufacturing count exceeds limit.');
}
export function authoredId(v, seen) {
  authoredText(v, 256, true);
  if (seen?.has(v)) throw new Error('Duplicate authored manufacturing ID.');
  seen?.add(v);
}

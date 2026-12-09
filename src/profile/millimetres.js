// Profile mathematics retained from Valofab 9e3c7408; this authored source counts in the app line budget.
function decimal(value) {
  const [mantissa, exponent = '0'] = String(value).split('e');
  const [whole, fraction = ''] = mantissa.split('.');
  return { coefficient: BigInt(whole + fraction), power: Number(exponent) - fraction.length };
}
export function add(a, b) {
  if (a === null || b === null) return null;
  if (!Number.isFinite(a) || !Number.isFinite(b)) return a + b;
  const x = decimal(a), y = decimal(b), p = Math.min(x.power, y.power);
  const sum = x.coefficient * 10n ** BigInt(x.power - p) + y.coefficient * 10n ** BigInt(y.power - p);
  return Number(`${sum}e${p}`);
}
export const sub = (a, b) => add(a, b === null ? null : -b);

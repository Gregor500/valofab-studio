// Runtime mathematics and guards retained from Valofab 9e3c7408; type-only declarations removed.
function calculateHole1DPositions(L, W, S_target) {
  if (![L, W, S_target].every(Number.isFinite) || L <= 0 || W <= 0 || S_target <= 0) throw new Error('Invalid finite hole-placement length, width or spacing.');
  const M = W / 2;
  if (L <= 2 * M) {
    return [L / 2];
  }
  const L_active = L - 2 * M;
  let N_intervals = Math.round(L_active / S_target);
  if (N_intervals < 1) {
    N_intervals = 1;
  }
  if (!Number.isSafeInteger(N_intervals) || N_intervals + 1 > 25e3) throw new Error('Hole-placement work exceeds 25000 positions.');
  const S_actual = L_active / N_intervals;
  const positions = [];
  for (let i = 0; i <= N_intervals; i++) {
    positions.push(M + i * S_actual);
  }
  return positions;
}
export { calculateHole1DPositions };

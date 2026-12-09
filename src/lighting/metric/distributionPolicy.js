// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
export const DISTRIBUTION_POLICY = 'metric-distribution-v2-24m20m4m';
export const DISTRIBUTION_WORK_POLICY = 'distribution-work-v2-24m20m4m';
export const DISTRIBUTION_LIMITS = Object.freeze({
  components: 128,
  vertices: 12000,
  cells: 100000,
  nodes: 100000,
  edges: 400000,
  bytes: 64 * 1024 * 1024,
  stations: 2000,
  proposals: 40000,
  candidates: 2048,
  seats: 2048,
  regionsPerComponent: 32,
  regions: 128,
  terminals: 64,
  refinementLevels: 2,
  sweeps: 4,
  singleContenders: 64,
  pairedContenders: 16,
  countChanges: 8,
  operations: 24000000,
  auditOperations: 4000000,
  auditMs: 2000,
  solverMs: 8000,
});
export const DISTRIBUTION_NUMERICS = Object.freeze({ terminalMass: 0.1, scoreEpsilon: 1e-4, lossStart: 0.5, lossSaturation: 1.5, crowdingReference: 0.5, crowdingWeight: 0.1, additionComponentBenefit: 0.01, additionRegionBenefit: 0.05, meaningfulRegionArea: 0.01, removalCrowdingBenefit: 0.001 });
export function demandPitch(target, width) {
  const h = Math.min(target / 24, width / 3);
  if (!Number.isFinite(h) || h < 0.5) throw Error('capacity-exceeded: distribution demand pitch below 0.5 mm');
  return h;
}
export const moveEpsilon = target => Math.max(0.25, 0.001 * target);
export const ledgerTolerance = (target, h) => Math.max(2 * h, 0.02 * target);
export const distributionLoss = (distance, target) => Math.min(1, Math.max(0, distance / target - 0.5)) ** 2;

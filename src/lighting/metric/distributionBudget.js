// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
export class BudgetExceeded extends Error {
  name = 'BudgetExceeded';
  constructor(reason, operations, phase, stage) {
    (super('Distribution budget exceeded: ' + reason + (stage ? ' at ' + stage : '')), (this.reason = reason), (this.operations = operations), (this.phase = phase), (this.stage = stage));
  }
}
export function createDistributionBudget(options) {
  const { maxOperations, deadlineMs, constructionDeadlineMs, reserveOperations } = options;
  if (
    !Number.isSafeInteger(maxOperations) ||
    maxOperations <= 0 ||
    !Number.isSafeInteger(reserveOperations) ||
    reserveOperations < 0 ||
    reserveOperations > maxOperations ||
    !Number.isFinite(deadlineMs) ||
    !Number.isFinite(constructionDeadlineMs) ||
    constructionDeadlineMs > deadlineMs ||
    (options.now !== undefined && typeof options.now !== 'function') ||
    (options.cancelled !== undefined && typeof options.cancelled !== 'function')
  ) {
    throw new RangeError('Invalid distribution budget configuration');
  }
  const now = options.now ?? (() => performance.now());
  const cancelled = options.cancelled;
  let operations = 0;
  let phase = 'construction';
  let failure;
  let lastTime = -Infinity;
  function fail(reason, stage) {
    failure = new BudgetExceeded(reason, operations, phase, stage);
    throw failure;
  }
  function charge(work, stage) {
    if (failure) throw failure;
    if (!Number.isSafeInteger(work) || work < 0) throw new RangeError('Work must be a nonnegative safe integer');
    if (cancelled?.()) fail('cancelled', stage);
    const time = now();
    if (!Number.isFinite(time) || time < lastTime) throw new RangeError('Budget clock must be finite and monotonic');
    lastTime = time;
    if (time >= (phase === 'construction' ? constructionDeadlineMs : deadlineMs)) fail('deadline', stage);
    const limit = phase === 'construction' ? maxOperations - reserveOperations : maxOperations;
    if (work > limit - operations) fail('operations', stage);
    operations += work;
  }
  return {
    tick(work = 1) {
      charge(work);
    },
    checkpoint(stage) {
      charge(1, stage);
    },
    beginAudit() {
      if (failure) throw failure;
      phase = 'audit';
      charge(1, 'begin-audit');
    },
    get operations() {
      return operations;
    },
    get phase() {
      return phase;
    },
    get reserveOperations() {
      return reserveOperations;
    },
  };
}

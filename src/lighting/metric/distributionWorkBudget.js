// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
import { WorkBudget } from '../budget.js';
import { createDistributionBudget } from './distributionBudget.js';
import { DISTRIBUTION_LIMITS } from './distributionPolicy.js';
export class DistributionWorkBudget extends WorkBudget {
  stopped = false;
  constructor(remainingMs = DISTRIBUTION_LIMITS.solverMs, callerOperationCap) {
    if (callerOperationCap !== undefined && (!Number.isSafeInteger(callerOperationCap) || callerOperationCap <= DISTRIBUTION_LIMITS.auditOperations)) throw Error('capacity-exceeded: explicit caller limit cannot reserve distribution audit');
    const total = Math.min(DISTRIBUTION_LIMITS.operations, callerOperationCap ?? DISTRIBUTION_LIMITS.operations);
    const wall = Date.now(), duration = Math.min(DISTRIBUTION_LIMITS.solverMs, remainingMs), end = wall + duration;
    super({ maxOperations: total, deadlineMs: end, constructionDeadlineMs: end - DISTRIBUTION_LIMITS.auditMs });
    const start = performance.now();
    this.reserve = createDistributionBudget({ maxOperations: total, reserveOperations: DISTRIBUTION_LIMITS.auditOperations, deadlineMs: start + duration, constructionDeadlineMs: start + duration - DISTRIBUTION_LIMITS.auditMs, now: () => performance.now(), cancelled: () => this.stopped });
  }
  cancel() {
    this.stopped = true;
    super.cancel();
  }
  tick(amount = 1, _audit = false) {
    this.reserve.tick(amount);
    this.operations = this.reserve.operations;
    this.workByStage[this.stage] = (this.workByStage[this.stage] ?? 0) + amount;
  }
  beginAudit() {
    this.reserve.beginAudit();
    this.operations = this.reserve.operations;
    this.limits.constructionDeadlineMs = this.limits.deadlineMs;
  }
  get phase() {
    return this.reserve.phase;
  }
}

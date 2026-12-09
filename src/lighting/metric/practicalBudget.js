// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
import { DistributionWorkBudget } from './distributionWorkBudget.js';
export class PracticalPhaseStop extends Error {}
export class PracticalBudget extends DistributionWorkBudget {
  auditStart = -1;
  beginAudit() {
    super.beginAudit();
    this.auditStart = this.operations - 1;
  }
  phaseStart = 0;
  phaseCap = 4000000;
  setPhase(cap) {
    this.phaseStart = this.operations;
    this.phaseCap = cap;
  }
  tick(amount = 1) {
    super.tick(amount);
    if (this.phase === 'audit' && this.auditStart >= 0 && this.operations - this.auditStart > 4000000) throw Error('capacity-exceeded: practical final audit operations');
    if (this.phase !== 'audit' && this.operations - this.phaseStart > this.phaseCap) throw new PracticalPhaseStop('practical optional phase limit');
  }
}

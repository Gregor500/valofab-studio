// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
export class BudgetExhausted extends Error {
  constructor(reason) {
    (super(reason), (this.reason = reason));
  }
}
export class WorkBudget {
  operations = 0;
  stage = 'other';
  workByStage = {};
  msByStage = {};
  counters = {};
  measure(stage, run) {
    const previous = this.stage, start = performance.now();
    this.stage = stage;
    try {
      return run();
    } finally {
      this.msByStage[stage] = (this.msByStage[stage] ?? 0) + performance.now() - start;
      this.stage = previous;
    }
  }
  count(name, amount = 1) {
    this.counters[name] = (this.counters[name] ?? 0) + amount;
  }
  cancelled = false;
  constructor(limits = { maxOperations: 2000000, deadlineMs: Date.now() + 10000, constructionDeadlineMs: Date.now() + 8000 }) {
    this.limits = limits;
  }
  cancel() {
    this.cancelled = true;
  }
  tick(amount = 1, audit = false) {
    this.operations += amount;
    this.workByStage[this.stage] = (this.workByStage[this.stage] ?? 0) + amount;
    if (this.cancelled) throw new BudgetExhausted('cancelled');
    if (this.operations > this.limits.maxOperations) throw new BudgetExhausted('work-cap');
    if (Date.now() > (audit ? this.limits.deadlineMs : this.limits.constructionDeadlineMs)) throw new BudgetExhausted('deadline');
  }
}

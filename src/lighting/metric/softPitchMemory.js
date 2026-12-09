// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
export class OwnedMemory {
  limit = 64 * 1024 * 1024;
  live = 0;
  peak = 0;
  events = [];
  allocations = new Map();
  constructor(charge = () => {}) {
    this.charge = charge;
  }
  reserve(label, bytes) {
    this.charge(1);
    if (!Number.isSafeInteger(bytes) || bytes < 0) throw Error('invalid reservation');
    if (this.allocations.has(label)) throw Error('duplicate reservation');
    if (bytes > this.limit - this.live) {
      this.events.push({ kind: 'overflow', label, bytes, live: this.live });
      throw Error('owned memory capacity-exceeded');
    }
    this.live += bytes;
    this.peak = Math.max(this.peak, this.live);
    this.allocations.set(label, bytes);
    this.events.push({ kind: 'reserve BEFORE allocation', label, bytes, live: this.live });
  }
  release(label) {
    this.charge(1);
    const bytes = this.allocations.get(label);
    if (bytes === undefined) throw Error('unknown release');
    this.live -= bytes;
    this.allocations.delete(label);
    this.events.push({ kind: 'release', label, bytes, live: this.live });
  }
  rollback() {
    for (const [label, bytes] of this.allocations) {
      this.live -= bytes;
      this.events.push({ kind: 'rollback precharged cleanup', label, bytes, live: this.live });
    }
    this.allocations.clear();
  }
  snapshot() {
    return {
      limit: this.limit,
      live: this.live,
      peak: this.peak,
      events: this.events,
      kind: 'conservative owned reservation accounting, NOT RSS or complete engine certification',
      assumptions: { number: 8, reference: 8, objectHeader: 64, arrayHeader: 64, mapOrSetEntry: 128, utf16Char: 2, dynamicArrayCapacityFactor: 2 },
      untracked: ['runtime/GC/allocator internals', 'source parsing and module caches', 'production geometry preparation before constructor', 'Clipper engine transient allocations', 'independent oracle and dense evaluator', 'serialized export after constructor'],
    };
  }
}

export class OwnedMemoryScope extends OwnedMemory {
  constructor(parent, prefix) {
    super(parent.charge);
    this.parent = parent;
    this.prefix = prefix;
    this.limit = parent.limit;
  }
  parent;
  prefix;
  reserve(label, bytes) {
    this.parent.reserve(this.prefix + label, bytes);
    try {
      super.reserve(label, bytes);
    } catch (e) {
      const amount = this.parent.allocations.get(this.prefix + label);
      if (amount !== void 0) {
        this.parent.live -= amount;
        this.parent.allocations.delete(this.prefix + label);
      }
      throw e;
    }
  }
  rollback() {
    for (const [label, bytes] of this.allocations) {
      this.parent.live -= bytes;
      this.parent.allocations.delete(this.prefix + label);
      this.parent.events.push({ kind: 'scope rollback precharged cleanup', label: this.prefix + label, bytes, live: this.parent.live });
    }
    super.rollback();
  }
}

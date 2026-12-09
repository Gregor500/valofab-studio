// Runtime mathematics and guards retained from Valofab 9e3c7408; type-only declarations removed.
import { capacityFailure, dataArray, dataRecord, projectSourceStorage, SourceCapacityError, stringBytes } from './sourceStorage.js';
const limits = { C: 100, L: 2e4, Q: 40200, T: 2e4, S: 65536, P: 65536 };
const ledgers = /* @__PURE__ */ new WeakSet();
const numeric = v => {
  if (typeof v !== 'number' || !Number.isFinite(v)) return capacityFailure('nonfinite');
  return v;
};
const boolean = v => {
  if (typeof v !== 'boolean') return capacityFailure('boolean');
  return v;
};
const point = v => {
  const p = dataRecord(v, ['x', 'y']);
  numeric(p.x);
  numeric(p.y);
};
const pair = v => {
  const a = dataArray(v, 2);
  if (a.length !== 2) capacityFailure('interval');
  return [numeric(a[0]), numeric(a[1])];
};
function createSourceLedger() {
  const counts = { C: 0, L: 0, Q: 0, T: 0, S: 0, P: 0 };
  const add = (key, amount) => {
    if (typeof key !== 'string' || !Object.hasOwn(limits, key)) capacityFailure('ledger-key');
    if (!Number.isSafeInteger(amount) || amount < 0 || amount > limits[key] - counts[key]) capacityFailure(key);
    counts[key] += amount;
  };
  const tree = v => {
    if (typeof v === 'number') {
      numeric(v);
      add('P', 1);
    } else if (Array.isArray(v)) {
      add('S', v.length);
      for (const x of v) tree(x);
    } else if (v && typeof v === 'object') {
      add('S', 1);
      for (const x of Object.values(v)) tree(x);
    }
  };
  const curve = (value, interval) => {
    const c = dataRecord(value), [a, b] = pair(interval);
    if (!(a < b)) capacityFailure('interval');
    let full = [0, 1];
    switch (c.kind) {
      case 'line': {
        dataRecord(c, ['kind', 'a', 'b']);
        point(c.a);
        point(c.b);
        add('S', 3);
        add('P', 4);
        add('T', 2);
        break;
      }
      case 'polyline': {
        dataRecord(c, ['kind', 'sourceType', 'closed', 'vertices']);
        if (c.sourceType !== 'LWPOLYLINE' && c.sourceType !== 'POLYLINE') capacityFailure('polyline-type');
        const closed = boolean(c.closed), vertices = dataArray(c.vertices, 5e4);
        if (vertices.length < 2) capacityFailure('vertices');
        const edges = vertices.length - (closed ? 0 : 1);
        add('S', vertices.length + edges);
        add('P', 2 * vertices.length);
        for (const v of vertices) {
          const x = dataRecord(v, ['point', 'bulge']);
          point(x.point);
          numeric(x.bulge);
        }
        for (let i = 0; i < vertices.length; i++) {
          const v = vertices[i];
          if (i < edges && v.bulge !== 0) add('P', 1);
          const previous = vertices[(i + vertices.length - 1) % vertices.length];
          if ((i < edges && v.bulge === 0) || ((i > 0 || closed) && previous.bulge === 0)) add('T', 1);
        }
        break;
      }
      case 'circle':
        dataRecord(c, ['kind', 'center', 'radius']);
        point(c.center);
        numeric(c.radius);
        full = [0, Math.PI * 2];
        break;
      case 'arc':
        dataRecord(c, ['kind', 'center', 'radius', 'start', 'sweep', ...(Object.hasOwn(c, 'degreeChart') ? ['degreeChart'] : [])]);
        if (Object.hasOwn(c, 'degreeChart')) {
          const d = dataRecord(c.degreeChart, ['startDeg', 'endDeg', 'xSign', 'ySign', 'reversed']);
          for (const key of ['startDeg', 'endDeg', 'xSign', 'ySign']) numeric(d[key]);
          boolean(d.reversed);
        }
        point(c.center);
        numeric(c.radius);
        numeric(c.start);
        numeric(c.sweep);
        break;
      case 'ellipse':
        dataRecord(c, ['kind', 'center', 'major', 'ratio', 'normal', 'domain']);
        point(c.center);
        point(c.major);
        numeric(c.ratio);
        numeric(c.normal);
        full = pair(c.domain);
        break;
      case 'spline': {
        dataRecord(c, ['kind', 'degree', 'controls', 'knots', 'weights', 'domain', 'flags', 'fit', 'startTangent', 'endTangent', 'tolerances']);
        const degree = numeric(c.degree);
        if (!Number.isInteger(degree) || degree < 1 || degree > 25) capacityFailure('degree');
        const controls = dataArray(c.controls, 5e4), knots = dataArray(c.knots, 50026);
        if (controls.length <= degree || knots.length !== controls.length + degree + 1) capacityFailure('spline-counts');
        for (const p of controls) point(p);
        for (const k of knots) numeric(k);
        if (c.weights !== null) {
          const weights = dataArray(c.weights, 5e4);
          if (weights.length !== controls.length) capacityFailure('weight-count');
          for (const w of weights) if (numeric(w) <= 0) capacityFailure('weights');
        }
        for (const p of dataArray(c.fit)) point(p);
        if (c.startTangent !== null) point(c.startTangent);
        if (c.endTangent !== null) point(c.endTangent);
        const tolerances = dataArray(c.tolerances, 3);
        if (tolerances.length !== 3) capacityFailure('tolerances');
        for (const t of tolerances) if (t !== null) numeric(t);
        numeric(c.flags);
        full = pair(c.domain);
        break;
      }
      default:
        capacityFailure('unknown-native');
    }
    if (c.kind === 'line' || c.kind === 'polyline') {
      if (a !== full[0] || b !== full[1]) {
        add('S', 1);
        add('P', 2);
      }
    } else {
      add('S', 1);
      add('P', 2);
      tree(c);
    }
  };
  const native = value => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) capacityFailure('native-shape');
    const n = dataRecord(value, ['kind', 'coordinates', 'closed', 'spans']);
    if (n.kind !== 'native-curves-v1' || n.coordinates !== 'editor-y-down-mm') capacityFailure('native-shape');
    boolean(n.closed);
    const spans = dataArray(n.spans, 5e4);
    if (!spans.length) capacityFailure('spans');
    add('S', 1);
    for (const value2 of spans) {
      const s = dataRecord(value2, ['id', 'sourceHandle', 'sourceType', 'sourceNormal', 'curve', 'interval', 'reversed', 'fidelity', 'operations']);
      if (typeof s.id !== 'string' || !s.id.length || s.id.length > 1024 || (s.sourceHandle !== null && typeof s.sourceHandle !== 'string') || typeof s.sourceType !== 'string') capacityFailure('native-provenance');
      const normal = dataArray(s.sourceNormal, 3);
      if (normal.length !== 3) capacityFailure('normal');
      for (const x of normal) numeric(x);
      boolean(s.reversed);
      if (s.fidelity !== 'source-exact' && s.fidelity !== 'exact-derived' && s.fidelity !== 'smooth-approximation') capacityFailure('fidelity');
      for (const op of dataArray(s.operations)) if (typeof op !== 'string') capacityFailure('operation');
      curve(s.curve, s.interval);
    }
  };
  const ledger = {
    add,
    counts: () => ({ ...counts }),
    borders(input) {
      const borders = dataArray(projectSourceStorage(input));
      add('C', borders.length);
      for (const value of borders) {
        const b = dataRecord(value);
        if (Object.hasOwn(b, 'native') && b.native !== void 0) native(b.native);
        else {
          const polygon = dataRecord(b.polygon), loop = dataRecord(b.loop);
          const points = dataArray(polygon.points);
          add('L', points.length);
          add('T', points.length);
          add('S', points.length);
          add('P', 2 * points.length);
          for (const s of dataArray(loop.segments)) add('Q', dataArray(dataRecord(s).points).length);
        }
      }
    },
  };
  Object.freeze(ledger);
  ledgers.add(ledger);
  return ledger;
}
function requireSourceLedger(ledger) {
  if (!ledgers.has(ledger)) capacityFailure('ledger-owner');
}
function inspectSourceCapacity(borders) {
  try {
    const ledger = createSourceLedger();
    ledger.borders(borders);
    return { kind: 'fits', counts: ledger.counts() };
  } catch (error) {
    if (!(error instanceof SourceCapacityError)) throw error;
    return { kind: 'blocked', code: error.code, message: error.message };
  }
}
function assertSourceCapacity(borders) {
  const result = inspectSourceCapacity(borders);
  if (result.kind === 'blocked') capacityFailure(result.code);
  return result;
}
const IMPORT_RESOURCE_LIMITS = Object.freeze({
  files: 256,
  groups: 262144,
  rawScalars: 524288,
  parserObjects: 16777216,
  parserSlots: 67108864,
  parserCopies: 137438953472,
  objects: 16777216,
  slots: 67108864,
  characters: 1073741824,
  backing: 536870912,
  points: 2097152,
  charWork: 137438953472,
  slotWork: 17179869184,
  scalarWork: 137438953472,
  intervals: 1073741824,
  hashBlocks: 4194304,
  limbWork: 1073741824,
  comparisons: 16777216,
  postObjects: 8388608,
  postSlots: 33554432,
  postCharacters: 134217728,
  depth: 32,
  elapsedMs: 131072,
});
// Local import owners retain the source's admission and lifetime guards. The
// former cross-worker grants and publication protocol are absent because no
// active app path imports those services; workers own and terminate one job.
const runtimeImports = new WeakSet();
const importDomains = new WeakSet();
const loadKeys = ['objects', 'slots', 'characters', 'backing', 'points'];
function importInteger(value) {
  if (!Number.isSafeInteger(value) || value < 0) capacityFailure('import-integer');
  return value;
}
function importSum(...values) {
  let sum = 0;
  for (const value of values) {
    importInteger(value);
    if (value > Number.MAX_SAFE_INTEGER - sum) capacityFailure('import-overflow');
    sum += value;
  }
  return sum;
}
function importProduct(a, b) {
  importInteger(a);
  importInteger(b);
  if (a !== 0 && b > Math.floor(Number.MAX_SAFE_INTEGER / a)) capacityFailure('import-overflow');
  return a * b;
}
class ImportStructureError extends Error {}
function normalizedLoad(value) {
  const out = { objects: 0, slots: 0, characters: 0, backing: 0, points: 0 };
  for (const key in value) {
    if (!Object.hasOwn(value, key) || !loadKeys.includes(key)) capacityFailure('import-load-key');
    const d = Object.getOwnPropertyDescriptor(value, key);
    if (!Object.hasOwn(d, 'value')) capacityFailure('import-load-descriptor');
    out[key] = importInteger(d.value);
  }
  return out;
}
function createImportDomain() {
  const live = { objects: 0, slots: 0, characters: 0, backing: 0, points: 0 };
  const peak = { ...live };
  const makeDrop = amount => {
    let active = true;
    const drop = () => {
      if (!active) return;
      active = false;
      for (const key of loadKeys) live[key] -= amount[key];
    };
    return drop;
  };
  const domain = Object.freeze({
    reserve(request) {
      const load = Object.freeze({ objects: importInteger(request.objects ?? 0), slots: importInteger(request.slots ?? 0), characters: importInteger(request.characters ?? 0), backing: importInteger(request.backing ?? 0), points: importInteger(request.points ?? 0) });
      for (const key of loadKeys) if (importInteger(load[key] ?? 0) > IMPORT_RESOURCE_LIMITS[key] - live[key]) capacityFailure('import-domain-' + key);
      for (const key of loadKeys) {
        live[key] += load[key] ?? 0;
        peak[key] = Math.max(peak[key], live[key]);
      }
      return makeDrop({ ...load });
    },
    snapshot: () => ({ live: { ...live }, peak: { ...peak } }),
  });
  importDomains.add(domain);
  return domain;
}
function createImportBudget(options = {}) {
  const limits2 = { ...IMPORT_RESOURCE_LIMITS };
  for (const [key, amount] of Object.entries(options.limits ?? {})) {
    if (!Object.hasOwn(limits2, key) || !Number.isSafeInteger(amount) || amount < 0 || amount > limits2[key]) capacityFailure('import-control');
    limits2[key] = amount;
  }
  const domain = options.domain ?? createImportDomain();
  if (!importDomains.has(domain)) capacityFailure('import-domain-owner');
  const now = options.now ?? (() => performance.now());
  let previous = now(), ended = false, failed = false;
  if (!Number.isFinite(previous) || previous < 0) capacityFailure('import-clock');
  const expires = previous + limits2.elapsedMs;
  const wallExpires = Date.now() + limits2.elapsedMs;
  const used = Object.fromEntries(Object.keys(limits2).map(k => [k, 0]));
  const live = { objects: 0, slots: 0, characters: 0, backing: 0, points: 0 };
  const peak = { ...live };
  const held = /* @__PURE__ */ new Set();
  const rootDrops = /* @__PURE__ */ new Set();
  const guard = action => {
    try {
      return action();
    } catch (error) {
      if (error instanceof SourceCapacityError) failed = true;
      throw error;
    }
  };
  let entering = false;
  const entry = action =>
    guard(() => {
      if (entering) {
        failed = true;
        capacityFailure('import-reentry');
      }
      entering = true;
      try {
        return action();
      } finally {
        entering = false;
      }
    });
  const checkCore = () => {
    const at = now();
    if (ended || failed || !Number.isFinite(at) || at < previous || at >= expires || Date.now() >= wallExpires) {
      failed = true;
      capacityFailure('import-expired-or-closed');
    }
    previous = at;
  };
  const check = () => entry(checkCore);
  const admit = (work, load) =>
    entry(() => {
      checkCore();
      for (const field in work) {
        const key = field;
        const amount = importInteger(work[key]);
        if (amount > limits2[key] - used[key]) capacityFailure('import-' + key);
      }
      if (load) {
        for (const key of loadKeys) if ((load[key] ?? 0) > limits2[key] - live[key]) capacityFailure('import-live-' + key);
      }
      const releaseDomain = load ? domain.reserve(load) : () => {};
      for (const field in work) used[field] += work[field];
      if (load)
        for (const key of loadKeys) {
          live[key] += load[key] ?? 0;
          peak[key] = Math.max(peak[key], live[key]);
        }
      return releaseDomain;
    });
  const spend = (key, amount) =>
    guard(() => {
      if (!Object.hasOwn(limits2, key) || key === 'elapsedMs' || key === 'depth') capacityFailure('import-' + key);
      importInteger(amount);
      entry(() => {
        checkCore();
        if (amount > limits2[key] - used[key]) capacityFailure('import-' + key);
        used[key] += amount;
      });
    });
  const allocate = (load, extra = {}) => {
    const work = { ...extra, slotWork: importSum(extra.slotWork ?? 0, load.objects, load.slots, load.points), charWork: importSum(extra.charWork ?? 0, load.characters), scalarWork: importSum(extra.scalarWork ?? 0, load.backing) };
    const releaseDomain = admit(work, load);
    let active = true;
    const drop = () => {
      if (!active) return;
      active = false;
      for (const key of loadKeys) live[key] -= load[key];
      releaseDomain();
      held.delete(drop);
    };
    held.add(drop);
    return drop;
  };
  const reserve = request => guard(() => allocate(normalizedLoad(request)));
  const budget = Object.freeze({
    check,
    guard,
    fail(reason, message) {
      failed = true;
      if (message !== void 0) {
        const error = new SourceCapacityError(reason);
        error.message = message;
        throw error;
      }
      return capacityFailure(reason);
    },
    spend,
    reserve,
    ceiling: key => limits2[key],
    cancel() {
      failed = true;
    },
    /** Caller must first drop its runtime roots/settle nonabortable reads. This
     * is not GC, mutation of published geometry, or destruction of borrowed data. */
    onDispose(drop) {
      if (ended) {
        drop();
        return;
      }
      rootDrops.add(drop);
    },
    dispose() {
      ended = true;
      for (const drop of rootDrops) drop();
      rootDrops.clear();
      for (const drop of [...held]) drop();
    },
    snapshot: () => Object.freeze({ used: { ...used }, live: { ...live }, peak: { ...peak }, expires, ended, failed }),
  });
  runtimeImports.add(budget);
  return budget;
}
function requireImportBudget(budget) {
  if (!runtimeImports.has(budget)) capacityFailure('import-owner');
}
function importAdd(a, b) {
  importInteger(a);
  importInteger(b);
  if (b > Number.MAX_SAFE_INTEGER - a) capacityFailure('import-overflow');
  return a + b;
}
function checkImportExpansionCore(actual, upper, budget) {
  requireImportBudget(budget);
  budget.check();
  importInteger(actual);
  importInteger(upper);
  if (actual > upper) capacityFailure('import-expansion-underreserved');
}
function importJsonStringBytes(text) {
  return importInteger(stringBytes(text, Number.MAX_SAFE_INTEGER, true));
}
function checkImportExpansion(actual, upper, budget) {
  requireImportBudget(budget);
  return budget.guard(() => checkImportExpansionCore(actual, upper, budget));
}
export {
  IMPORT_RESOURCE_LIMITS,
  ImportStructureError,
  SourceCapacityError,
  assertSourceCapacity,
  checkImportExpansion,
  createImportBudget,
  createImportDomain,
  createSourceLedger,
  importAdd,
  importInteger,
  importJsonStringBytes,
  importProduct,
  importSum,
  inspectSourceCapacity,
  requireImportBudget,
  requireSourceLedger,
};

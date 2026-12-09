// Runtime mathematics and guards retained from Valofab 9e3c7408; type-only declarations removed.
import { createImportBudget, ImportStructureError, importJsonStringBytes, importSum, importProduct, requireImportBudget } from '../sourceCapacity.js';
import { withDegreeChart } from './arcAngles.js';
import { createSourceLedger, requireSourceLedger } from '../sourceCapacity.js';
import { capacityFailure, stringBytes, inspectSourceStorage } from '../sourceStorage.js';
import { engineeringDigest } from '../digest.js';
import { nativeEndpoints, nativeEndpointDistance } from './queries.js';
import { domain, TAU, transformNative, validateCurve, withNative } from './model.js';
function records(text, budget) {
  if (budget) {
    const raw = knownRaw.get(budget)?.get(text);
    if (!raw) capacityFailure('import-raw-required');
    budget.spend('charWork', importProduct(4, text.length));
    budget.spend('slotWork', importProduct(128, raw.groups));
    budget.reserve({ objects: importSum(16, importProduct(8, raw.groups)), slots: importSum(32, importProduct(32, raw.groups)), characters: importProduct(2, text.length) });
  }
  const lines = text.split(/\r\n|\n|\r/), result = [];
  let section = '', pending = false, current, poly;
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = Number(lines[i].trim()), v = lines[i + 1].trim();
    if (code === 0 && v === 'SECTION') {
      pending = true;
      continue;
    }
    if (pending && code === 2) {
      section = v;
      pending = false;
      continue;
    }
    if (code === 0 && v === 'ENDSEC') {
      section = '';
      current = void 0;
      poly = void 0;
      continue;
    }
    if (section !== 'ENTITIES') continue;
    if (code === 0) {
      current = { type: v, pairs: [] };
      if (v === 'VERTEX' && poly) {
        poly.vertices.push(current);
        continue;
      }
      if (v === 'SEQEND') {
        poly = void 0;
        current = void 0;
        continue;
      }
      result.push(current);
      poly = v === 'POLYLINE' ? current : void 0;
      if (poly) poly.vertices = [];
    } else if (current) current.pairs.push([code, v]);
  }
  return result;
}
const values = (r, c) => r.pairs.filter(([k]) => k === c).map(([, v]) => Number(v));
const num = (r, c, fallback = 0) => values(r, c)[0] ?? fallback;
const pt = (r, c = 10) => ({ x: num(r, c), y: num(r, c + 10) });
function points(r, c, scale) {
  const x = values(r, c), y = values(r, c + 10), z = values(r, c + 20);
  if (x.length !== y.length || z.some(v => v !== 0) || (z.length !== 0 && z.length !== x.length)) throw new Error(`${r.type}: incomplete or nonplanar point records.`);
  return x.map((v, i) => ({ x: v * scale, y: y[i] * scale }));
}
function definition(r, scale) {
  const pos = (c2 = 10) => ({ x: num(r, c2) * scale, y: num(r, c2 + 10) * scale });
  const normal = num(r, 230, 1);
  if (num(r, 210) !== 0 || num(r, 220) !== 0 || ![-1, 1].includes(normal)) throw new Error(`${r.type}: only planar \xB1Z extrusion is supported.`);
  if (num(r, 39) !== 0 || num(r, 30) !== 0 || num(r, 31) !== 0 || num(r, 38) !== 0) throw new Error(`${r.type}: nonzero thickness/elevation is unsupported for manufacturing; flatten explicitly in CAD.`);
  let c;
  switch (r.type) {
    case 'LINE':
      c = { kind: 'line', a: pos(), b: pos(11) };
      break;
    case 'CIRCLE':
      c = { kind: 'circle', center: pos(), radius: num(r, 40) * scale };
      break;
    case 'ARC': {
      const startDeg = num(r, 50), endDeg = num(r, 51);
      if (![startDeg, endDeg].every(d => d >= 0 && d <= 360)) throw new Error('ARC: unsupported degree endpoint.');
      c = withDegreeChart({ kind: 'arc', center: pos(), radius: num(r, 40) * scale, start: 0, sweep: 1 }, { startDeg: startDeg === 360 ? 0 : startDeg, endDeg: endDeg === 360 ? 0 : endDeg, xSign: 1, ySign: 1, reversed: false });
      break;
    }
    case 'ELLIPSE': {
      const major = pos(11), ratio = num(r, 40);
      const start = num(r, 41), end = num(r, 42, TAU);
      if (!(ratio > 0 && ratio <= 1)) throw new Error('ELLIPSE: invalid axis ratio.');
      c = { kind: 'ellipse', center: pos(), major, ratio, normal, domain: [start, end] };
      break;
    }
    case 'SPLINE': {
      if ([32, 33].some(code => values(r, code).some(z => z !== 0))) throw new Error('SPLINE: nonzero tangent Z is unsupported.');
      const controls = points(r, 10, scale), degree = num(r, 71), knots = values(r, 40), weights = values(r, 41), flags = num(r, 70);
      if (!controls.length) throw new Error('Fit-only SPLINE is unsupported: provide a control-defined NURBS in CAD. No replacement geometry was imported.');
      if (num(r, 72, knots.length) !== knots.length || num(r, 73, controls.length) !== controls.length) throw new Error('SPLINE: declared knot/control counts disagree.');
      const fit = points(r, 11, scale);
      if (num(r, 74, fit.length) !== fit.length) throw new Error('SPLINE: fit-point count disagrees.');
      c = {
        kind: 'spline',
        degree,
        controls,
        knots,
        weights: weights.length ? weights : null,
        domain: [knots[degree], knots[controls.length]],
        flags,
        fit,
        tolerances: [42, 43, 44].map((code, i) => (r.pairs.some(([k]) => k === code) ? num(r, code) * (i === 0 ? 1 : scale) : null)),
        startTangent: r.pairs.some(([k]) => k === 12) ? pos(12) : null,
        endTangent: r.pairs.some(([k]) => k === 13) ? pos(13) : null,
      };
      break;
    }
    case 'POLYLINE':
    case 'LWPOLYLINE': {
      const flags = num(r, 70);
      if (flags & ~1) throw new Error(`${r.type}: mesh/3D/curve-fit flags are unsupported.`);
      if ([40, 41, 43].some(k => values(r, k).some(v => v !== 0)) || r.vertices?.some(v => [40, 41].some(k => num(v, k) !== 0))) throw new Error(`${r.type}: authored widths are unsupported for manufacturing; convert explicitly in CAD.`);
      const vertices = [];
      if (r.type === 'POLYLINE') {
        for (const v of r.vertices ?? []) {
          if (num(v, 30) !== 0 || num(v, 70) !== 0) throw new Error('POLYLINE: nonplanar/fit vertex unsupported.');
          vertices.push({ point: { x: pt(v).x * scale, y: pt(v).y * scale }, bulge: num(v, 42) });
        }
      } else {
        let vertex;
        for (const [code, v] of r.pairs) {
          if (code === 10) {
            vertex = { point: { x: Number(v) * scale, y: NaN }, bulge: 0 };
            vertices.push(vertex);
          } else if (code === 20 && vertex) vertex.point.y = Number(v) * scale;
          else if (code === 42 && vertex) vertex.bulge = Number(v);
        }
        if (num(r, 90, vertices.length) !== vertices.length) throw new Error('LWPOLYLINE: vertex count disagrees.');
      }
      c = { kind: 'polyline', sourceType: r.type, closed: !!(flags & 1), vertices };
      break;
    }
    default:
      throw new Error('Unsupported native entity.');
  }
  validateCurve(c);
  return c;
}
const supported = /* @__PURE__ */ new Set(['LINE', 'ARC', 'CIRCLE', 'ELLIPSE', 'SPLINE', 'LWPOLYLINE', 'POLYLINE']);
function chargeRecord(r, ledger) {
  const count = code => {
    let n = 0;
    for (const [k] of r.pairs) if (k === code) n++;
    return n;
  };
  const scalar = (code, fallback = 0) => {
    for (const [k, v] of r.pairs) if (k === code) return Number(v);
    return fallback;
  };
  if (r.type === 'LINE') {
    ledger.add('S', 3);
    ledger.add('P', 4);
    ledger.add('T', 2);
  } else if (r.type === 'CIRCLE' || r.type === 'ARC') {
    ledger.add('S', 3);
    ledger.add('P', r.type === 'CIRCLE' ? 5 : 7);
  } else if (r.type === 'ELLIPSE') {
    ledger.add('S', 6);
    ledger.add('P', 10);
  } else if (r.type === 'SPLINE') {
    const c = count(10), k = count(40), w = count(41), f = count(11), p = scalar(71);
    if (!c) throw new Error('Fit-only SPLINE is unsupported: provide a control-defined NURBS in CAD. No replacement geometry was imported.');
    if (!Number.isInteger(p) || p < 1 || p > 25 || c <= p || c > 5e4 || k !== c + p + 1 || (w !== 0 && w !== c)) capacityFailure('spline-counts');
    if (count(20) !== c || count(21) !== f || (count(30) !== 0 && count(30) !== c) || (count(31) !== 0 && count(31) !== f) || scalar(72, k) !== k || scalar(73, c) !== c || scalar(74, f) !== f) capacityFailure('spline-counts');
    const t = Number(count(12) > 0) + Number(count(13) > 0), z = Number(count(42) > 0) + Number(count(43) > 0) + Number(count(44) > 0);
    ledger.add('S', 7 + 2 * c + k + w + 2 * f + t);
    ledger.add('P', 6 + 2 * c + k + w + 2 * f + 2 * t + z);
  } else if (r.type === 'POLYLINE' || r.type === 'LWPOLYLINE') {
    const v = r.type === 'POLYLINE' ? (r.vertices?.length ?? 0) : count(10), closed = !!(scalar(70) & 1), edges = v - (closed ? 0 : 1);
    if (v < 2 || v > 5e4 || (r.type === 'LWPOLYLINE' && scalar(90, v) !== v)) capacityFailure('vertices');
    ledger.add('S', v + edges);
    ledger.add('P', 2 * v);
    let previous = false, first = false;
    const vertex = (bulge, index) => {
      if (!Number.isFinite(bulge)) capacityFailure('nonfinite');
      const outgoing = index < edges && bulge === 0;
      if (index < edges && bulge !== 0) ledger.add('P', 1);
      if (index === 0) first = outgoing;
      else if (previous || outgoing) ledger.add('T', 1);
      previous = outgoing;
    };
    if (r.type === 'POLYLINE') {
      for (const [i, record] of (r.vertices ?? []).entries()) {
        let bulge = 0;
        for (const [code, value] of record.pairs)
          if (code === 42) {
            bulge = Number(value);
            break;
          }
        vertex(bulge, i);
      }
    } else {
      let index = -1, bulge = 0;
      for (const [code, value] of r.pairs) {
        if (code === 10) {
          if (index >= 0) vertex(bulge, index);
          index++;
          bulge = 0;
        } else if (code === 42 && index >= 0) bulge = Number(value);
      }
      vertex(bulge, index);
    }
    if (first || (closed && previous)) ledger.add('T', 1);
  }
}

function importNativeCore(text, scale, eps, prefix, ledger = createSourceLedger(), budget) {
  requireSourceLedger(ledger);
  stringBytes(text);
  inspectSourceStorage(text, 36);
  if (budget && !knownRaw.get(budget)?.has(text)) scanRawImport(text, budget);
  if (budget) {
    budget.spend('charWork', importProduct(32, text.length));
    const sourceJsonBytes = knownRaw.get(budget).get(text).jsonBytes;
    const digestBlocks = Math.floor(sourceJsonBytes / 64) + 2;
    budget.spend('hashBlocks', digestBlocks);
    budget.spend('scalarWork', importProduct(8192, digestBlocks));
    budget.reserve({ characters: importProduct(8, text.length), backing: importSum(importProduct(2, sourceJsonBytes), 1056) });
  }
  const source = records(text, budget), chains = [];
  for (const r of source) if (supported.has(r.type)) chargeRecord(r, ledger);
  const sourceIdentity = engineeringDigest(text);
  source.forEach((r, index) => {
    if (!supported.has(r.type)) return;
    if (budget) {
      let pairs = r.pairs.length;
      for (const child of r.vertices ?? []) pairs = importSum(pairs, child.pairs.length);
      budget.spend('slotWork', importProduct(128, pairs));
      budget.reserve({ objects: importSum(128, importProduct(16, pairs)), slots: importSum(256, importProduct(128, pairs)) });
    }
    const curve = definition(r, scale), normal = [num(r, 210), num(r, 220), num(r, 230, 1)];
    const n = {
      kind: 'native-curves-v1',
      coordinates: 'editor-y-down-mm',
      closed: false,
      spans: [{ id: `${sourceIdentity}:entity:${index}`, sourceHandle: r.pairs.find(([k]) => k === 5)?.[1] ?? null, sourceType: r.type, sourceNormal: normal, curve, interval: domain(curve), reversed: false, fidelity: 'source-exact', operations: [] }],
    };
    const ocs = ['ARC', 'CIRCLE', 'LWPOLYLINE', 'POLYLINE'].includes(r.type);
    const editor = transformNative(n, ocs && normal[2] === -1 ? -1 : 1, -1);
    if (budget) reserveImportEndpoints(curve, budget);
    const ends = nativeEndpoints(editor);
    budget?.check();
    if (ends.status !== 'verified') throw new Error(ends.message);
    chains.push({ spans: editor.spans, start: ends.start, end: ends.end });
  });
  const matches = (a, b) => {
    budget?.spend('comparisons', 1);
    budget?.spend('intervals', 128);
    budget?.spend('scalarWork', 8192);
    const drop = budget?.reserve({ objects: 512, slots: 2048 });
    let ambiguous, close;
    try {
      {
        const d = nativeEndpointDistance(a, b);
        ambiguous = d[0] < eps && d[1] >= eps;
        close = d[1] < eps;
      }
    } finally {
      drop?.();
    }
    if (ambiguous) throw new Error('Native endpoint join is numerically ambiguous.');
    return close;
  };
  const closed = c => matches(c.start, c.end);
  const reverse = c => {
    budget?.reserve({ objects: c.spans.length + 1, slots: 16 * c.spans.length + 4 });
    budget?.spend('slotWork', 4 * c.spans.length);
    return { start: c.end, end: c.start, spans: [...c.spans].reverse().map(s => ({ ...s, reversed: !s.reversed })) };
  };
  const result = [];
  while (chains.length) {
    budget?.spend('slotWork', chains.length);
    let c = chains.shift();
    while (!closed(c)) {
      const choices = atEnd2 =>
        chains.flatMap((next2, i2) => {
          budget?.spend('comparisons', 1);
          budget?.reserve({ objects: 2, slots: 4 });
          if (closed(next2)) return [];
          const target = atEnd2 ? c.end : c.start;
          const first = matches(target, atEnd2 ? next2.start : next2.end);
          const last = matches(target, atEnd2 ? next2.end : next2.start);
          if (first && last) throw new Error('Ambiguous native endpoint branches.');
          return first || last ? [{ i: i2, next: last ? reverse(next2) : next2 }] : [];
        });
      let atEnd = true, candidates = choices(true);
      if (!candidates.length) {
        atEnd = false;
        candidates = choices(false);
      }
      if (candidates.length > 1) throw new Error('Ambiguous native endpoint branches.');
      if (!candidates.length) break;
      const { i, next } = candidates[0];
      budget?.reserve({ objects: 1, slots: importSum(c.spans.length, next.spans.length, 4) });
      budget?.spend('slotWork', importSum(c.spans.length, next.spans.length, chains.length));
      c = atEnd ? { start: c.start, end: next.end, spans: [...c.spans, ...next.spans] } : { start: next.start, end: c.end, spans: [...next.spans, ...c.spans] };
      chains.splice(i, 1);
    }
    if (!closed(c)) throw new Error('Open native chain is unsupported for manufacturing. Join the source entities into closed contours in CAD; no closing segment was invented.');
    const id = `dxf_${prefix}_${result.length}`;
    ledger.add('C', 1);
    ledger.add('S', 1);
    result.push(withNative({ id, role: 'unknown', depth: -1, parentId: null, polygon: { points: [] }, loop: { segments: [] } }, { kind: 'native-curves-v1', coordinates: 'editor-y-down-mm', closed: closed(c), spans: c.spans }, budget));
  }
  return result;
}
const knownRaw = /* @__PURE__ */ new WeakMap();
const rawPointEntities = /* @__PURE__ */ new Set(['LINE', 'CIRCLE', 'ARC', 'ELLIPSE', 'SPLINE', 'LWPOLYLINE', 'POLYLINE', 'VERTEX', '3DFACE']);
const rawNames = ['SECTION', 'ENDSEC', 'EOF', 'TABLE', 'ENDTAB', 'BLOCK', 'ENDBLK', 'POLYLINE', 'VERTEX', 'SEQEND', 'LWPOLYLINE', '3DFACE', 'LINE', 'MTEXT', 'TEXT', 'SPLINE', 'CIRCLE', 'ARC', 'ELLIPSE', 'LAYER', 'VPORT', 'HEADER', 'TABLES', 'BLOCKS', 'ENTITIES'];
function scanRawImportCore(text, budget) {
  requireImportBudget(budget);
  if (typeof text !== 'string') budget.fail('import-source-text');
  budget.reserve({ objects: 20, slots: 96, characters: importProduct(2, text.length) });
  budget.spend('charWork', importProduct(text.length, 16));
  const jsonBytes = importJsonStringBytes(text);
  if (jsonBytes > 20 * 1024 * 1024) capacityFailure('bytes');
  let offset = 0, start = 0, end = 0, groups = 0;
  const white = c => (c >= 9 && c <= 13) || c === 32 || c === 5760 || c === 160 || c === 65279 || (c >= 8192 && c <= 8202) || c === 8232 || c === 8233 || c === 8239 || c === 8287 || c === 12288;
  const line = () => {
    start = offset;
    while (offset < text.length && text.charCodeAt(offset) !== 10 && text.charCodeAt(offset) !== 13) offset++;
    end = offset;
    if (offset < text.length) {
      const cr = text.charCodeAt(offset++) === 13;
      if (cr && text.charCodeAt(offset) === 10) offset++;
    }
    while (start < end && white(text.charCodeAt(start))) start++;
    while (end > start && white(text.charCodeAt(end - 1))) end--;
  };
  const equals = word => {
    if (end - start !== word.length) return false;
    for (let i = 0; i < word.length; i++) if (text.charCodeAt(start + i) !== word.charCodeAt(i)) return false;
    return true;
  };
  const integer = () => {
    let i = start, sign = 1, number = 0;
    if (text.charCodeAt(i) === 45) {
      sign = -1;
      i++;
    }
    if (i === end) throw new ImportStructureError('DXF: missing integer group code/count.');
    for (; i < end; i++) {
      const digit = text.charCodeAt(i) - 48;
      if (digit < 0 || digit > 9 || number > (Number.MAX_SAFE_INTEGER - digit) / 10) throw new ImportStructureError('DXF: noncanonical or nonfinite integer group code/count.');
      number = number * 10 + digit;
    }
    return sign * number;
  };
  let section = '', pendingSection = false, table = '', pendingTable = false, layer = false, viewport = false, block = false, poly = false, entity = '', expectedY = 0, stopped = false, h = 0, d90 = 0;
  const finishRecord = () => {
    if (entity === 'LWPOLYLINE' && h) {
      if (!(d90 > 0)) throw new ImportStructureError('LWPOLYLINE: finite positive vertex declaration required.');
    }
    h = 0;
    d90 = 0;
  };
  while (offset < text.length) {
    line();
    const code = integer();
    if (offset >= text.length) break;
    line();
    budget.spend('groups', 1);
    budget.spend('rawScalars', 2);
    groups++;
    budget.spend('slotWork', 256);
    if (stopped) continue;
    if (expectedY && code !== expectedY) throw new ImportStructureError('DXF: incomplete adjacent point coordinate groups.');
    expectedY = 0;
    if ((code === 0 || code === 2 || code === 3 || code === 9) && (equals('__proto__') || equals('constructor') || equals('prototype'))) throw new ImportStructureError('DXF: reserved dynamic dictionary/entity name.');
    let word = '';
    if (code === 0 || code === 2) {
      for (let keyword = 0; keyword < rawNames.length; keyword++)
        if (equals(rawNames[keyword])) {
          word = rawNames[keyword];
          break;
        }
    }
    if (pendingSection) {
      if (code !== 2) throw new ImportStructureError('DXF: SECTION requires its name.');
      section = word || 'UNKNOWN';
      pendingSection = false;
      continue;
    }
    if (pendingTable) {
      if (code !== 2) throw new ImportStructureError('DXF: TABLE requires its name.');
      table = word || 'UNKNOWN';
      pendingTable = false;
      continue;
    }
    if (code === 0) {
      finishRecord();
      if (poly && word !== 'VERTEX' && word !== 'SEQEND') throw new ImportStructureError('POLYLINE: VERTEX/SEQEND boundary required before parser admission.');
      if (layer && word !== 'LAYER' && word !== 'ENDTAB') throw new ImportStructureError('LAYER: nonprogressing table delimiter rejected before parser admission.');
      if (viewport && word !== 'VPORT' && word !== 'ENDTAB') throw new ImportStructureError('VPORT: nonprogressing table delimiter rejected before parser admission.');
      if (word === 'SECTION') {
        if (section || table || block) throw new ImportStructureError('DXF: nested SECTION.');
        pendingSection = true;
      } else if (word === 'ENDSEC') {
        if (!section || table || block) throw new ImportStructureError('DXF: unmatched ENDSEC.');
        section = '';
      } else if (word === 'TABLE') {
        if (section !== 'TABLES' || table) throw new ImportStructureError('DXF: invalid TABLE boundary.');
        pendingTable = true;
      } else if (word === 'ENDTAB') {
        if (!table) throw new ImportStructureError('DXF: unmatched ENDTAB.');
        table = '';
        layer = false;
        viewport = false;
      } else if (word === 'BLOCK') {
        if (section !== 'BLOCKS' || block) throw new ImportStructureError('DXF: invalid BLOCK boundary.');
        block = true;
      } else if (word === 'ENDBLK') {
        if (!block) throw new ImportStructureError('DXF: unmatched ENDBLK.');
        block = false;
      } else if (word === 'EOF') {
        if (section || table || block) throw new ImportStructureError('DXF: premature EOF.');
        stopped = true;
      }
      if (word === 'POLYLINE') poly = true;
      if (word === 'SEQEND') poly = false;
      if (table === 'LAYER' && word === 'LAYER') layer = true;
      if (table === 'VPORT' && word === 'VPORT') viewport = true;
      entity = word;
    } else {
      if (code === 10) {
        h++;
      }
      if (code === 90 && entity === 'LWPOLYLINE') {
        const count = integer();
        if (count <= 0) throw new ImportStructureError('LWPOLYLINE: nonpositive vertex declaration.');
        d90 = Math.max(d90, count);
      }
      if (code >= 10 && code <= 17 && (section === 'HEADER' || entity === 'BLOCK' || table === 'VPORT' || rawPointEntities.has(entity))) expectedY = code + 10;
    }
  }
  finishRecord();
  if (poly || table || block || section || pendingSection || pendingTable || expectedY) throw new ImportStructureError('DXF: incomplete section/table/block/compound structure.');
  // The active importer owns its allocations directly. Legacy parser expansion
  // grants are no longer produced or consumed; raw structure guards remain above.
  const inventory = Object.freeze({ groups, jsonBytes });
  let receipts = knownRaw.get(budget);
  if (!receipts) {
    receipts = /* @__PURE__ */ new Map();
    knownRaw.set(budget, receipts);
    const owned = receipts;
    budget.onDispose(() => {
      owned.clear();
      knownRaw.delete(budget);
    });
  }
  receipts.set(text, inventory);
  budget.check();
  return inventory;
}

function reserveImportEndpoints(curve, budget) {
  let n = 2, k = 4, p = 1, extra = 0, edges = 1;
  if (curve.kind === 'spline') {
    n = curve.controls.length;
    k = curve.knots.length;
    p = curve.degree;
    extra = curve.fit.length + (curve.weights?.length ?? 0);
  }
  if (curve.kind === 'polyline') {
    edges = curve.vertices.length;
    n = 3;
    k = 6;
    p = 2;
  }
  let nj = 0, kj = 0, evaluations = 0;
  for (let j = 0; j < 4; j++) {
    nj += Math.max(n - j, 0);
    kj += Math.max(k - 2 * j, 0);
    const degree = p - j;
    if (degree >= 0) evaluations += Math.max(n - j, 0) + degree + 1 + (degree * (degree + 1)) / 2;
  }
  const analytic = curve.kind === 'circle' || curve.kind === 'arc' || curve.kind === 'ellipse';
  const intervals = analytic ? 4096 : importSum(importProduct(edges, 32 * nj + 384), 80 * evaluations + 1024);
  budget.spend('intervals', intervals);
  budget.spend('scalarWork', importProduct(64, intervals));
  budget.spend('slotWork', importProduct(128, importSum(k, n, extra, edges, 1)));
  const canonicalBound = importProduct(256, importSum(k, n, extra, edges, 1));
  budget.spend('charWork', importProduct(8, canonicalBound));
  const hashBlocks = Math.floor(canonicalBound / 64) + 2;
  budget.spend('hashBlocks', hashBlocks);
  budget.spend('scalarWork', importProduct(8192, hashBlocks));
  budget.reserve({
    objects: analytic ? 65536 : importSum(128, importProduct(edges, 64 * nj + 8 * kj + 128), 512 * evaluations),
    slots: analytic ? 131072 : importSum(4096, importProduct(edges, 64 * nj + 8 * kj + 128), 512 * evaluations),
    backing: importSum(1056, importProduct(768, importSum(k, n, extra, edges, 1))),
    characters: canonicalBound,
  });
  if (curve.kind === 'spline' && curve.flags & 2) {
    budget.spend('limbWork', importProduct(64 * 66, importSum(k, 2 * p + 1)));
    budget.reserve({ backing: importProduct(8, k), slots: importProduct(4 * 66 + 8, k), objects: importProduct(8, k) });
  }
}
function importNative(text, scale, eps, prefix, ledger = createSourceLedger(), budget) {
  const owner = budget ?? createImportBudget();
  try {
    requireImportBudget(owner);
    const result = owner.guard(() => importNativeCore(text, scale, eps, prefix, ledger, owner));
    owner.check();
    return result;
  } finally {
    if (!budget) owner.dispose();
  }
}
function scanRawImport(text, budget) {
  requireImportBudget(budget);
  return budget.guard(() => scanRawImportCore(text, budget));
}

export { importNative };

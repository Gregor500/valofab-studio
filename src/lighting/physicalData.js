// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
import { validateStock } from './stock.js';
import { canonicalJSON } from './digest.js';
function fail(message) {
  throw new Error('Invalid supplied electrical data: ' + message);
}
function fields(v, names) {
  if (!v || typeof v !== 'object' || Array.isArray(v) || Object.keys(v).length !== names.length || names.some(k => !Object.hasOwn(v, k))) fail('unsupported fields');
}
function number(v, min = 0) {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || Math.abs(v) > 1e6) fail('invalid number');
}
function text(v) {
  if (typeof v !== 'string' || !v.length || v.length > 4000) fail('invalid authority or ID');
}
function point(v) {
  fields(v, ['x', 'y']);
  number(v.x, -1e6);
  number(v.y, -1e6);
}
function list(v, max) {
  if (!Array.isArray(v) || v.length > max) fail('list cap');
}
function port(v) {
  fields(v, ['point', 'outward', 'straightExitMm', 'connector', 'currentA', 'z', 'polarity', 'authority']);
  point(v.point);
  point(v.outward);
  number(v.straightExitMm);
  number(v.currentA, 0.000001);
  number(v.z, -1e6);
  text(v.connector);
  text(v.authority);
  if (v.polarity !== 'paired-plus-return' || Math.abs(Math.hypot(v.outward.x, v.outward.y) - 1) > 1e-6) fail('invalid paired port direction');
}
export function validatePhysicalData(v) {
  canonicalJSON(v, 32);
  fields(v, ['productPorts', 'distribution', 'feeds', 'stock', 'cableRadiusMm', 'bendRadiusMm', 'layers']);
  const p = v;
  number(p.cableRadiusMm, 0.000001);
  number(p.bendRadiusMm, 0.000001);
  list(p.productPorts, 256);
  const products = new Set();
  for (const t of p.productPorts) {
    fields(t, ['productId', 'productVersion', 'body', 'voltage', 'ratedW', 'input', 'output', 'authority']);
    text(t.productId);
    text(t.productVersion);
    text(t.authority);
    const key = t.productId + ':' + t.productVersion;
    if (products.has(key)) fail('duplicate product ports');
    products.add(key);
    fields(t.body, ['length', 'width', 'height']);
    Object.values(t.body).forEach(n => number(n, 0.000001));
    number(t.voltage, 0.000001);
    number(t.ratedW, 0.000001);
    port(t.input);
    port(t.output);
  }
  if (p.distribution !== null) {
    fields(p.distribution, ['ratedCurrentA', 'sharedLoopOhm', 'portIds', 'authority']);
    number(p.distribution.ratedCurrentA, 0.000001);
    number(p.distribution.sharedLoopOhm);
    text(p.distribution.authority);
    list(p.distribution.portIds, 10000);
    p.distribution.portIds.forEach(text);
  }
  list(p.feeds, 10000);
  for (const f of p.feeds) {
    fields(f, ['id', 'domainId', 'port', 'maxCurrentA', 'maxModules', 'maxLengthMm', 'maxDropV', 'entryApproved', 'sourceApproach', 'sourceLoopOhm', 'authority']);
    text(f.id);
    text(f.domainId);
    text(f.authority);
    port(f.port);
    for (const k of ['maxCurrentA', 'maxModules', 'maxLengthMm', 'maxDropV']) number(f[k], 0.000001);
    if (!Number.isInteger(f.maxModules) || typeof f.entryApproved !== 'boolean') fail('feed rating or approval');
    number(f.sourceLoopOhm);
    if (f.sourceApproach !== null) {
      list(f.sourceApproach, 10000);
      if (f.sourceApproach.length < 2) fail('source approach needs points');
      f.sourceApproach.forEach(point);
    }
  }
  list(p.stock, 50000);
  for (const s of p.stock) {
    if (!s || typeof s !== 'object' || !('kind' in s)) fail('invalid stock');
    const base = ['kind', 'id', 'usableMm', 'currentA', 'connector', 'hotLoopOhmPerM', 'authority'];
    const keys = s.kind === 'factory-link' ? [...base, 'maxPitchMm'] : s.kind === 'cut-pigtail-pair' ? [...base, 'parentId', 'parentLengthMm', 'cutLossMm', 'intervals'] : s.kind === 'extension-assembly' ? [...base, 'interfaceOhm', 'terminationMm', 'serviceMm', 'serviceEnvelopeConfirmed'] : [];
    if (!keys.length) fail('unknown stock kind');
    fields(s, keys);
    const record = s;
    for (const k of ['id', 'connector', 'authority']) if (typeof record[k] !== 'string') fail('invalid stock text');
    for (const k of ['usableMm', 'currentA', 'hotLoopOhmPerM']) if (typeof record[k] !== 'number') fail('invalid stock number');
    if (record.kind === 'factory-link' && typeof record.maxPitchMm !== 'number') fail('invalid stock number');
    if (record.kind === 'extension-assembly') {
      for (const k of ['interfaceOhm', 'terminationMm', 'serviceMm']) if (typeof record[k] !== 'number') fail('invalid stock number');
      if (typeof record.serviceEnvelopeConfirmed !== 'boolean') fail('invalid stock confirmation');
    }
    if (record.kind === 'cut-pigtail-pair') {
      if (typeof record.parentId !== 'string') fail('invalid stock parent');
      if (typeof record.parentLengthMm !== 'number' || typeof record.cutLossMm !== 'number') fail('invalid stock number');
      if (!Array.isArray(record.intervals)) fail('invalid cut intervals');
      for (const interval of record.intervals) {
        list(interval, 2);
        if (interval.length !== 2) fail('invalid cut interval');
        if (interval.some(v => typeof v !== 'number')) fail('invalid cut interval');
      }
    }
  }
  validateStock(p.stock);
  list(p.layers, 256);
  for (const l of p.layers) {
    fields(l, ['z', 'clearanceMm', 'authority']);
    number(l.z, -1e6);
    number(l.clearanceMm, 0.000001);
    text(l.authority);
  }
}
export function physicalModules(seats, intent) {
  const data = intent.physicalData;
  if (!data) return { modules: [], issues: ['needs-ports-and-ratings'] };
  const records = new Map(intent.modules.map(m => [m.seatKey, m.product])), modules = [], issues = [];
  for (const seat of seats) {
    const product = records.get(seat.key) ?? intent.product, t = data.productPorts.find(t => t.productId === product.id && t.productVersion === product.version);
    if (!t || !product.body || canonicalJSON(t.body) !== canonicalJSON(product.body)) {
      issues.push('needs-matching-product-ports:' + product.id);
      continue;
    }
    if (product.voltage !== null && product.voltage !== t.voltage) {
      issues.push('blocked-product-voltage-conflict:' + product.id);
      continue;
    }
    const a = (seat.angle * Math.PI) / 180,
      c = Math.cos(a),
      s = Math.sin(a),
      transform = p => ({ ...structuredClone(p), point: { x: seat.x + p.point.x * c - p.point.y * s, y: seat.y + p.point.x * s + p.point.y * c }, outward: { x: p.outward.x * c - p.outward.y * s, y: p.outward.x * s + p.outward.y * c } });
    modules.push({ id: seat.key, seat, body: product.body, voltage: t.voltage, ratedCurrentA: t.ratedW / t.voltage, input: transform(t.input), output: transform(t.output) });
  }
  return { modules, issues: [...new Set(issues)] };
}
export function physicalRequest(data, modules, domains, intent, budget, topology) {
  const byId = new Map(intent.modules.map(m => [m.id, m.seatKey]));
  const lockedOrders = topology?.map(s => s.moduleKeys) ?? intent.strands.filter(s => s.locked || intent.connection === 'manual').map(s => s.moduleIds.map(id => byId.get(id) ?? id));
  return { modules, domains, distribution: data.distribution, feeds: data.feeds, stock: data.stock, cableRadiusMm: data.cableRadiusMm, bendRadiusMm: data.bendRadiusMm, layers: data.layers, ...(intent.strandCount !== null ? { strandCount: intent.strandCount } : {}), lockedOrders, budget };
}

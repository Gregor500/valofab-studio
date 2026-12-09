// Runtime mathematics and guards retained from Valofab 9e3c7408; type-only declarations removed.
const CENTRE_LAYER = 'LED_CENTRES_NONCUT';
import { backingCentreFitFailure } from './deliveryCentreFit.js';
import { withDegreeChart } from './arcAngles.js';
import { arcCorrespondence, decodedArcSpans, encloseParametricDifference } from './deliveryCorrespondence.js';
import { nativeQueryArithmetic as arithmetic } from './verification.js';
import { certifyNativeSource, queryNativeContour } from './queries.js';
import { validateCurve } from './model.js';
import { createSourceLedger } from '../sourceCapacity.js';
import { hashBytes } from '../digest.js';
import { RearSupportVerificationFailure, verifyDecodedSupportBackingFit, verifyRearSupportEntities } from './rearSupportVerification.js';
import { DIAGNOSTIC_WORK_LIMIT, DIAGNOSTIC_WORK_SENTINEL, DELIVERY_LOCAL_QUERY_LIMIT } from './diagnosticWorkPolicy.js';

const DELIVERY_BYTE_LIMIT = 20 * 1024 * 1024;
class DeliveryFailure extends Error {
  constructor(code, message, target) {
    super(message);
    this.code = code;
    this.target = target;
  }
  code;
  target;
}
class DeliveryLedger {
  constructor(used) {
    this.used = used;
    if (!Number.isSafeInteger(used) || used < 0 || used > DIAGNOSTIC_WORK_LIMIT) throw new DeliveryFailure('invalid', 'Invalid consumed arrangement work.');
  }
  used;
  localQueryAllowance() {
    const remaining = DIAGNOSTIC_WORK_LIMIT - this.used;
    if (remaining <= 0) throw new DeliveryFailure('work-budget', 'Combined machining/delivery work budget exhausted.');
    return Math.min(DELIVERY_LOCAL_QUERY_LIMIT, remaining);
  }
  spend(n = 1) {
    if (!Number.isSafeInteger(n) || n < 0) throw new DeliveryFailure('invalid', 'Invalid delivery work charge.');
    this.used = Math.min(DIAGNOSTIC_WORK_SENTINEL, this.used + n);
    if (this.used > DIAGNOSTIC_WORK_LIMIT) throw new DeliveryFailure('work-budget', 'Combined machining/delivery work budget exhausted.');
  }
}
const invalid = message => {
  throw new DeliveryFailure('invalid', message);
};
const numeric = s => {
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(s.trim())) invalid('Malformed numeric DXF field.');
  const n = Number(s);
  if (!Number.isFinite(n)) invalid('Nonfinite DXF field.');
  return n;
};
function recordCurve(type, groups) {
  const byCode = /* @__PURE__ */ new Map();
  for (const [code, value] of groups) {
    const values2 = byCode.get(code);
    if (values2) values2.push(value);
    else byCode.set(code, [value]);
  }
  const values = code => byCode.get(code) ?? [];
  const one = (code, fallback) => {
    const v = values(code);
    if (v.length > 1 || (!v.length && fallback === void 0)) invalid(`Missing/duplicate ${type} field ${code}.`);
    return v[0] ?? fallback;
  };
  const n = (code, fallback) => numeric(one(code, fallback === void 0 ? void 0 : String(fallback)));
  const point = (code = 10) => {
    if (n(code + 20, 0) !== 0) invalid('Nonplanar delivery geometry.');
    return { x: n(code), y: n(code + 10) };
  };
  const normal = n(230, 1);
  if (n(210, 0) !== 0 || n(220, 0) !== 0 || ![1, -1].includes(normal)) invalid('Unsupported extrusion normal.');
  const ocs = p => (normal === -1 ? { x: -p.x, y: p.y } : p);
  const repeatedPoints = code => {
    const xs = values(code), ys = values(code + 10), zs = values(code + 20);
    if (xs.length !== ys.length || zs.length !== xs.length || zs.some(z => numeric(z) !== 0)) invalid('Malformed planar point array.');
    return xs.map((x, i) => ({ x: numeric(x), y: numeric(ys[i]) }));
  };
  let c;
  let allowed;
  const common = [0, 5, 330, 100, 8, 210, 220, 230];
  switch (type) {
    case 'LINE':
      allowed = [10, 20, 30, 11, 21, 31];
      c = { kind: 'line', a: point(), b: point(11) };
      break;
    case 'CIRCLE':
      allowed = [10, 20, 30, 40];
      c = { kind: 'circle', center: ocs(point()), radius: n(40) };
      break;
    case 'ARC': {
      allowed = [10, 20, 30, 40, 50, 51];
      const start = n(50), end = n(51);
      if (start < 0 || start >= 360 || end < 0 || end >= 360 || start === end) invalid('Invalid finite ARC sweep.');
      const sweep = (((end - start + 360) % 360) * Math.PI) / 180;
      c = { kind: 'arc', center: ocs(point()), radius: n(40), start: normal === 1 ? (start * Math.PI) / 180 : Math.PI - (start * Math.PI) / 180, sweep: normal * sweep };
      break;
    }
    case 'ELLIPSE':
      allowed = [10, 20, 30, 11, 21, 31, 40, 41, 42];
      c = { kind: 'ellipse', center: point(), major: point(11), ratio: n(40), normal, domain: [n(41), n(42)] };
      break;
    case 'SPLINE': {
      allowed = [70, 71, 72, 73, 74, 42, 43, 44, 40, 41, 10, 20, 30, 11, 21, 31, 12, 22, 32, 13, 23, 33];
      if (normal !== 1) invalid('Noncanonical SPLINE extrusion.');
      const controls = repeatedPoints(10), knots = values(40).map(numeric), weights = values(41).map(numeric), fit = repeatedPoints(11), degree = n(71);
      if (controls.length !== n(73) || knots.length !== n(72) || fit.length !== n(74) || controls.length > 65536 || knots.length > 40200) invalid('SPLINE inventory/count mismatch.');
      c = {
        kind: 'spline',
        degree,
        controls,
        knots,
        weights: weights.length ? weights : null,
        domain: [knots[degree], knots[controls.length]],
        flags: n(70),
        fit,
        startTangent: values(12).length ? point(12) : null,
        endTangent: values(13).length ? point(13) : null,
        tolerances: [42, 43, 44].map(code => (values(code).length ? n(code) : null)),
      };
      break;
    }
    case 'LWPOLYLINE': {
      allowed = [90, 70, 10, 20, 42];
      const vertices = [];
      let consumedY = 0, consumedBulges = 0;
      for (let i = 0; i < groups.length; i++) {
        if (groups[i][0] !== 10) continue;
        if (groups[i + 1]?.[0] !== 20) invalid('Malformed ordered polyline vertex.');
        const point2 = ocs({ x: numeric(groups[i][1]), y: numeric(groups[++i][1]) });
        consumedY++;
        const hasBulge = groups[i + 1]?.[0] === 42;
        if (hasBulge) consumedBulges++;
        const bulge = hasBulge ? numeric(groups[++i][1]) * normal : 0;
        vertices.push({ point: point2, bulge });
      }
      if (values(20).length !== consumedY || values(42).length !== consumedBulges) invalid('Orphan polyline coordinate/bulge.');
      if (vertices.length !== n(90) || vertices.length > 65536 || ![0, 1].includes(n(70))) invalid('Polyline count/closed flag mismatch.');
      c = { kind: 'polyline', sourceType: 'LWPOLYLINE', closed: n(70) === 1, vertices };
      break;
    }
    case 'TEXT':
      allowed = [10, 20, 30, 40, 1, 7, 50];
      point();
      if (!(n(40) > 0)) invalid('Invalid annotation size.');
      one(1);
      one(7);
      n(50, 0);
      break;
    default:
      return invalid(`Unsupported cutting entity ${type}.`);
  }
  if (groups.some(([code]) => !common.includes(code) && !allowed.includes(code))) invalid('Unexpected entity field (hidden geometry or semantic override).');
  const subclasses = {
    LINE: ['AcDbEntity', 'AcDbLine'],
    CIRCLE: ['AcDbEntity', 'AcDbCircle'],
    ARC: ['AcDbEntity', 'AcDbCircle', 'AcDbArc'],
    ELLIPSE: ['AcDbEntity', 'AcDbEllipse'],
    SPLINE: ['AcDbEntity', 'AcDbSpline'],
    LWPOLYLINE: ['AcDbEntity', 'AcDbPolyline'],
    TEXT: ['AcDbEntity', 'AcDbText', 'AcDbText'],
  };
  const declared = values(100), expected = subclasses[type];
  if (declared.length !== expected.length || declared.some((value, i) => value !== expected[i])) invalid('DXF entity/subclass mismatch.');
  if (type === 'TEXT' && one(7) !== 'Standard') invalid('Unexpected annotation style.');
  one(5);
  one(330);
  one(8);
  if (c) validateCurve(c);
  return c;
}
function decodeDeliveryDXF(bytes, work) {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength > DELIVERY_BYTE_LIMIT) invalid('DXF exceeds 20 MiB before decoding.');
  work.spend(Math.ceil(bytes.byteLength / 1024));
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  if (text.includes('\0')) invalid('NUL in DXF.');
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  if (lines.at(-1) === '') lines.pop();
  if (lines.length % 2) invalid('Incomplete DXF group pair.');
  const pairs = [];
  for (let i = 0; i < lines.length; i += 2) {
    if (i % 64 === 0) work.spend();
    if (!/^\s*\d{1,4}\s*$/.test(lines[i])) invalid('Invalid DXF group code.');
    if (pairs.length >= 5e5) invalid('DXF decoded node capacity exceeded.');
    const code = Number(lines[i]), value = lines[i + 1];
    if ((code >= 10 && code <= 99) || (code >= 110 && code <= 179) || (code >= 210 && code <= 239) || (code >= 270 && code <= 299) || (code >= 370 && code <= 389) || (code >= 400 && code <= 409) || (code >= 420 && code <= 429) || (code >= 440 && code <= 469) || (code >= 1060 && code <= 1071))
      numeric(value);
    pairs.push([code, value]);
  }
  const sections = /* @__PURE__ */ new Map();
  let at = 0;
  while (at < pairs.length && !(pairs[at][0] === 0 && pairs[at][1] === 'EOF')) {
    if (pairs[at]?.[0] !== 0 || pairs[at++][1] !== 'SECTION' || pairs[at]?.[0] !== 2) invalid('Malformed DXF section.');
    const name = pairs[at++][1];
    if (sections.has(name) || !['HEADER', 'CLASSES', 'TABLES', 'BLOCKS', 'ENTITIES', 'OBJECTS'].includes(name)) invalid('Unexpected/duplicate DXF section.');
    const section = [];
    while (at < pairs.length && !(pairs[at][0] === 0 && pairs[at][1] === 'ENDSEC')) section.push(pairs[at++]);
    if (at++ >= pairs.length) invalid('Unterminated DXF section.');
    sections.set(name, section);
  }
  if (at !== pairs.length - 1 || pairs[at]?.[1] !== 'EOF' || sections.size !== 6) invalid('Missing/trailing DXF structure.');
  const header = sections.get('HEADER');
  for (const [key, code, value] of [
    ['$ACADVER', 1, 'AC1021'],
    ['$INSUNITS', 70, '4'],
  ]) {
    const rows = header.flatMap(([c, v], i) => (c === 9 && v === key ? [i] : []));
    if (rows.length !== 1 || header[rows[0] + 1]?.[0] !== code || header[rows[0] + 1]?.[1] !== value) invalid('Delivery requires R2007 millimetres.');
  }
  const headerFields = /* @__PURE__ */ new Map();
  let currentHeader;
  for (const pair of header) {
    if (pair[0] === 9) {
      if (headerFields.has(pair[1])) invalid('Duplicate DXF header variable.');
      currentHeader = [];
      headerFields.set(pair[1], currentHeader);
    } else {
      if (!currentHeader || pair[0] === 0) invalid('Malformed DXF header.');
      currentHeader.push(pair);
    }
  }
  const headerNumbers = (key, expected) => {
    const rows = headerFields.get(key);
    const codes = expected.length === 3 ? [10, 20, 30] : [key === '$ANGBASE' ? 50 : ['$LUNITS', '$AUNITS', '$ANGDIR', '$MEASUREMENT', '$UNITMODE'].includes(key) ? 70 : 40];
    if (!rows || rows.length !== expected.length || rows.some(([code, value], i) => code !== codes[i] || numeric(value) !== expected[i])) invalid('Altered coordinate-system or unit header.');
  };
  for (const key of ['$INSBASE', '$PINSBASE', '$UCSORG', '$PUCSORG']) headerNumbers(key, [0, 0, 0]);
  for (const key of ['$UCSXDIR', '$PUCSXDIR']) headerNumbers(key, [1, 0, 0]);
  for (const key of ['$UCSYDIR', '$PUCSYDIR']) headerNumbers(key, [0, 1, 0]);
  for (const [key, value] of [
    ['$LUNITS', 2],
    ['$AUNITS', 0],
    ['$ANGDIR', 0],
    ['$ANGBASE', 0],
    ['$MEASUREMENT', 1],
    ['$UNITMODE', 0],
    ['$ELEVATION', 0],
    ['$PELEVATION', 0],
    ['$THICKNESS', 0],
  ])
    headerNumbers(key, [value]);
  const records = groups => {
    const records2 = [];
    for (const pair of groups) {
      if (pair[0] === 0) {
        if (records2.length >= 65536) invalid('DXF record capacity exceeded.');
        records2.push([]);
      }
      if (!records2.length) invalid('Malformed DXF record.');
      records2.at(-1).push(pair);
    }
    return records2;
  };
  if (records(sections.get('CLASSES')).some(r => r[0][1] !== 'CLASS')) invalid('Hidden entity in class declarations.');
  const handles = /* @__PURE__ */ new Set();
  const layers = /* @__PURE__ */ new Set();
  let modelOwner = '';
  for (const [section, groups] of sections) {
    if (section === 'HEADER' || section === 'CLASSES') continue;
    for (const record of records(groups)) {
      work.spend();
      const type = record[0][1];
      for (const [code, value] of record)
        if (code === 5 || code === 105) {
          if (!/^[0-9A-F]+$/i.test(value) || handles.has(value.toUpperCase())) invalid('Duplicate/malformed DXF handle.');
          handles.add(value.toUpperCase());
        }
      if (section !== 'ENTITIES' && ['LINE', 'ARC', 'CIRCLE', 'ELLIPSE', 'SPLINE', 'LWPOLYLINE', 'POLYLINE', 'INSERT', 'TEXT', 'HATCH', '3DFACE', 'SOLID'].includes(type)) invalid('Hidden geometry outside model entities.');
      const allowedResources = { TABLES: ['TABLE', 'ENDTAB', 'VPORT', 'LTYPE', 'LAYER', 'STYLE', 'VIEW', 'UCS', 'APPID', 'DIMSTYLE', 'BLOCK_RECORD'], OBJECTS: ['DICTIONARY', 'ACDBDICTIONARYWDFLT', 'ACDBPLACEHOLDER', 'LAYOUT', 'MATERIAL', 'MLINESTYLE', 'MLEADERSTYLE', 'DICTIONARYVAR'] };
      if (allowedResources[section] && !allowedResources[section].includes(type)) invalid('Unexpected DXF resource record.');
      if (section === 'BLOCKS' && !['BLOCK', 'ENDBLK'].includes(type)) invalid('Unexpected block content.');
      if (section === 'TABLES' && type === 'LAYER') {
        const name = record.find(([c]) => c === 2)?.[1];
        if (!name || layers.has(name)) invalid('Duplicate layer definition.');
        if ([2, 70, 62, 6].some(code => record.filter(([c]) => c === code).length !== 1) || record.filter(([c]) => c === 70).length !== 1 || record.find(([c]) => c === 70)?.[1] !== '0' || record.find(([c]) => c === 62)?.[1] !== '7' || record.find(([c]) => c === 6)?.[1] !== 'Continuous')
          invalid('Altered layer visibility/style.');
        layers.add(name);
      }
      if (section === 'TABLES' && type === 'BLOCK_RECORD' && record.some(([c, v]) => c === 2 && v === '*Model_Space')) {
        if (modelOwner) invalid('Duplicate model space.');
        modelOwner = record.find(([c]) => c === 5)?.[1] ?? '';
      }
    }
  }
  if (!modelOwner) invalid('Missing model space owner.');
  const entities = records(sections.get('ENTITIES')).map(groups => {
    const type = groups[0][1], layer = groups.find(([c]) => c === 8)?.[1] ?? '', owner = groups.find(([c]) => c === 330)?.[1] ?? '', handle = groups.find(([c]) => c === 5)?.[1] ?? '';
    if (owner !== modelOwner || !layers.has(layer)) invalid('Entity owner/layer mismatch.');
    const curve = recordCurve(type, groups);
    return { type, layer, owner, handle, curve, text: type === 'TEXT' ? groups.find(([c]) => c === 1)[1] : void 0, groups };
  });
  if (entities.length > 65536) invalid('Entity inventory capacity exceeded.');
  const capacity = createSourceLedger();
  capacity.borders([
    {
      native: {
        kind: 'native-curves-v1',
        coordinates: 'editor-y-down-mm',
        closed: true,
        spans: entities.flatMap(e => (e.curve ? [{ id: e.handle, sourceHandle: e.handle, sourceType: e.type, sourceNormal: [0, 0, 1], curve: e.curve, interval: wholeDomain(e.curve), reversed: false, fidelity: 'exact-derived', operations: [] }] : [])),
      },
    },
  ]);
  return { entities, modelOwner };
}
function equal(a, b, work) {
  work.spend();
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') return false;
  const ak = Object.keys(a), bk = Object.keys(b);
  return ak.length === bk.length && ak.every(k => Object.hasOwn(b, k) && equal(a[k], b[k], work));
}
const pointMirror = (p, mirror) => ({ x: p.x, y: mirror ? -p.y : p.y });
function reflected(c, mirror) {
  const p = v => pointMirror(v, mirror);
  switch (c.kind) {
    case 'line':
      return { ...c, a: p(c.a), b: p(c.b) };
    case 'circle':
      return { ...c, center: p(c.center) };
    case 'arc':
      if (c.degreeChart) return withDegreeChart({ ...c, center: p(c.center) }, { ...c.degreeChart, ySign: c.degreeChart.ySign * (mirror ? -1 : 1) });
      return { ...c, center: p(c.center), start: mirror ? -c.start : c.start, sweep: mirror ? -c.sweep : c.sweep };
    case 'ellipse':
      return { ...c, center: p(c.center), major: p(c.major), normal: mirror ? (c.normal === 1 ? -1 : 1) : c.normal };
    case 'spline':
      return { ...c, controls: c.controls.map(p), fit: c.fit.map(p), startTangent: c.startTangent && p(c.startTangent), endTangent: c.endTangent && p(c.endTangent) };
    case 'polyline':
      return { ...c, sourceType: 'LWPOLYLINE', vertices: c.vertices.map(v => ({ point: p(v.point), bulge: mirror ? -v.bulge : v.bulge })) };
  }
}
function reverse(c, negateSplineParameter = false) {
  switch (c.kind) {
    case 'line':
      return { ...c, a: c.b, b: c.a };
    case 'circle':
      return c;
    case 'arc':
      return c.degreeChart ? withDegreeChart(c, { ...c.degreeChart, reversed: !c.degreeChart.reversed }) : { ...c, start: c.start + c.sweep, sweep: -c.sweep };
    case 'ellipse':
      return { ...c, normal: c.normal === 1 ? -1 : 1, domain: [-c.domain[1], -c.domain[0]] };
    case 'spline':
      return {
        ...c,
        controls: [...c.controls].reverse(),
        weights: c.weights && [...c.weights].reverse(),
        knots: [...c.knots].reverse().map(k => (negateSplineParameter ? (k === 0 ? 0 : -k) : c.domain[0] + c.domain[1] - k)),
        domain: negateSplineParameter ? [c.domain[1] === 0 ? 0 : -c.domain[1], c.domain[0] === 0 ? 0 : -c.domain[0]] : c.domain,
        fit: [...c.fit].reverse(),
        startTangent: c.endTangent && { x: -c.endTangent.x, y: -c.endTangent.y },
        endTangent: c.startTangent && { x: -c.startTangent.x, y: -c.startTangent.y },
      };
    case 'polyline':
      return { ...c, vertices: [...c.vertices].reverse().map((v, i) => ({ point: v.point, bulge: !c.closed && i === c.vertices.length - 1 ? 0 : -c.vertices[(c.vertices.length - 2 - i + c.vertices.length) % c.vertices.length].bulge })) };
  }
}
function wholeDomain(c) {
  if (c.kind === 'spline' || c.kind === 'ellipse') return c.domain;
  if (c.kind === 'circle') return [0, 2 * Math.PI];
  return [0, 1];
}
function sameLocus(entity, span, mirror, work) {
  const decoded = entity.curve, c = reflected(span.curve, mirror), d = wholeDomain(c);
  const actual = curve => ({ ...span, id: entity.handle, sourceHandle: entity.handle, sourceType: entity.type, sourceNormal: [0, 0, 1], curve, interval: wholeDomain(curve), reversed: false, fidelity: 'exact-derived', operations: ['decoded-current-bytes'] });
  if (decoded.kind === 'arc') {
    const bound = arcCorrespondence(entity, c, span.interval, span.reversed, work, mirror && c.kind === 'circle');
    return { exact: false, error: bound.error, spans: decodedArcSpans(entity, bound.reverse, work) };
  }
  const whole = d[0] === span.interval[0] && d[1] === span.interval[1];
  const restricted = c.kind === 'ellipse' ? { ...c, domain: span.interval } : c;
  const knotNegation = whole && span.reversed && c.kind === 'spline';
  const expected = span.reversed ? reverse(restricted, knotNegation) : restricted;
  const exactSum = (x, y) => {
    const sum = x + y, b = sum - x;
    return x - (sum - b) + (y - b) === 0;
  };
  if (knotNegation && c.kind === 'spline') {
    work.spend(c.knots.length);
    for (let first = 0; first < c.knots.length;) {
      let last = first + 1;
      while (last < c.knots.length && c.knots[last] === c.knots[first]) last++;
      const t = c.knots[first], count = last - first;
      if (t > c.domain[0] && t < c.domain[1] && count > c.degree && (count !== c.degree + 1 || !equal(c.controls[first - 1], c.controls[last - 1 - c.degree], work))) throw new DeliveryFailure('inconclusive', 'Full SPLINE reversal has unresolved one-sided knot incidence.');
      first = last;
    }
  }
  if ((whole || c.kind === 'ellipse') && equal(decoded, expected, work)) return { exact: true, error: 0, spans: [actual(decoded)], ...(knotNegation ? { knotNegation: true } : {}) };
  if (c.kind === 'spline' && decoded.kind === 'spline') {
    if (decoded.degree !== c.degree || decoded.flags !== (whole ? c.flags : c.flags & ~3)) invalid('SPLINE degree/flags changed.');
    if (whole) {
      invalid('Full SPLINE definition differs from exact current support.');
    } else if (decoded.domain[0] !== span.interval[0] || decoded.domain[1] !== span.interval[1] || decoded.fit.length || decoded.startTangent || decoded.endTangent) invalid('Finite SPLINE domain/fit inventory changed.');
    if (!equal(decoded.tolerances, c.tolerances, work)) invalid('SPLINE tolerances changed.');
  } else if (!(c.kind === 'line' && decoded.kind === 'line')) throw new DeliveryFailure('inconclusive', 'Unsupported nonidentical final-byte curve correspondence.');
  if (c.kind === 'spline' && decoded.kind === 'spline' && !whole) {
    work.spend(c.knots.length + c.controls.length);
    const [lo, hi] = span.interval, p = c.degree;
    const continuous = (t, start) => {
      const count = c.knots.filter(k => k === t).length;
      return count === p || (count === p + 1 && t === c.domain[start ? 0 : 1] && (start ? c.knots.slice(0, p + 1) : c.knots.slice(-p - 1)).every(k => k === t));
    };
    if (continuous(lo, true) && continuous(hi, false)) {
      const begin = c.knots.lastIndexOf(lo) - p, end = c.knots.findIndex(k => k >= hi) - 1;
      if (begin >= 0 && end < c.controls.length && end - begin + 1 > p) {
        const knots = [...Array(p + 1).fill(lo), ...c.knots.filter(k => k > lo && k < hi), ...Array(p + 1).fill(hi)];
        let restricted2 = { ...c, controls: c.controls.slice(begin, end + 1), weights: c.weights?.slice(begin, end + 1) ?? null, knots, domain: [lo, hi], flags: c.flags & ~3, fit: [], startTangent: null, endTangent: null };
        const exactMap = !span.reversed || (exactSum(lo, hi) && knots.every(k => exactSum(lo + hi, -k)));
        if (span.reversed) restricted2 = reverse(restricted2);
        if (exactMap && equal(decoded, restricted2, work)) return { exact: false, error: 0, spans: [actual(decoded)] };
      }
    }
  }
  const error = encloseParametricDifference(c, span.interval, span.reversed, decoded, work);
  return { exact: false, error, spans: [actual(decoded)] };
}
function decodedPolygonArea(contour, work) {
  work.spend();
  if (contour.spans.length !== 1) return null;
  const span = contour.spans[0], curve = span.curve;
  if (curve.kind !== 'polyline' || !curve.closed || span.interval[0] !== 0 || span.interval[1] !== 1) return null;
  const origin = curve.vertices[0].point;
  let area = [0, 0];
  for (let i = 0; i < curve.vertices.length; i++) {
    work.spend();
    const from = curve.vertices[i], to = curve.vertices[(i + 1) % curve.vertices.length];
    if (from.bulge !== 0) return null;
    const x = arithmetic.sub(arithmetic.exact(from.point.x), arithmetic.exact(origin.x)),
      y = arithmetic.sub(arithmetic.exact(from.point.y), arithmetic.exact(origin.y)),
      nextX = arithmetic.sub(arithmetic.exact(to.point.x), arithmetic.exact(origin.x)),
      nextY = arithmetic.sub(arithmetic.exact(to.point.y), arithmetic.exact(origin.y));
    area = arithmetic.add(area, arithmetic.sub(arithmetic.mul(x, nextY), arithmetic.mul(y, nextX)));
  }
  return arithmetic.mul(area, arithmetic.exact(span.reversed ? -0.5 : 0.5));
}
function certifyDecodedArrangement(intent, contours, work) {
  work.spend();
  const key = b => b.operationId + ':' + b.borderId;
  const source = intent.boundaries.map((b, i) => ({ id: key(b), contour: contours[i] }));
  const report = certifyNativeSource(source, work.localQueryAllowance());
  work.spend(report.work);
  if (report.status !== 'verified') throw new DeliveryFailure(report.code, report.message);
  const needsRebate = intent.family === 'glass' && intent.boundaries.some(b => b.operationKind === 'offset');
  const byId = new Map(
    report.contours.map((c, i) => {
      const precise = needsRebate ? decodedPolygonArea(contours[i], work) : null;
      if (!precise) return [c.id, c];
      const area = [Math.max(c.area[0], precise[0]), Math.min(c.area[1], precise[1])];
      if (area.some(v => !Number.isFinite(v)) || area[0] > area[1]) throw new DeliveryFailure('inconclusive', 'Inconsistent decoded polygon area enclosure.');
      return [c.id, { ...c, area }];
    }),
  );
  const ancestors = id => {
    const result = [];
    let next = byId.get(id)?.parentId;
    while (next) {
      work.spend();
      if (result.includes(next)) invalid('Cyclic decoded parent inventory.');
      result.push(next);
      next = byId.get(next)?.parentId;
    }
    return result;
  };
  for (const b of intent.boundaries) {
    work.spend();
    const fact = byId.get(key(b));
    if (b.parent !== void 0 && fact.parentId !== b.parent) invalid('Decoded immediate machining parent changed.');
    const same = ancestors(key(b)).filter(id => intent.boundaries.some(other => key(other) === id && other.operationId === b.operationId));
    if (b.hole ? same.length !== 1 : same.length !== 0) invalid('Decoded counter ownership/nesting changed.');
  }
  const ops = [...new Set(intent.boundaries.map(b => b.operationId))].map(id => {
    const outer = intent.boundaries.find(b => b.operationId === id && !b.hole);
    return { id, outer, holes: intent.boundaries.filter(b => b.operationId === id && b.hole) };
  });
  let rebate = [0, 0];
  const abs = v => (v[0] > 0 ? v : [-v[1], -v[0]]);
  for (const b of intent.boundaries) {
    work.spend();
    const inside = [key(b), ...ancestors(key(b))];
    const material = ops.filter(o => inside.includes(key(o.outer)) && !o.holes.some(h => inside.includes(key(h))));
    const through = material.filter(o => o.outer.operationKind !== 'offset'), shoulder = material.filter(o => o.outer.operationKind === 'offset');
    if (through.length > 1 || shoulder.length > 1 || (shoulder.length && (through.length !== 1 || shoulder[0].outer.ownerId !== through[0].outer.ownerId))) invalid('Decoded stock/through/shoulder ownership changed.');
    if (intent.family === 'glass' && through.length === 1 && !shoulder.length && ops.some(o => o.outer.operationKind === 'offset')) {
      let area = abs(byId.get(key(b)).area);
      for (const child of report.contours.filter(c => c.parentId === key(b))) {
        work.spend();
        area = arithmetic.sub(area, abs(byId.get(child.id).area));
      }
      if (area[0] <= 0) {
        const cells = [byId.get(key(b)), ...report.contours.filter(c => c.parentId === key(b))];
        for (const cell of cells) {
          const index = source.findIndex(s => s.id === cell.id);
          const width = Math.max(Math.abs(cell.area[0]), Math.abs(cell.area[1])) * 0.02;
          const refined = queryNativeContour(contours[index], work.localQueryAllowance(), width);
          work.spend(refined.work);
          if (refined.status !== 'verified') throw new DeliveryFailure(refined.code, refined.message);
          byId.get(cell.id).area = refined.area;
        }
        area = abs(byId.get(key(b)).area);
        for (const child of cells.slice(1)) area = arithmetic.sub(area, abs(byId.get(child.id).area));
      }
      if (area[0] <= 0) throw new DeliveryFailure('inconclusive', 'Decoded material cell area unresolved.');
      rebate = arithmetic.add(rebate, area);
    }
  }
  if (intent.family === 'glass' && ops.some(o => o.outer.operationKind === 'offset') && rebate[0] <= 1e-5) throw new DeliveryFailure('inconclusive', 'Decoded rebate area threshold unresolved.');
  return report.pairs;
}
function verifyDeliveryFile(bytes, intent, work) {
  const decoded = decodeDeliveryDXF(bytes, work);
  const labels = decoded.entities.filter(e => e.layer === 'Manufacturing_Info');
  if (labels.some(e => e.type !== 'TEXT') || !equal(labels.map(e => e.text).sort(), [...intent.labels].sort(), work)) invalid('Manufacturing stock/depth/tool/face labels differ from current intent.');
  const area = decoded.entities.filter(e => e.layer === 'WorkArea');
  if (area.length !== (intent.workArea ? 1 : 0)) invalid('Work-area reference inventory mismatch.');
  if (intent.workArea) {
    const c = area[0].curve;
    if (c?.kind !== 'polyline' || !c.closed || c.vertices.length !== 4 || c.vertices.some(v => v.bulge !== 0)) invalid('Invalid work-area reference.');
    if (c?.kind !== 'polyline') return invalid('Missing work-area polyline.');
    const p = c.vertices.map(v => v.point);
    if (p[0].y !== p[1].y || p[1].x !== p[2].x || p[2].y !== p[3].y || p[3].x !== p[0].x || Math.abs(p[1].x - p[0].x - intent.workArea.width) > 1e-4 || Math.abs(p[2].y - p[1].y - intent.workArea.height) > 1e-4) invalid('Work-area reference dimensions changed.');
  }
  const centres = intent.centreReferences ?? [], refs = decoded.entities.filter(e => e.layer === CENTRE_LAYER);
  if ((centres.length && intent.family !== 'backing') || centres.length > 2e3 || refs.length !== centres.length * 2) invalid('Backing centre reference inventory mismatch.');
  const size = intent.centreMarkSizeMm;
  const axes = [];
  centres.forEach(({ id, partId, x, y }, i) => {
    if (typeof size !== 'number' || !Number.isFinite(size) || size <= 0) throw Error('Invalid backing centre mark size.');
    for (const [j, dx, dy] of [
      [0, size / 2, 0],
      [1, 0, size / 2],
    ]) {
      const mark = refs[2 * i + j];
      if (mark.type !== 'LINE' || mark.curve?.kind !== 'line' || !equal(mark.curve, { kind: 'line', a: { x: x - dx, y: -(y - dy) }, b: { x: x + dx, y: -(y + dy) } }, work)) return invalid(`Backing LED centre ${id} on part ${partId}: reference position or size changed.`);
      axes.push(mark.curve);
    }
  });
  const allCuts = decoded.entities.filter(e => e.layer !== 'Manufacturing_Info' && e.layer !== 'WorkArea' && e.layer !== CENTRE_LAYER);
  const auxiliary = intent.auxiliary ?? [];
  const inventory = intent.auxiliaryInventory;
  if ((auxiliary.length && !inventory) || (inventory && (!Number.isSafeInteger(inventory.manualCableCount) || inventory.manualCableCount < 0 || inventory.manualCableCount > 32 || !Array.isArray(inventory.features) || inventory.manualCableCount + inventory.features.length !== auxiliary.length)))
    invalid('Missing or changed auxiliary source inventory.');
  const core = allCuts.slice(0, allCuts.length - auxiliary.length);
  const actualAux = allCuts.slice(core.length);
  if (actualAux.length !== auxiliary.length) invalid('Missing auxiliary physical inventory.');
  const featureIds = /* @__PURE__ */ new Set();
  for (let i = 0; i < auxiliary.length; i++) {
    const expectedAux = auxiliary[i], actual = actualAux[i];
    work.spend();
    const feature = expectedAux.feature;
    const manual = i < inventory.manualCableCount;
    if (!equal(feature, manual ? void 0 : inventory.features[i - inventory.manualCableCount], work) || (manual && (expectedAux.layer !== 'Cable_Entry_Holes' || expectedAux.curve?.kind !== 'circle')) || (!manual && !feature))
      invalid('Auxiliary feature metadata differs from its owned source inventory.');
    if (feature) {
      if (!feature.id || !feature.sourceId || !feature.componentId || feature.face !== 'inner-mounting' || featureIds.has(feature.id)) invalid('Invalid auxiliary feature ownership.');
      featureIds.add(feature.id);
      if (feature.operation !== 'engrave') {
        const family = feature.family;
        const layer = family === 'cable' ? 'Cable_Entry_Holes' : feature.operation === 'drill-through' ? 'LED_MOUNT_DRILL' : 'LED_MOUNT_CUT';
        const key = ['led-apertures-v1', family, feature.sourceId, feature.componentId, feature.face, feature.operation, family === 'cable' ? 'entry' : feature.pointKey].map(value => encodeURIComponent(String(value))).join('/');
        if (
          intent.family !== 'backing' ||
          !['cable', 'mounting'].includes(family ?? '') ||
          !['drill-through', 'cut-through'].includes(feature.operation) ||
          (family === 'cable' && feature.operation !== 'cut-through') ||
          (family === 'mounting' && (!feature.recipeId || !feature.pointKey)) ||
          !feature.requestDigest ||
          feature.id !== key ||
          expectedAux.layer !== layer ||
          expectedAux.curve?.kind !== 'circle'
        )
          invalid('Auxiliary aperture source, target or operation changed.');
      } else if (expectedAux.layer !== 'LED_ENGRAVE') invalid('Engraving feature operation layer changed.');
    }
    if (actual.layer !== expectedAux.layer) invalid('Auxiliary layer/owner order changed.');
    if (expectedAux.curve) {
      if (!actual.curve || !equal(actual.curve, reflected(expectedAux.curve, intent.mirrorY), work)) invalid('Auxiliary cutting/engraving geometry changed.');
    } else {
      const n = (code, fallback = 0) => Number(actual.groups.find(([c]) => c === code)?.[1] ?? fallback);
      const p = pointMirror(expectedAux.anchor, intent.mirrorY);
      if (actual.type !== 'TEXT' || actual.text !== expectedAux.text || n(10) !== p.x || n(20) !== p.y || n(40) !== expectedAux.height || n(50) !== (intent.mirrorY ? -expectedAux.angle : expectedAux.angle)) invalid('Engraving label position/height/orientation changed.');
    }
  }
  let supportProof;
  try {
    supportProof = verifyRearSupportEntities(
      core,
      intent,
      work,
      actualAux.flatMap((e, i) => (e.curve?.kind === 'circle' && auxiliary[i].feature?.operation !== 'engrave' ? [e.curve] : [])),
    );
  } catch (error) {
    if (error instanceof RearSupportVerificationFailure || error instanceof DeliveryFailure) throw new DeliveryFailure(error.code, error.message, { kind: 'rear-supports' });
    throw error;
  }
  const cuts = supportProof.cuts;
  const expected = intent.boundaries.flatMap(b => b.contour.spans.map(span => ({ b, span })));
  if (cuts.length !== expected.length) invalid('Missing/extra cutting entity or counter/shoulder.');
  const reconstructed = intent.boundaries.map(b => ({ ...b.contour, spans: [] }));
  let identical = true, positionBoundMm = 0, exactKnotNegations = 0;
  for (let i = 0; i < cuts.length; i++) {
    work.spend();
    const e = cuts[i], { b, span } = expected[i];
    if (!e.curve || e.layer !== b.layer) invalid('Cutting layer/order/inventory mismatch.');
    let correspondence;
    try {
      correspondence = sameLocus(e, span, intent.mirrorY, work);
    } catch (error) {
      if (error instanceof DeliveryFailure) throw new DeliveryFailure(error.code, `${intent.id} ${e.type} correspondence: ${error.message}`, intent.family === 'rear-frame' && intent.supports ? { kind: 'rear-supports' } : error.target);
      throw error;
    }
    identical &&= correspondence.exact;
    if (correspondence.knotNegation) exactKnotNegations++;
    positionBoundMm = Math.max(positionBoundMm, correspondence.error);
    reconstructed[intent.boundaries.indexOf(b)].spans.push(...correspondence.spans);
  }
  const reprovedPairVisits = intent.family !== 'rear-frame' && (!identical || intent.legacy || intent.selection) ? certifyDecodedArrangement(intent, reconstructed, work) : 0;
  if (intent.family === 'backing' && intent.supports) {
    try {
      verifyDecodedSupportBackingFit(intent.boundaries, reconstructed, supportProof.boreFits, work);
    } catch (error) {
      if (error instanceof RearSupportVerificationFailure || error instanceof DeliveryFailure) throw new DeliveryFailure(error.code, error.message, { kind: 'rear-supports' });
      throw error;
    }
  }
  if (centres.length) {
    const failure = backingCentreFitFailure(centres, axes, intent.boundaries, reconstructed, [...actualAux.flatMap(e => (e.curve?.kind === 'circle' ? [e.curve] : [])), ...supportProof.mountingCircles], work);
    if (failure) throw new DeliveryFailure(failure.code, failure.message, failure.target);
  }
  work.spend(Math.ceil(bytes.length / 1024));
  return {
    id: intent.id,
    sha256: hashBytes(bytes),
    bytes: bytes.length,
    entities: cuts.length,
    auxiliaryEntities: auxiliary.length,
    ...(intent.supports ? { supportBores: supportProof.mountingCircles.length, supportReferences: supportProof.references } : {}),
    auxiliaryInventory: auxiliary.map((a, i) => ({ index: i, layer: a.layer, kind: a.curve?.kind ?? 'text', ...(a.feature ? { feature: a.feature } : {}) })),
    boundaries: intent.boundaries.map(({ operationId, borderId, layer }) => ({ operationId, borderId, layer })),
    equivalence: identical ? (exactKnotNegations ? 'exact-isometry-and-knot-negation' : 'exact-structural-isometry') : 'enclosed-correspondence-and-decoded-arrangement',
    ...(exactKnotNegations ? { exactKnotNegations } : {}),
    positionBoundMm,
    reprovedPairVisits,
  };
}
export { DeliveryFailure, DeliveryLedger, decodeDeliveryDXF, verifyDeliveryFile };

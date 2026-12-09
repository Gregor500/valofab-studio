// Runtime mathematics and guards retained from Valofab 9e3c7408; type-only declarations removed.
import { radianArc } from './arcAngles.js';
import { evaluate } from './model.js';
import { materializeCurve } from './materialize.js';
import { certifyOffset, nativeQueryArithmetic as arithmetic } from './verification.js';
const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
function verifyFiniteAnalyticOffset(source, result, distance, extension) {
  let retained;
  if (source.kind === 'line' && result.kind === 'line') {
    const dx = source.b.x - source.a.x, dy = source.b.y - source.a.y, l2 = dx * dx + dy * dy, t = p => ((p.x - source.a.x) * dx + (p.y - source.a.y) * dy) / l2, rawLo = t(result.a), rawHi = t(result.b);
    let lo = rawLo, hi = rawHi;
    const endpointEncloses = (s, p) => {
      const v = [arithmetic.sub(arithmetic.exact(source.b.x), arithmetic.exact(source.a.x)), arithmetic.sub(arithmetic.exact(source.b.y), arithmetic.exact(source.a.y))];
      const delta = arithmetic.scale([arithmetic.neg(v[1]), v[0]], arithmetic.div(arithmetic.exact(distance), arithmetic.norm(v)));
      const bound = arithmetic.plus([arithmetic.exact(s.x), arithmetic.exact(s.y)], delta);
      return p.x >= bound[0][0] && p.x <= bound[0][1] && p.y >= bound[1][0] && p.y <= bound[1][1];
    };
    if (lo < 0 && endpointEncloses(source.a, result.a)) lo = 0;
    if (hi > 1 && endpointEncloses(source.b, result.b)) hi = 1;
    if (!(Number.isFinite(lo) && Number.isFinite(hi) && hi > lo && l2 > 0)) throw new Error('Native analytic line domain is nonfinite, consumed or reversed.');
    if (lo < 0 || hi > 1) {
      if (!extension) throw new Error('Native analytic trim extends its finite line support without miter proof.');
      verifyLineMiterDomain(source, result, distance, lo, hi, extension);
    } else if (extension) throw new Error('Miter lineage supplied for a finite trim.');
    retained = { kind: 'line', a: evaluate(source, lo), b: evaluate(source, hi) };
  } else if (source.kind === 'arc' && result.kind === 'arc') {
    if (source.center.x !== result.center.x || source.center.y !== result.center.y || Math.sign(source.sweep) !== Math.sign(result.sweep)) throw new Error('Native analytic trim changed its circular support/direction.');
    let delta = result.start - source.start;
    delta -= 2 * Math.PI * Math.round((delta - source.sweep / 2) / (2 * Math.PI));
    const lo = delta / source.sweep, hi = lo + result.sweep / source.sweep;
    if (lo < -1e-14 || hi > 1 + 1e-14 || hi <= lo) throw new Error('Native analytic trim extends or reverses its finite arc support.');
    retained = { ...radianArc(source), start: result.start, sweep: result.sweep };
  } else throw new Error('Native analytic trim changed its support type.');
  const proof = certifyOffset(retained, result, distance, { positionMm: 1e-8, tangentRad: 1e-8, maxIntervals: 262144 });
  if (proof.status !== 'verified') throw new Error('Independent analytic trim support verification blocked: ' + proof.reason);
}
function verifyAnalyticJoinBranches(source, output) {
  if (!source.spans.every(s => s.curve.kind === 'line' || s.curve.kind === 'arc')) return;
  const curves = output.spans.map(s => materializeCurve(s.curve, s.interval));
  for (let i = 0; i < curves.length; i++) {
    const j = (i + 1) % curves.length,
      a = curves[i],
      b = curves[j],
      s = source.spans[i],
      next = source.spans[j],
      original = evaluate(s.curve, s.interval[s.reversed ? 0 : 1]),
      originalNext = evaluate(next.curve, next.interval[next.reversed ? 1 : 0]),
      p = evaluate(a, output.spans[i].reversed ? 0 : 1);
    if (a.kind === 'line' && b.kind === 'line') continue;
    let other;
    if (a.kind === 'arc' && b.kind === 'arc') {
      const dx = b.center.x - a.center.x, dy = b.center.y - a.center.y, l2 = dx * dx + dy * dy;
      if (l2 === 0) continue;
      const t = ((p.x - a.center.x) * dx + (p.y - a.center.y) * dy) / l2;
      other = { x: 2 * (a.center.x + t * dx) - p.x, y: 2 * (a.center.y + t * dy) - p.y };
    } else {
      const line = a.kind === 'line' ? a : b, arc = a.kind === 'arc' ? a : b, dx = line.b.x - line.a.x, dy = line.b.y - line.a.y, t = ((arc.center.x - line.a.x) * dx + (arc.center.y - line.a.y) * dy) / (dx * dx + dy * dy);
      other = { x: 2 * (line.a.x + t * dx) - p.x, y: 2 * (line.a.y + t * dy) - p.y };
    }
    if (gap(other, p) <= 1e-4) continue;
    if (gap(other, original) + gap(other, originalNext) <= gap(p, original) + gap(p, originalNext) + 1e-4) throw new Error('Native analytic join selected an ambiguous or distant intersection branch.');
  }
}
function verifyLineMiterDomain(source, result, distance, lo, hi, context) {
  const { index: i, source: input, output } = context, n = input.spans.length;
  const previous = input.spans[(i + n - 1) % n], next = input.spans[(i + 1) % n], span = input.spans[i];
  const length = Math.hypot(source.b.x - source.a.x, source.b.y - source.a.y);
  let certificate;
  try {
    certificate = JSON.parse(context.lineage.slice('analytic-line-miter-v1:'.length));
  } catch {
    throw new Error('Invalid miter certificate.');
  }
  if (
    !certificate ||
    Object.keys(certificate).sort().join(',') !== 'hi,lo,next,previous' ||
    certificate.previous !== previous.id ||
    certificate.next !== next.id ||
    !Number.isFinite(certificate.lo) ||
    !Number.isFinite(certificate.hi) ||
    Math.abs(certificate.lo - lo) * length > 1e-8 ||
    Math.abs(certificate.hi - hi) * length > 1e-8
  )
    throw new Error('Miter endpoint stations/adjacency certificate mismatch.');
  const direction = span.reversed ? -1 : 1, d = distance * direction;
  for (const endpoint of [0, 1]) {
    const station = endpoint === 0 ? lo : hi;
    if (station >= 0 && station <= 1) continue;
    const isEnd = endpoint === (span.reversed ? 0 : 1);
    const k = isEnd ? (i + 1) % n : (i + n - 1) % n, neighbor = input.spans[k];
    const c = materializeCurve(neighbor.curve, neighbor.interval);
    if (c.kind !== 'line') throw new Error('Curved support extension remains unsupported.');
    const nl = Math.hypot(c.b.x - c.a.x, c.b.y - c.a.y), sign = neighbor.reversed ? -1 : 1;
    if (!(nl > 0) || context.distances[k] * sign !== d) throw new Error('Miter signed support ownership mismatch.');
    const u = { x: ((source.b.x - source.a.x) / length) * direction, y: ((source.b.y - source.a.y) / length) * direction };
    const v = { x: ((c.b.x - c.a.x) / nl) * sign, y: ((c.b.y - c.a.y) / nl) * sign };
    const turn = isEnd ? u.x * v.y - u.y * v.x : v.x * u.y - v.y * u.x;
    const denominator = 1 + u.x * v.x + u.y * v.y;
    if (Math.abs(turn) <= 1e-12 || denominator <= 1e-12) throw new Error('Uncertain parallel/reversing miter supports.');
    const authored = evaluate(source, endpoint), other = evaluate(c, isEnd ? (neighbor.reversed ? 1 : 0) : neighbor.reversed ? 0 : 1);
    if (gap(authored, other) > 1e-8) throw new Error('Miter source adjacency is not connected.');
    const shift = (station - endpoint) * length * direction;
    const predicted = ((isEnd ? -1 : 1) * d * turn) / denominator;
    const p = endpoint === 0 ? result.a : result.b;
    const outNeighbor = output.spans[k];
    const neighborJoin = evaluate(outNeighbor.curve, outNeighbor.interval[isEnd ? (outNeighbor.reversed ? 1 : 0) : outNeighbor.reversed ? 0 : 1]);
    if (!Number.isFinite(predicted) || Math.abs(shift - predicted) > 1e-8 || gap(p, neighborJoin) > 1e-8 || Math.abs(p.x) > 1e5 || Math.abs(p.y) > 1e5) throw new Error('Independent miter directed station/join/range proof failed.');
  }
}
export { verifyAnalyticJoinBranches, verifyFiniteAnalyticOffset };

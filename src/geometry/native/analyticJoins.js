// Runtime mathematics and guards retained from Valofab 9e3c7408; type-only declarations removed.
import { radianArc } from './arcAngles.js';
import { domain, evaluate } from './model.js';
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
const dot = (a, b) => a.x * b.x + a.y * b.y;
const cross = (a, b) => a.x * b.y - a.y * b.x;
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const at = (c, t) => evaluate(c, t);
function parameter(c, p) {
  if (c.kind === 'line') {
    const v = sub(c.b, c.a);
    return dot(sub(p, c.a), v) / dot(v, v);
  }
  let angle = Math.atan2(p.y - c.center.y, p.x - c.center.x) - c.start;
  angle -= 2 * Math.PI * Math.round((angle - c.sweep / 2) / (2 * Math.PI));
  return angle / c.sweep;
}
function intersections(a, b) {
  if (a.kind === 'line' && b.kind === 'line') {
    const u = sub(a.b, a.a), v = sub(b.b, b.a), det = cross(u, v);
    if (Math.abs(det) < 1e-12 * Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y)) return [];
    const t = cross(sub(b.a, a.a), v) / det;
    return [{ x: a.a.x + t * u.x, y: a.a.y + t * u.y }];
  }
  if (a.kind === 'arc' && b.kind === 'line') return intersections(b, a);
  if (a.kind === 'line' && b.kind === 'arc') {
    const v = sub(a.b, a.a), length = Math.hypot(v.x, v.y), u = { x: v.x / length, y: v.y / length }, projection = dot(sub(b.center, a.a), u), foot = { x: a.a.x + projection * u.x, y: a.a.y + projection * u.y }, h2 = b.radius ** 2 - distance(foot, b.center) ** 2;
    if (h2 <= 1e-12) return [];
    const h = Math.sqrt(h2);
    return [-h, h].map(t => ({ x: foot.x + t * u.x, y: foot.y + t * u.y }));
  }
  if (a.kind === 'arc' && b.kind === 'arc') {
    const v = sub(b.center, a.center), length = Math.hypot(v.x, v.y);
    if (!length) return [];
    const x = (a.radius ** 2 - b.radius ** 2 + length ** 2) / (2 * length), h2 = a.radius ** 2 - x ** 2;
    if (h2 <= 1e-12) return [];
    const h = Math.sqrt(h2), u = { x: v.x / length, y: v.y / length };
    return [-h, h].map(t => ({ x: a.center.x + x * u.x - t * u.y, y: a.center.y + x * u.y + t * u.x }));
  }
  return [];
}
function trimAnalyticOffsetJoins(contour, context) {
  if (contour.spans.length < 2 || !contour.spans.every(s => s.curve.kind === 'line' || s.curve.kind === 'arc')) return;
  const curves = contour.spans.map(s => s.curve), trims = curves.map(() => [0, 1]);
  for (let i = 0; i < curves.length; i++) {
    const j = (i + 1) % curves.length, a = curves[i], b = curves[j], ai = contour.spans[i].reversed ? 0 : 1, bj = contour.spans[j].reversed ? 1 : 0, end = at(a, ai), start = at(b, bj);
    if (distance(end, start) <= 1e-8) continue;
    const candidates = intersections(a, b).map(p => ({ p, ta: parameter(a, p), tb: parameter(b, p), score: distance(p, end) + distance(p, start) }));
    const hits = candidates
      .filter(h => {
        if (h.ta >= 0 && h.ta <= 1 && h.tb >= 0 && h.tb <= 1) return true;
        if (!context || a.kind !== 'line' || b.kind !== 'line') return false;
        const sa = context.source.spans[i], sb = context.source.spans[j];
        if (!sa || !sb || sa.id !== contour.spans[i].id || sb.id !== contour.spans[j].id || sa.curve.kind !== 'line' || sb.curve.kind !== 'line') return false;
        const ca = sa.curve, cb = sb.curve;
        const u0 = sub(ca.b, ca.a), v0 = sub(cb.b, cb.a);
        const la = Math.hypot(u0.x, u0.y), lb = Math.hypot(v0.x, v0.y);
        const u = { x: (u0.x / la) * (sa.reversed ? -1 : 1), y: (u0.y / la) * (sa.reversed ? -1 : 1) };
        const v = { x: (v0.x / lb) * (sb.reversed ? -1 : 1), y: (v0.y / lb) * (sb.reversed ? -1 : 1) };
        const d = context.distances[i] * (sa.reversed ? -1 : 1);
        const nextD = context.distances[j] * (sb.reversed ? -1 : 1);
        const turn = cross(u, v), denominator = 1 + dot(u, v);
        if (!(la > 0 && lb > 0) || Math.abs(turn) <= 1e-12 || denominator <= 1e-12 || d !== nextD || !Number.isFinite(d) || distance(at(ca, ai), at(cb, bj)) > 1e-8) return false;
        const endShift = (h.ta - ai) * la * (sa.reversed ? -1 : 1);
        const startShift = (h.tb - bj) * lb * (sb.reversed ? -1 : 1);
        const miter = (d * turn) / denominator;
        return Number.isFinite(h.ta) && Number.isFinite(h.tb) && Math.abs(h.p.x) <= 1e5 && Math.abs(h.p.y) <= 1e5 && Math.abs(endShift + miter) <= 1e-8 && Math.abs(startShift - miter) <= 1e-8;
      })
      .sort((x, y) => x.score - y.score);
    const pair = (context?.owner ?? '') + ' spans ' + contour.spans[i].id + ' -> ' + contour.spans[j].id;
    if (!hits.length) {
      const reason = candidates.length
        ? a.kind === 'line' && b.kind === 'line'
          ? 'LINE miter signed-direction/range certificate failed'
          : 'unsupported curved finite-support extension'
        : a.kind === 'line' && b.kind === 'line'
          ? 'parallel or numerically uncertain adjacent LINE supports'
          : 'no certified transversal intersection (tangent, separated or uncertain supports)';
      throw new Error('Native sharp join ' + pair + ': ' + reason + '.');
    }
    if (hits.length > 1 && hits[1].score - hits[0].score <= 1e-4) throw new Error('Native sharp join ' + pair + ': ambiguous finite intersection branches.');
    trims[i][ai] = hits[0].ta;
    trims[j][bj] = hits[0].tb;
  }
  if (trims.some(([lo, hi]) => !Number.isFinite(lo) || !Number.isFinite(hi) || !(hi > lo))) throw new Error('Native sharp offset consumes or reverses a finite support.');
  curves.forEach((c, i) => {
    const [lo, hi] = trims[i];
    if (!(hi > lo)) throw new Error('Native sharp offset consumes or reverses a finite support.');
    if (lo === 0 && hi === 1) return;
    const span = contour.spans[i];
    span.curve = c.kind === 'line' ? { kind: 'line', a: at(c, lo), b: at(c, hi) } : { ...radianArc(c), start: c.start + c.sweep * lo, sweep: c.sweep * (hi - lo) };
    span.interval = domain(span.curve);
    span.operations.push(c.kind === 'line' && (lo < 0 || hi > 1) ? 'analytic-line-miter-v1:' + JSON.stringify({ previous: contour.spans[(i + curves.length - 1) % curves.length].id, next: contour.spans[(i + 1) % curves.length].id, lo, hi }) : 'analytic-finite-support-trim');
  });
}
export { trimAnalyticOffsetJoins };

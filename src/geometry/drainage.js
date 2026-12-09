import { nativePoints } from './native/model.js';
import { certifyNativeSource } from './native/queries.js';
import { nativeFromPoints, contourKind } from './dxf.js';
import { engineeringDigest } from './digest.js';
import { pointInRing, segmentDistance, segmentIntersection, signedArea, GeometryError } from './math.js';

const EPS = 0.0001;
const fail = message => {
  throw new GeometryError('drainage_geometry', message);
};
const segmentGap = (a, b, c, d) => (segmentIntersection(a, b, c, d) ? 0 : Math.min(segmentDistance(a, c, d), segmentDistance(b, c, d), segmentDistance(c, a, b), segmentDistance(d, a, b)));

/** Preserved legacy straight-edge notch: exact splice, bounded contact and area checks. */
export function subtractRectangularDrainage(parts, cuts) {
  if (parts.some(p => [p.outer, ...p.holes].some(b => contourKind(b.contour) !== 'polyline'))) fail('Retained rectangular notches require certified straight material boundaries.');
  const output = structuredClone(parts), masks = [];
  let work = 0;
  const tick = () => {
    if (++work > 8000000) fail('Drainage contact workload exceeded.');
  };
  for (const cut of cuts) {
    const index = parts.findIndex(p => p.id === cut.preDrainageComponentId);
    if (index < 0) fail('The drainage target is missing.');
    const { x, y, angleDeg, widthMm: w, depthMm: d } = cut;
    if (![x, y, angleDeg, w, d].every(v => Number.isFinite(v) && Math.abs(v) <= 100000) || w <= EPS || d <= EPS) fail('Complete the retained rectangular notch pose, width and depth.');
    const angle = (angleDeg * Math.PI) / 180, c = Math.cos(angle), s = Math.sin(angle);
    const local = p => ({ x: (p.x - x) * c + (p.y - y) * s, y: -(p.x - x) * s + (p.y - y) * c });
    const world = (u, v) => ({ x: x + u * c - v * s, y: y + u * s + v * c });
    const rect = [world(-w / 2, 0), world(w / 2, 0), world(w / 2, d), world(-w / 2, d)];
    const base = nativePoints(parts[index].outer.contour), matches = [];
    const opening = (a, b) => {
      const p = local(a), q = local(b);
      return Math.abs(p.y) <= 1e-8 && Math.abs(q.y) <= 1e-8 && Math.min(p.x, q.x) < -w / 2 - EPS && Math.max(p.x, q.x) > w / 2 + EPS;
    };
    for (let i = 0; i < base.length; i++) {
      tick();
      if (opening(base[i], base[(i + 1) % base.length])) matches.push(i);
    }
    if (matches.length !== 1) fail('The complete opening must lie strictly inside one original straight exterior edge.');
    for (let pi = 0; pi < parts.length; pi++)
      for (const [bi, border] of [parts[pi].outer, ...parts[pi].holes].entries()) {
        const points = nativePoints(border.contour);
        for (let j = 0; j < points.length; j++) {
          tick();
          if (pi === index && bi === 0 && j === matches[0]) continue;
          const a = points[j], b = points[(j + 1) % points.length];
          if (pointInRing(a, rect) || rect.some((r, k) => segmentGap(a, b, r, rect[(k + 1) % 4]) <= EPS)) fail('The rectangle touches another boundary, counter or component.');
        }
      }
    if (![world(0, d / 2), rect[2], rect[3]].every(p => pointInRing(p, base, false)) || parts[index].holes.some(h => pointInRing(world(0, d / 2), nativePoints(h.contour)))) fail('The rectangle depth must point into material.');
    for (const mask of masks) if (pointInRing(rect[0], mask) || pointInRing(mask[0], rect) || rect.some((a, i) => mask.some((b, j) => segmentGap(a, rect[(i + 1) % 4], b, mask[(j + 1) % mask.length]) <= EPS))) fail('Retained rectangular notches overlap.');
    const current = output[index], points = nativePoints(current.outer.contour);
    const at = points.findIndex((a, i) => opening(a, points[(i + 1) % points.length]));
    if (at < 0) fail('The original notch opening has already been consumed.');
    const insert = local(points[at]).x < local(points[(at + 1) % points.length]).x ? [rect[0], rect[3], rect[2], rect[1]] : [rect[1], rect[2], rect[3], rect[0]];
    const next = [...points.slice(0, at + 1), ...insert, ...points.slice(at + 1)], before = signedArea(points), after = signedArea(next);
    if (Math.sign(before) !== Math.sign(after) || Math.abs(after) <= 0.01 || Math.abs(Math.abs(before) - Math.abs(after) - w * d) > Math.max(1e-6, w * d * 1e-8)) fail('The notch subtraction did not preserve the expected material area.');
    const native = nativeFromPoints(next, current.outer.id, 'retained-rectangular-drainage');
    native.spans.forEach(span => {
      span.fidelity = 'exact-derived';
      span.operations = [`rectangle:${cut.id}:${x}:${y}:${angleDeg}:${w}:${d}`];
    });
    output[index] = { ...current, outer: { ...current.outer, contour: native } };
    masks.push(rect);
  }
  const proof = certifyNativeSource(output.flatMap(p => [{ id: p.outer.id, contour: p.outer.contour, manualRole: 'perimeter' }, ...p.holes.map(h => ({ id: h.id, contour: h.contour, manualRole: 'hole' }))]));
  if (proof.status !== 'verified') fail('The complete final notch topology could not be verified: ' + proof.message);
  return output;
}

/** Confirmation binds the current physical setup and complete finished backing. */
export function deriveDrainageReview(input, pipeline) {
  const settings = input.drainageSettings;
  if (!settings?.enabled) return { enabled: false, confirmed: true, issues: [], digest: '' };
  const strip = value =>
    Array.isArray(value)
      ? value.map(strip)
      : value && typeof value === 'object'
        ? Object.fromEntries(
            Object.entries(value)
              .filter(([key]) => !['confirmationDigest', 'approvalDigest', 'acceptedDigest', 'lightingPreview', 'ledEngraving'].includes(key))
              .map(([key, child]) => [key, strip(child)]),
          )
        : value;
  const issues = [];
  if (!settings.cutouts.length) issues.push('Add an explicit drainage edge notch.');
  if (!Number.isFinite(settings.installationDownDeg)) issues.push('Set the physical installation-down direction.');
  if (!pipeline.drainage?.valid) issues.push('Exact finished drainage geometry is not available.');
  const digest = engineeringDigest({ policy: 'operator-low-point-final-backing-studio-v1', jobId: input.jobId || 'local', mode: input.mode, setup: strip(input.settings), geometry: pipeline.drainage?.geometryDigest || null, final: pipeline.backing });
  return { enabled: true, issues, digest, confirmed: !issues.length && settings.cutouts.every(c => c.confirmationDigest === digest) };
}

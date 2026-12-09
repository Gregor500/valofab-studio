// Runtime mathematics and guards retained from Valofab 9e3c7408; type-only declarations removed.
import { insetDerivedSeams } from './derivedSeams.js';
import { operationContour } from './decompose.js';
import { evaluate, domain, validateNative } from './model.js';
import { certifyMaterialTopology, nativeContainsCoordinate, nativeBoundaryContainsPoint, nativeCircleRoots, nativeContourOrientation, nativeOutsideDisk, nativePointInside } from './verification.js';
const JOIN_MM = 1e-4;
function subtractNativeDisks(part, disks) {
  if (!disks.length || disks.length > 32 || disks.some(d => !Number.isFinite(d.radius) || d.radius <= 0 || !Number.isFinite(d.center.x + d.center.y))) throw new Error('Invalid native circular cutter plan.');
  const stock = { ...structuredClone(part), outer: { ...part.outer, contour: operationContour(part.outer.contour) }, holes: part.holes.map(h => ({ ...h, contour: operationContour(h.contour) })) };
  const inputProof = certifyMaterialTopology([stock], 2e5);
  if (inputProof.status !== 'verified') throw new Error(inputProof.reason);
  const outer = stock.outer.contour, orientation = nativeContourOrientation(outer);
  for (const disk of disks) {
    if (!nativeBoundaryContainsPoint(outer, disk.center)) throw new Error('Native drainage centre is not on its original exterior.');
    for (const hole of stock.holes)
      for (const s of hole.contour.spans) {
        const hits = nativeCircleRoots(s.curve, s.interval, disk.center, disk.radius);
        if (hits.length || !nativeOutsideDisk(s.curve, (s.interval[0] + s.interval[1]) / 2, disk.center, disk.radius)) throw new Error('Native drainage touches or opens a counter.');
      }
  }
  const retained = [];
  const operation = `subtract-disk-union:${disks.map(d => `${d.id}:${d.center.x}:${d.center.y}:${d.radius}`).join(';')}`;
  for (const span of outer.spans) {
    const roots = disks.flatMap(d => nativeCircleRoots(span.curve, span.interval, d.center, d.radius).map(r => r.parameter));
    const breaks = [.../* @__PURE__ */ new Set([span.interval[0], ...roots, span.interval[1]])].sort((a, b) => a - b);
    for (let i = 1; i < breaks.length; i++) {
      const a = breaks[i - 1], b = breaks[i];
      if (disks.every(d => nativeOutsideDisk(span.curve, (a + b) / 2, d.center, d.radius))) retained.push({ ...structuredClone(span), id: `${span.id}:retained:${i}`, interval: [a, b], fidelity: 'exact-derived', operations: [...span.operations, operation] });
    }
  }
  disks.forEach((disk, index) => {
    const circle = { kind: 'circle', center: { ...disk.center }, radius: disk.radius };
    const angles = [];
    for (const span of outer.spans)
      for (const root of nativeCircleRoots(span.curve, span.interval, disk.center, disk.radius)) {
        const p = evaluate(span.curve, root.parameter);
        let angle = Math.atan2(p.y - disk.center.y, p.x - disk.center.x);
        if (angle < 0) angle += 2 * Math.PI;
        angles.push(angle);
      }
    for (let j = 0; j < disks.length; j++) if (index !== j) angles.push(...nativeCircleRoots(circle, domain(circle), disks[j].center, disks[j].radius).map(r => r.parameter));
    const breaks = [.../* @__PURE__ */ new Set([0, ...angles, 2 * Math.PI])].sort((a, b) => a - b);
    for (let i = 1; i < breaks.length; i++) {
      const a = breaks[i - 1], b = breaks[i], mid = (a + b) / 2;
      if (nativePointInside(outer, circle, mid) && disks.every((other, j) => index === j || nativeOutsideDisk(circle, mid, other.center, other.radius)))
        retained.push({ id: `cutter:${disk.id}:${i}`, sourceHandle: null, sourceType: 'DERIVED-CIRCLE', sourceNormal: [0, 0, 1], curve: circle, interval: [a, b], reversed: orientation > 0, fidelity: 'exact-derived', operations: [operation] });
    }
  });
  const endpoint = (s, end) => evaluate(s.curve, s.interval[end !== s.reversed ? 1 : 0]);
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const remaining = [...retained], ordered = [];
  while (remaining.length) {
    if (!ordered.length) ordered.push(remaining.shift());
    else {
      const end = endpoint(ordered.at(-1), true), matches = remaining.flatMap((s, i) => (distance(end, endpoint(s, false)) < JOIN_MM ? [i] : []));
      if (matches.length !== 1) throw new Error('Native drainage has ambiguous/disconnected cycles or would split stock.');
      ordered.push(remaining.splice(matches[0], 1)[0]);
    }
    if (distance(endpoint(ordered[0], false), endpoint(ordered.at(-1), true)) < JOIN_MM && remaining.length) throw new Error('Native drainage creates another material cycle; no fragment was discarded.');
  }
  if (!ordered.length) throw new Error('Native drainage consumes the material.');
  const contour = insetDerivedSeams({ ...outer, spans: ordered });
  validateNative(contour);
  const output = { ...stock, outer: { ...stock.outer, contour } };
  const proof = certifyMaterialTopology([output], 2e5);
  if (proof.status !== 'verified') throw new Error('Native drainage topology blocked: ' + proof.reason);
  return output;
}
function diskTouchesNativePart(part, disk) {
  const outer = operationContour(part.outer.contour), holes = part.holes.map(h => operationContour(h.contour));
  if ([outer, ...holes].some(n => n.spans.some(s => nativeCircleRoots(s.curve, s.interval, disk.center, disk.radius).length > 0))) return true;
  if (outer.spans.some(s => !nativeOutsideDisk(s.curve, (s.interval[0] + s.interval[1]) / 2, disk.center, disk.radius))) return true;
  return nativeContainsCoordinate(outer, disk.center) && !holes.some(h => nativeContainsCoordinate(h, disk.center));
}
export { diskTouchesNativePart, subtractNativeDisks };

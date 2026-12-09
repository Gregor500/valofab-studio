// Runtime mathematics and guards retained from Valofab 9e3c7408; type-only declarations removed.
const safe = n => {
  if (!Number.isSafeInteger(n) || n < 0) throw Error('Native proof allocation overflow.');
  return n;
};
function hasSourceProofAllocation(n) {
  return n.spans.every(s => ['line', 'circle', 'arc', 'polyline', 'spline'].includes(s.curve.kind));
}
function polynomialSupportAllocation(controls, knots) {
  let bytes = 8192 + controls * (2 * 160) + knots * (6 * 160 + 2 * 512);
  for (let order = 0; order <= 3; order++) bytes += 1024 + Math.max(0, controls - order) * (2048 + 160) + Math.max(0, knots - 2 * order) * 160;
  return safe(bytes);
}
function bulgeProofAllocation() {
  return polynomialSupportAllocation(3, 6) + 8192;
}
function curvedSpanProofAllocation(c) {
  if (c.kind === 'line' || c.kind === 'polyline') return 0;
  if (c.kind !== 'spline') return 65536;
  const shape = 8192 + c.controls.length * 1024 + c.knots.length * 160 + c.fit.length * 640 + (c.weights?.length ?? 0) * 160;
  const periodic = c.flags & 2 ? c.knots.length * (3 * 1024 + 4 * 160) : 0;
  return safe(polynomialSupportAllocation(c.controls.length, c.knots.length) + 4 * shape + periodic);
}
function sourceProofFrameAllocation(contours) {
  let curved = 0;
  for (const n of contours) {
    if (!hasSourceProofAllocation(n)) return null;
    for (const s of n.spans) {
      const c = s.curve;
      let degree = 0;
      if (c.kind === 'spline') degree = c.degree;
      else if (c.kind === 'polyline') {
        if (!c.vertices.some(v => v.bulge !== 0)) continue;
        degree = 2;
      } else if (c.kind === 'line') continue;
      if (!Number.isSafeInteger(degree) || degree < 0 || degree > 8) return null;
      curved = Math.max(curved, 65536 + 8 * (degree + 2) * 2048 + 256 * 640);
    }
  }
  return safe(1048576 + curved);
}
export { bulgeProofAllocation, curvedSpanProofAllocation, hasSourceProofAllocation, polynomialSupportAllocation, sourceProofFrameAllocation };

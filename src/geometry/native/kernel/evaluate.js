// Runtime mathematics and guards retained from Valofab 9e3c7408; type-only declarations removed.
import { trimAnalyticOffsetJoins } from '../analyticJoins.js';
import { decomposeNative } from '../decompose.js';
import { validateRequest } from './verifyReply.js';
import { subtractNativeDisks, diskTouchesNativePart } from '../boolean.js';
import { offsetEllipse, offsetSpline, KERNEL_BUILD } from './occt.js';
import { materializeCurve } from '../materialize.js';
import { domain, validateNative } from '../model.js';
import { nativeContourOrientation } from '../verification.js';
function evaluateNativeRequest(oc, request) {
  try {
    validateRequest(request);
    const parts = structuredClone(request.parts);
    const decompositions = [];
    for (const part of parts) {
      const active = request.operations.some(op => op.partId === part.id && (op.kind === 'subtract-disk' || op.insetMm !== 0));
      if (!active) continue;
      for (const border of [part.outer, ...part.holes]) {
        if (!border.contour.spans.some(s => s.curve.kind === 'polyline')) continue;
        const decomposition = decomposeNative(border.contour, part.id, border.id);
        decompositions.push(decomposition);
        border.contour = structuredClone(decomposition.contour);
      }
    }
    let reportedErrorMm = 0;
    for (const part of parts) {
      const cuts = request.operations.filter(op => op.kind === 'subtract-disk' && op.partId === part.id);
      if (cuts.length) {
        const disks = cuts.map(op => {
          if (op.kind !== 'subtract-disk') throw new Error('Invalid native cutter.');
          return { id: op.id, center: { x: op.center[0], y: op.center[1] }, radius: op.radiusMm };
        });
        for (const disk of disks) for (const other of parts) if (other.id !== part.id && diskTouchesNativePart(other, disk)) throw new Error('Native drainage touches another material part.');
        const result = subtractNativeDisks(part, disks);
        Object.assign(part, result);
      }
    }
    for (const op of request.operations) {
      if (op.kind !== 'material-offset') continue;
      if (!Number.isFinite(op.insetMm)) throw new Error('Nonfinite native material inset.');
      const part = parts.find(p => p.id === op.partId);
      if (!part) throw new Error('Native operation has no owned part.');
      if (op.insetMm === 0) continue;
      for (const [hole, border] of [[false, part.outer], ...part.holes.map(h => [true, h])]) {
        const orientation = nativeContourOrientation(border.contour);
        const original = structuredClone(border.contour);
        for (const span of original.spans) {
          span.curve = materializeCurve(span.curve, span.interval);
          span.interval = domain(span.curve);
        }
        const distances = [];
        for (const span of border.contour.spans) {
          const source = materializeCurve(span.curve, span.interval), d = (hole ? -1 : 1) * op.insetMm * orientation * (span.reversed ? -1 : 1);
          distances.push(d);
          let curve, error = 0;
          switch (source.kind) {
            case 'line': {
              const x = source.b.x - source.a.x, y = source.b.y - source.a.y, l = Math.hypot(x, y), delta = { x: (-y * d) / l, y: (x * d) / l };
              curve = { kind: 'line', a: { x: source.a.x + delta.x, y: source.a.y + delta.y }, b: { x: source.b.x + delta.x, y: source.b.y + delta.y } };
              break;
            }
            case 'circle':
              curve = { ...source, radius: source.radius - d };
              break;
            case 'arc':
              curve = { ...source, radius: source.radius - Math.sign(source.sweep) * d };
              break;
            case 'spline':
            case 'ellipse': {
              if (!oc) throw new Error('Native WASM runtime is required for this offset.');
              const result = source.kind === 'spline' ? offsetSpline(oc, source, d) : offsetEllipse(oc, source, d);
              curve = result.curve;
              error = result.reportedErrorMm;
              break;
            }
            case 'polyline':
              throw new Error('Worker offset requires decomposed native polyline supports.');
          }
          span.curve = curve;
          span.interval = domain(curve);
          span.fidelity = source.kind === 'spline' || source.kind === 'ellipse' ? 'smooth-approximation' : 'exact-derived';
          span.operations = [...span.operations, `offset:${op.id}:${op.insetMm}:${KERNEL_BUILD}`];
          reportedErrorMm = Math.max(reportedErrorMm, error);
        }
        if (border.contour.closed && border.contour.spans.length === 1) {
          const span = border.contour.spans[0], c = span.curve;
          if (c.kind === 'spline') {
            const a = c.controls[0], b = c.controls.at(-1);
            if (Math.hypot(a.x - b.x, a.y - b.y) > 1e-4) throw new Error('Derived closed-spline seam exceeds its join budget.');
            if (!c.knots.slice(0, c.degree + 1).every(k => k === c.domain[0]) || !c.knots.slice(-c.degree - 1).every(k => k === c.domain[1])) throw new Error('Derived seam closure requires clamped endpoint supports.');
            c.controls[c.controls.length - 1] = { ...a };
            c.flags |= 1;
            span.operations.push('constrain-derived-closed-seam:0.0001mm');
          }
        }
        trimAnalyticOffsetJoins(border.contour, { source: original, distances, owner: part.id + '/' + border.id });
        validateNative(border.contour);
      }
    }
    return { ticket: structuredClone(request.ticket), status: 'candidate', parts, kernelBuildId: KERNEL_BUILD, reportedErrorMm, evidenceId: request.ticket.requestId, ...(decompositions.length ? { decompositions } : {}) };
  } catch (error) {
    return { ticket: structuredClone(request.ticket), status: 'blocked', code: 'unsupported', message: error instanceof Error ? error.message : 'Native kernel operation failed.', entityIds: request.parts.map(p => p.id) };
  }
}
export { evaluateNativeRequest };

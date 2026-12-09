// Runtime mathematics and guards retained from Valofab 9e3c7408; type-only declarations removed.
import { verifyFiniteAnalyticOffset, verifyAnalyticJoinBranches } from '../analyticJoinVerification.js';
import { materializeCurve } from '../materialize.js';
import { subtractNativeDisks, diskTouchesNativePart } from '../boolean.js';
import { canonicalJSON } from '../../digest.js';
import { certifyMaterialTopology, certifyOffset, nativeContourOrientation } from '../verification.js';
import { validateNative } from '../model.js';
import { decompositionSize, verifyDecomposition } from '../decompositionVerification.js';
import { FIT_BUDGET_MM, KERNEL_BUILD } from './occt.js';
import { ANALYTIC_OPERATION_POLICY } from './analyticIdentity.js';
import { verifyAnalyticReply } from '../ownedAnalyticOperation.js';
import { NativeMaterialProofLedger, verifyIndexedMaterial } from '../indexedMaterialProof.js';
const NATIVE_POLICY = 'native-cam-v3/indexed-source-v1/adjacent-line-miter-v1/total-0.01mm/fit-0.001/position-0.004/join-0.0001/tangent-0.001rad';
function exactFields(value, fields) {
  if (Object.keys(value).sort().join(',') !== fields.sort().join(',')) throw new Error('Unsupported native worker fields.');
}
function validateRequest(request) {
  exactFields(request, ['ticket', 'parts', 'operations']);
  exactFields(request.ticket, ['requestId', 'jobId', 'replacementGeneration', 'manufacturingDigest', 'operationPlanDigest', 'policy']);
  if (request.ticket.policy !== NATIVE_POLICY || !request.parts.length || request.parts.length > 128 || !request.operations.length || request.operations.length > 256) throw new Error('Unsupported native request/policy.');
  const ticket = request.ticket;
  if (!Number.isSafeInteger(ticket.replacementGeneration) || ticket.replacementGeneration < 0 || [ticket.requestId, ticket.jobId, ticket.manufacturingDigest, ticket.operationPlanDigest].some(s => typeof s !== 'string' || !s || s.length > 1024)) throw new Error('Invalid native worker ticket.');
  const identity = request.operations.every(op => op.kind === 'material-offset' && op.insetMm === 0 && op.analytic === void 0);
  const analytic = request.operations.some(op => op.kind === 'material-offset' && op.analytic !== void 0);
  if (analytic && !request.operations.every(op => op.kind === 'material-offset' && op.analytic !== void 0)) throw Error('Mixed analytic and legacy backend requests are unsupported');
  const operationIds = /* @__PURE__ */ new Set();
  for (const op of request.operations) {
    exactFields(op, op.kind === 'material-offset' ? ['id', 'kind', 'partId', 'insetMm', ...(op.analytic !== void 0 ? ['analytic'] : [])] : ['id', 'kind', 'partId', 'center', 'radiusMm']);
    if (typeof op.id !== 'string' || !op.id || op.id.length > 1024 || operationIds.has(op.id) || !request.parts.some(p => p.id === op.partId)) throw new Error('Invalid native operation identity/owner.');
    operationIds.add(op.id);
    if (op.kind === 'material-offset') {
      if (op.analytic !== void 0) {
        exactFields(op.analytic, ['policy', 'kind', 'sizeMm']);
        if (op.analytic.policy !== ANALYTIC_OPERATION_POLICY || !['chamfer', 'fillet'].includes(op.analytic.kind) || !Number.isFinite(op.analytic.sizeMm) || op.analytic.sizeMm < 0 || op.analytic.sizeMm > 2e3) throw Error('Unsupported owned analytic recipe/policy');
      }
      if (!Number.isFinite(op.insetMm) || Math.abs(op.insetMm) > 2e3) throw new Error('Native inset exceeds supported bounds.');
    } else if (op.kind === 'subtract-disk') {
      if (!Array.isArray(op.center) || op.center.length !== 2 || op.center.some(x => !Number.isFinite(x) || Math.abs(x) > 1e8) || !Number.isFinite(op.radiusMm) || op.radiusMm <= 0 || op.radiusMm > 1e3) throw new Error('Invalid native disk parameters.');
    } else throw new Error('Unsupported native operation.');
  }
  const ids = /* @__PURE__ */ new Set();
  let expanded = 0;
  for (const part of request.parts) {
    exactFields(part, ['id', 'outer', 'holes']);
    if (ids.has(part.id)) throw new Error('Duplicated native part identity.');
    ids.add(part.id);
    const plan = request.operations.filter(op => op.partId === part.id);
    if (!plan.length || !((plan.length === 1 && plan[0].kind === 'material-offset') || plan.every(op => op.kind === 'subtract-disk'))) throw new Error('Native plans require one offset or a disk union per part.');
    const borderIds = /* @__PURE__ */ new Set();
    if (part.holes.length > 256) throw new Error('Native counter count exceeds its resource budget.');
    for (const b of [part.outer, ...part.holes]) {
      exactFields(b, ['id', 'contour']);
      if (borderIds.has(b.id)) throw new Error('Duplicated native border identity.');
      borderIds.add(b.id);
      if (analytic) {
        let count = 0;
        for (const span of b.contour.spans) {
          const c = span.curve;
          if (!['line', 'arc', 'polyline'].includes(c.kind)) throw Error('Owned analytic request requires finite LINE/ARC sources');
          count += c.kind === 'polyline' ? c.vertices.length - (c.closed ? 0 : 1) : 1;
          if (count > 2048) throw Error('Owned analytic border exceeds2048supports');
        }
        expanded += count;
      } else if (plan[0].kind !== 'material-offset' || plan[0].insetMm !== 0) expanded += decompositionSize(b.contour);
      if (expanded > 4096) throw new Error('Native expanded request exceeds its resource budget.');
      validateNative(b.contour);
      if (b.contour.spans.length > (analytic || identity ? 2048 : 256) || b.contour.spans.reduce((n, s) => n + (s.curve.kind === 'spline' ? s.curve.controls.length : 1), 0) > 4096) throw new Error('Native kernel input exceeds its resource budget.');
    }
  }
}
function verifyReply(request, reply) {
  validateRequest(request);
  if (canonicalJSON(reply.ticket) !== canonicalJSON(request.ticket)) throw new Error('Stale native worker ticket.');
  if (reply.status !== 'candidate') throw new Error(reply.message);
  if (request.operations.some(op => op.kind === 'material-offset' && op.analytic !== void 0) || reply.analyticPlans !== void 0) {
    if (!request.operations.every(op => op.kind === 'material-offset' && op.analytic !== void 0)) throw Error('Unexpected analytic proof on legacy request');
    return verifyAnalyticReply(request, reply);
  }
  exactFields(reply, ['ticket', 'status', 'parts', 'kernelBuildId', 'reportedErrorMm', 'evidenceId', ...(reply.decompositions !== void 0 ? ['decompositions'] : [])]);
  if (reply.evidenceId !== request.ticket.requestId) throw new Error('Native evidence identity mismatch.');
  if (reply.kernelBuildId !== KERNEL_BUILD || !Number.isFinite(reply.reportedErrorMm) || reply.reportedErrorMm < 0 || reply.reportedErrorMm > FIT_BUDGET_MM) throw new Error('Native kernel result exceeds its reported fit budget/build.');
  if (reply.parts.length !== request.parts.length) throw new Error('Native operation changed material topology.');
  reply.parts.forEach((p, i) => {
    const raw = request.parts[i];
    exactFields(p, ['id', 'outer', 'holes']);
    if (p.id !== raw.id || p.outer.id !== raw.outer.id || p.holes.length !== raw.holes.length || p.holes.some((h, j) => h.id !== raw.holes[j].id)) throw new Error('Native result changed ordered material ownership.');
    for (const b of [p.outer, ...p.holes]) {
      exactFields(b, ['id', 'contour']);
      const operation = request.operations.find(op => op.partId === p.id);
      if (operation.kind !== 'material-offset' || operation.insetMm !== 0) decompositionSize(b.contour);
      validateNative(b.contour);
    }
  });
  if (request.operations.every(op => op.kind === 'material-offset' && op.insetMm === 0)) {
    if (reply.decompositions?.length || canonicalJSON(reply.parts) !== canonicalJSON(request.parts)) throw Error('Native identity operation changed complete source definitions');
    const ledger = new NativeMaterialProofLedger();
    verifyIndexedMaterial(request.parts, ledger);
    return structuredClone(reply.parts);
  }
  const supports = structuredClone(request.parts);
  const maps = reply.decompositions ?? [];
  if (!Array.isArray(maps) || maps.length > 4096) throw new Error('Invalid native decomposition list.');
  let mapIndex = 0;
  for (const source of supports) {
    const active = request.operations.some(op => op.partId === source.id && (op.kind === 'subtract-disk' || op.insetMm !== 0));
    for (const border of [source.outer, ...source.holes]) {
      if (!active || !border.contour.spans.some(s => s.curve.kind === 'polyline')) continue;
      const map = maps[mapIndex++];
      if (!map) throw new Error('Missing native raw-source decomposition.');
      border.contour = verifyDecomposition(border.contour, source.id, border.id, map);
    }
  }
  if (mapIndex !== maps.length) throw new Error('Unexpected native decomposition.');
  const miterWork = supports.reduce((total, part) => total + [part.outer, ...part.holes].reduce((n, b) => n + b.contour.spans.filter(s => s.curve.kind === 'line').length * 16, 0), 0);
  for (const [name, parts] of [
    ['source', request.parts],
    ['output', reply.parts],
  ]) {
    const topology = certifyMaterialTopology(parts, 2e5 - miterWork, 1e5);
    if (topology.status !== 'verified') throw new Error(`Independent ${name} topology blocked: ${topology.reason}`);
  }
  for (const source of supports) {
    const output = reply.parts.find(p => p.id === source.id), op = request.operations.find(op2 => op2.partId === source.id);
    if (!output || output.holes.length !== source.holes.length || !op) throw new Error('Native operation changed part/counter ownership.');
    if (op.kind === 'material-offset' && op.insetMm === 0) {
      if (canonicalJSON(output) !== canonicalJSON(source)) throw new Error('Native no-op changed source definitions.');
      continue;
    }
    if (op.kind === 'subtract-disk') {
      const disks = request.operations
        .filter(o => o.partId === source.id)
        .map(o => {
          if (o.kind !== 'subtract-disk') throw new Error('Mixed native operation plan.');
          return { id: o.id, center: { x: o.center[0], y: o.center[1] }, radius: o.radiusMm };
        });
      for (const disk of disks) for (const other of supports) if (other.id !== source.id && diskTouchesNativePart(other, disk)) throw new Error('Native drainage touches another material part.');
      const expected = subtractNativeDisks(source, disks);
      if (canonicalJSON(expected) !== canonicalJSON(output)) throw new Error('Native disk result does not match its complete source/cutter arrangement.');
      continue;
    }
    for (const [hole, input] of [[false, source.outer], ...source.holes.map(h => [true, h])]) {
      const result = [output.outer, ...output.holes].find(b => b.id === input.id);
      if (!result || result.contour.spans.length !== input.contour.spans.length) throw new Error('Native result lost a support span.');
      validateNative(result.contour);
      const orientation = nativeContourOrientation(input.contour);
      const signedDistances = input.contour.spans.map(span => (hole ? -1 : 1) * op.insetMm * orientation * (span.reversed ? -1 : 1));
      for (let i = 0; i < input.contour.spans.length; i++) {
        const s = input.contour.spans[i], r = result.contour.spans[i];
        if (s.id !== r.id || s.reversed !== r.reversed) throw new Error('Native result changed directed support identity.');
        const prefix = [...s.operations, `offset:${op.id}:${op.insetMm}:${KERNEL_BUILD}`];
        const suffix = r.operations.slice(prefix.length);
        if (
          r.sourceHandle !== s.sourceHandle ||
          r.sourceType !== s.sourceType ||
          canonicalJSON(r.sourceNormal) !== canonicalJSON(s.sourceNormal) ||
          canonicalJSON(r.operations.slice(0, prefix.length)) !== canonicalJSON(prefix) ||
          r.fidelity !== (['spline', 'ellipse'].includes(s.curve.kind) ? 'smooth-approximation' : 'exact-derived') ||
          suffix.length > 1 ||
          (suffix.length === 1 &&
            !(
              (suffix[0].startsWith('analytic-line-miter-v1:') && s.curve.kind === 'line' && r.curve.kind === 'line') ||
              (suffix[0] === 'analytic-finite-support-trim' && ['line', 'arc'].includes(s.curve.kind)) ||
              (suffix[0] === 'constrain-derived-closed-seam:0.0001mm' && input.contour.closed && input.contour.spans.length === 1 && r.curve.kind === 'spline')
            ))
        )
          throw new Error('Native result changed operation lineage/provenance.');
        const distance = (hole ? -1 : 1) * op.insetMm * orientation * (s.reversed ? -1 : 1);
        if (distance === 0 && canonicalJSON(s.curve) === canonicalJSON(r.curve) && canonicalJSON(s.interval) === canonicalJSON(r.interval)) continue;
        if ((s.curve.kind === 'line' || s.curve.kind === 'arc') && input.contour.spans.every(span => span.curve.kind === 'line' || span.curve.kind === 'arc')) {
          verifyFiniteAnalyticOffset(materializeCurve(s.curve, s.interval), materializeCurve(r.curve, r.interval), distance, suffix[0]?.startsWith('analytic-line-miter-v1:') ? { source: input.contour, output: result.contour, index: i, lineage: suffix[0], distances: signedDistances } : void 0);
          continue;
        }
        if ((s.curve.kind === 'circle' || s.curve.kind === 'arc') && s.interval[0] === (s.curve.kind === 'circle' ? 0 : 0) && s.interval[1] === (s.curve.kind === 'circle' ? 2 * Math.PI : 1)) {
          const expected = { ...s.curve, radius: s.curve.radius - distance * (s.curve.kind === 'arc' ? Math.sign(s.curve.sweep) : 1) };
          if (canonicalJSON(expected) !== canonicalJSON(r.curve)) throw new Error('Analytic native circular offset differs from the required radius/support.');
          continue;
        }
        const proof = certifyOffset(s.curve, r.curve, distance, { positionMm: 4e-3, tangentRad: 1e-3, maxIntervals: 262144 }, s.interval);
        if (proof.status !== 'verified') throw new Error('Independent native offset verification blocked: ' + proof.reason);
      }
      verifyAnalyticJoinBranches(input.contour, result.contour);
    }
  }
  return structuredClone(reply.parts);
}
export { NATIVE_POLICY, validateRequest, verifyReply };

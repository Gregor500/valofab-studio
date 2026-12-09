// Runtime mathematics and guards retained from Valofab 9e3c7408; type-only declarations removed.
import { reconstructOwnedAnalyticWire } from './ownedAnalyticWire.js';
import { buildFiniteChainTreatment } from './finiteChainTreatment.js';
import { verifyFiniteChainTreatment } from './finiteChainVerification.js';
import { candidateOwnedAnalyticSource, ownedAnalyticSource } from './ownedAnalyticSource.js';
import { verifyOwnedAnalyticWire, verifyConsumptionCells } from './ownedWireVerification.js';
import { NativeMaterialProofLedger, verifyIndexedMaterial } from './indexedMaterialProof.js';
import { ownedOcctWireOrder } from './kernel/ownedOcctWire.js';
import { ANALYTIC_KERNEL_BUILD, ANALYTIC_OPERATION_POLICY, ANALYTIC_CANDIDATE_ALLOWANCE } from './kernel/analyticIdentity.js';
import { canonicalJSON } from '../digest.js';
import { validateNative } from './model.js';
function analyticContour(curves, borderId, operationId, stage) {
  return {
    kind: 'native-curves-v1',
    coordinates: 'editor-y-down-mm',
    closed: true,
    spans: curves.map((curve, i) => ({
      id: operationId + ':' + borderId + ':' + stage + ':' + i,
      curve: structuredClone(curve),
      sourceHandle: null,
      sourceType: 'owned-analytic-derived',
      sourceNormal: [0, 0, 1],
      interval: [0, 1],
      reversed: false,
      fidelity: 'exact-derived',
      operations: [ANALYTIC_KERNEL_BUILD + ':' + operationId + ':' + stage],
    })),
  };
}
function operation(request, partId) {
  const ops = request.operations.filter(op => op.partId === partId);
  if (ops.length !== 1 || ops[0].kind !== 'material-offset' || !ops[0].analytic || ops[0].analytic.policy !== ANALYTIC_OPERATION_POLICY) throw Error('Owned analytic operation/owner contract mismatch');
  return ops[0];
}
function partWith(part, contours) {
  return { id: part.id, outer: { id: part.outer.id, contour: contours[0] }, holes: part.holes.map((h, i) => ({ id: h.id, contour: contours[i + 1] })) };
}
function exactFields(value, fields) {
  if (Object.keys(value).sort().join(',') !== fields.sort().join(',')) throw Error('Unexpected owned analytic reply fields');
}
function evaluateAnalyticRequest(oc, request) {
  const work = new NativeMaterialProofLedger();
  work.used = 2e5 - ANALYTIC_CANDIDATE_ALLOWANCE;
  try {
    const plans = [], parts = [];
    for (const part of request.parts) {
      const op = operation(request, part.id), wires = [], contours = [];
      for (const [index, border] of [part.outer, ...part.holes].entries()) {
        const source = candidateOwnedAnalyticSource(border.contour, op.insetMm, index !== 0, work);
        let offset = null, base = border.contour;
        if (op.insetMm !== 0) {
          if (!oc) throw Error('Owned analytic OCCT module unavailable');
          const native = ownedOcctWireOrder(oc, source, op.insetMm, index !== 0, work);
          offset = reconstructOwnedAnalyticWire(source, native.order, work);
          base = analyticContour(offset.curves, border.id, op.id, 'offset');
        }
        const pre = op.insetMm === 0 ? source : candidateOwnedAnalyticSource(base, 0, index !== 0, work), treatment = buildFiniteChainTreatment(pre, op.analytic.kind, op.analytic.sizeMm, work);
        contours.push(treatment.treatments.length ? analyticContour(treatment.output, border.id, op.id, 'treatment') : base);
        wires.push({ borderId: border.id, offset, treatment });
      }
      plans.push({ partId: part.id, operationId: op.id, wires });
      parts.push(partWith(part, contours));
    }
    return { ticket: request.ticket, status: 'candidate', parts, kernelBuildId: ANALYTIC_KERNEL_BUILD, reportedErrorMm: 0, evidenceId: request.ticket.requestId, analyticPlans: plans };
  } catch (error) {
    return { ticket: request.ticket, status: 'blocked', code: 'uncertified', message: error instanceof Error ? error.message : String(error), entityIds: request.parts.map(p => p.id) };
  }
}
function verifyAnalyticReply(request, reply) {
  exactFields(reply, ['ticket', 'status', 'parts', 'kernelBuildId', 'reportedErrorMm', 'evidenceId', 'analyticPlans']);
  if (reply.kernelBuildId !== ANALYTIC_KERNEL_BUILD || reply.reportedErrorMm !== 0 || reply.evidenceId !== request.ticket.requestId || !Array.isArray(reply.analyticPlans) || reply.analyticPlans.length !== request.parts.length || reply.parts.length !== request.parts.length)
    throw Error('Owned analytic build/evidence/part inventory mismatch');
  const work = new NativeMaterialProofLedger();
  for (let i = 0; i < ANALYTIC_CANDIDATE_ALLOWANCE; i++) work.spend();
  verifyIndexedMaterial(request.parts, work);
  const baseParts = [], outputs = [], allPartitions = [], allCurves = [], allSources = [];
  const owned = [];
  for (const [partIndex, part] of request.parts.entries()) {
    const op = operation(request, part.id), plan = reply.analyticPlans[partIndex];
    exactFields(plan, ['partId', 'operationId', 'wires']);
    const borders = [part.outer, ...part.holes];
    if (plan.partId !== part.id || plan.operationId !== op.id || !Array.isArray(plan.wires) || plan.wires.length !== borders.length) throw Error('Owned analytic border inventory changed');
    const bases = [], sources = [];
    for (const [index, border] of borders.entries()) {
      const wire = plan.wires[index];
      exactFields(wire, ['borderId', 'offset', 'treatment']);
      if (wire.borderId !== border.id) throw Error('Owned analytic wire order/identity changed');
      const source = ownedAnalyticSource(border.contour, op.insetMm, index !== 0, work);
      sources.push(source);
      if (op.insetMm === 0) {
        if (wire.offset !== null) throw Error('Owned analytic zero offset altered source');
        bases.push(border.contour);
        allPartitions.push({ retained: source.map((_, i) => ({ source: i, output: i, interval: [0, 1], sourcePieces: [{ kind: 'retained', interval: [0, 1] }] })), consumed: [] });
        allCurves.push(source.map(s => structuredClone(s.retainedCurve ?? s.curve)));
        allSources.push(source);
      } else {
        if (!wire.offset) throw Error('Owned analytic offset coverage is missing');
        const partition = verifyOwnedAnalyticWire(source, wire.offset, work);
        allPartitions.push(partition);
        allCurves.push(wire.offset.curves);
        allSources.push(source);
        bases.push(analyticContour(wire.offset.curves, border.id, op.id, 'offset'));
      }
    }
    baseParts.push(partWith(part, bases));
    owned.push({ part, op, plan, base: bases, source: sources });
  }
  if (owned.some(item => item.op.insetMm !== 0)) {
    verifyConsumptionCells(allPartitions, allCurves, allSources, work);
    verifyIndexedMaterial(baseParts, work);
  }
  for (const item of owned) {
    const contours = [], borders = [item.part.outer, ...item.part.holes];
    for (const [index, border] of borders.entries()) {
      const pre = item.op.insetMm === 0 ? item.source[index] : ownedAnalyticSource(item.base[index], 0, index !== 0, work), t = item.plan.wires[index].treatment;
      verifyFiniteChainTreatment(pre, item.op.analytic.kind, item.op.analytic.sizeMm, t, work);
      const contour = t.treatments.length ? analyticContour(t.output, border.id, item.op.id, 'treatment') : item.base[index];
      validateNative(contour);
      contours.push(contour);
    }
    outputs.push(partWith(item.part, contours));
  }
  verifyIndexedMaterial(outputs, work);
  if (canonicalJSON(outputs) !== canonicalJSON(reply.parts)) throw Error('Delivered owned analytic geometry/provenance differs from verified partitions');
  return outputs;
}
export { analyticContour, evaluateAnalyticRequest, verifyAnalyticReply };

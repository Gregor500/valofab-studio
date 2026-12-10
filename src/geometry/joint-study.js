import { resolveProfile } from '../profile/index.js';
import { certifyNativeSource } from './native/queries.js';
import { DeliveryLedger } from './native/deliveryVerification.js';
import { nativeFromPoints } from './dxf.js';

/** Pinned nominal study, factored by region and part; no job feature becomes a cut. */
export function jointStudy(input, work = new DeliveryLedger(0)) {
  const joint = input.joint, c = joint && resolveProfile(joint).candidate;
  if (!c) throw Error('Missing joint measurements.');
  const source = input.source.contours.filter(s => !['ignored', 'ignore', 'off'].includes(s.role) && s.enabled !== false && s.selected !== false);
  let regions;
  if (input.mode === 'box' && input.source.provenance?.kind === 'linear/generated-box') {
    const { width: w, height: h } = input.source.provenance;
    if (source.length !== 1 || source[0].authority !== 'linear' || ![w, h].every(v => Number.isFinite(v) && v > 0 && v <= 100000)) throw Error('Joint inspection requires the authoritative generated rectangular blank.');
    const boundary = (inset, id, hole = false) => {
      work.spend(8);
      if (!Number.isFinite(inset) || Math.min(w - 2 * inset, h - 2 * inset) <= 0.0001) throw Error('Joint inset collapses retained material.');
      const points = [
        { x: inset, y: -inset },
        { x: w - inset, y: -inset },
        { x: w - inset, y: inset - h },
        { x: inset, y: inset - h },
      ];
      return { operationId: 'sheet', borderId: id, hole, layer: hole ? 'Joint_Interior_NONCUT' : 'Joint_Inspection_NONCUT', contour: nativeFromPoints(hole ? points.reverse() : points, id) };
    };
    regions = { material: d => [boundary(d, 'outside')], band: (a, b) => [boundary(a, 'outer'), boundary(b, 'inner', true)] };
  } else {
    if (!source.length || source.length > 12) throw Error('Unsupported joint contour count; use the generated Box or at most 12 full circles.');
    const inputs = source.map(s => {
      const span = s.native?.spans[0], curve = span?.curve;
      if (s.authority !== 'native' || !s.native.closed || s.native.spans.length !== 1 || curve.kind !== 'circle' || span.interval[0] !== 0 || span.interval[1] !== 2 * Math.PI) throw Error('Joint inspection requires exact full circles or the generated Box.');
      return { id: s.id, contour: structuredClone(s.native), ...(['perimeter', 'hole'].includes(s.role) ? { manualRole: s.role } : {}), cx: curve.center.x, cy: -curve.center.y, r: curve.radius };
    });
    const classify = rows => {
      const proof = certifyNativeSource(rows, work.localQueryAllowance());
      work.spend(proof.work);
      if (proof.status !== 'verified') throw Error('Joint material arrangement not proven: ' + proof.message);
      return proof.contours;
    };
    const facts = classify(inputs), cache = new Map();
    const at = d => {
      if (cache.has(d)) return cache.get(d);
      const rows = inputs.map((s, i) => {
        const r = s.r + (facts[i].role === 'hole' ? d : -d), contour = structuredClone(s.contour);
        if (!Number.isFinite(r) || r <= 0.0001 || (d !== 0 && r === s.r)) throw Error('Joint inset collapses a circular feature.');
        contour.spans[0].curve = { kind: 'circle', center: { x: s.cx, y: s.cy }, radius: r };
        return { ...s, contour, r };
      });
      if (classify(rows).some((f, i) => f.parentId !== facts[i].parentId || f.role !== facts[i].role || f.id !== facts[i].id)) throw Error('Joint seat changed counter or component ownership.');
      cache.set(d, rows);
      return rows;
    };
    const boundary = (s, op, hole) => ({ operationId: op, borderId: s.id, contour: s.contour, hole, layer: hole ? 'Joint_Interior_NONCUT' : 'Joint_Inspection_NONCUT' });
    regions = {
      material: d => at(d).map((s, i) => boundary(s, facts[i].role === 'hole' ? facts[i].parentId : facts[i].id, facts[i].role === 'hole')),
      band: (a, b) => {
        const outer = at(a), inner = at(b);
        return outer.flatMap((o, i) => [boundary(facts[i].role === 'hole' ? inner[i] : o, o.id, false), { ...boundary(facts[i].role === 'hole' ? o : inner[i], o.id, true), borderId: o.id + '-inner' }]);
      },
    };
  }
  const prefix = 'pocket' in c && !('retainer' in c) ? 'step' : joint.recipe.toLowerCase().replaceAll('_', '-');
  const files = [], front = regions.material(0), notes = [`Front stock ${c.front.zRear} mm; visible face z=0`];
  const file = (id, boundaries, notes) =>
    files.push({
      id,
      family: 'joint-study',
      boundaries,
      labels: [`${joint.recipe} rev ${joint.revision}: joint section geometry only - NOT CAM; excludes mounts, supports, LEDs and all other job features`, ...notes, ...(c.halo && id.endsWith('-back') ? [`Light-transmitting rear; installation wall z=${c.halo.wallPlane} mm - reference only`] : [])],
      mirrorY: false,
      legacy: true,
      workArea: null,
    });
  const band = (id, part, notes) => file(id, regions.band(part.outerInset, part.innerInset), notes);
  file(`${prefix}-front`, front, 'wallPlane' in c ? [...notes, 'Opaque front'] : notes);
  if ('ring' in c) {
    if (joint.recipe === 'P5') for (const d of [-joint.e_o, joint.s, joint.v]) regions.material(d);
    band(`${prefix}-return-section`, c.body, [`Return z=${c.body.zFront} to ${c.body.zRear} mm; not an unfold`]);
    if (c.ring && c.skirt) {
      band(`${prefix}-cap-ring`, c.ring, [`Fabricated ring z=${c.ring.zFront} to 0 mm; projected overall depth ${c.overallDepth} mm`]);
      band(`${prefix}-cap-skirt`, c.skirt, [`Separate skirt z=0 to ${c.skirt.zRear} mm; not an unfold`]);
    } else file(`${prefix}-trim-reference`, regions.material(0), [`Supplier C(0) reference only; z=${c.trim.zFront} to ${c.trim.zRear} mm; projected overall depth ${c.overallDepth} mm; not stock geometry`]);
  } else if ('hood' in c) {
    band(`${prefix}-hood-section`, c.hood, [`Acrylic side z=${c.hood.zFront} to ${c.hood.zRear} mm; not an unfold`]);
    if (c.body) band(`${prefix}-metal-section`, c.body, [`Metal sleeve z=${c.body.zFront} to ${c.body.zRear} mm; not an unfold`]);
  } else if ('wallPlane' in c) {
    band(`${prefix}-return-section`, c.body, [`Assembled return z=${c.body.zFront} to ${c.body.zRear} mm; height ${c.body.height} mm; not an unfold`]);
  } else if ('retainer' in c) {
    const p = c.pocket;
    band(`${prefix}-band`, p, [`Rear SLOT I(${p.outerInset})-I(${p.innerInset}); depth ${p.depth} mm; skin ${p.floorZ} mm`, 'Boundaries only - no tool sweep or attachment approved']);
    band(`${prefix}-return-section`, c.body, [`Return z=${c.body.zFront} to ${c.body.zRear} mm; not an unfold`]);
    if (c.retainer) band(`${prefix}-retainer-section`, c.retainer, [`Separate strip z=${c.retainer.zFront} to ${c.retainer.zRear} mm`]);
  } else if ('pocket' in c) {
    file('step-rear-pocket', regions.band(0, c.pocket.shoulderInset), [`Rear removal M-I(${c.pocket.shoulderInset}); depth ${c.pocket.depth} mm; retained floor z=${c.pocket.floorZ} mm`, 'Boundaries only - no tool sweep or fixture clearance approved']);
    band('step-return-section', c.body, [`Assembled return z=${c.body.zFront} to ${c.body.zRear} mm; height ${c.body.height} mm`, 'Section only - not a bend or unfold path']);
  }
  if (c.back)
    file(`${prefix}-back`, regions.material(c.back.inset), [`Back z=${c.back.zFront} to ${c.back.zRear} mm${'retainer' in c ? '' : `; inset ${c.back.inset} mm`}`, ...('wallPlane' in c && c.wallPlane !== null ? [`Transparent rear; installation wall z=${c.wallPlane} mm - reference only`] : [])]);
  return files;
}

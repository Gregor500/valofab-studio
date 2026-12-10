import ClipperLib from 'clipper-lib';
import { resolveProfile, outputOrigins } from '../profile/index.js';
import { normalizeSource, createBoxSource, nativeFromPoints, contourKind } from './dxf.js';
import { nativePoints, hasNoAcuteNativeJoins } from './native/model.js';
import { certifyNativeSource } from './native/queries.js';
import { certifyMaterialTopology, hasNoEligibleAnalyticCorners } from './native/verification.js';
import { operationContour } from './native/decompose.js';
import { evaluateNativeRequest } from './native/kernel/evaluate.js';
import { evaluateAnalyticRequest } from './native/ownedAnalyticOperation.js';
import { verifyReply, NATIVE_POLICY } from './native/kernel/verifyReply.js';
import { ANALYTIC_OPERATION_POLICY } from './native/kernel/analyticIdentity.js';
import { engineeringDigest } from './digest.js';
import { buildSupports, legacyElements } from './supports.js';
import { deriveBackingEntries } from './entries.js';
import { subtractRectangularDrainage, deriveDrainageReview } from './drainage.js';
import { backingContourDigest, backingComponentId } from './identity.js';
import { coloredNativeParts } from './vinyl.js';
import { offsetLinearMaterial } from './linear.js';
import { resolveManufacturing, apertureLayer } from './manufacturing.js';
import { jointStudy } from './joint-study.js';
import { validateGlassMachiningSettings } from '../project/glassMachiningSettings.js';
import { boundsOf, signedArea, pointInRing, pointInPart, diskFitsPart, distance, segmentFitsPart, fingerprint, GeometryError } from './math.js';

const issue = (code, message, severity = 'error', extra = {}) => ({ code, message, severity, ...extra });
const clone = x => structuredClone(x);
const prepared = new WeakMap();
const seal = model => {
  prepared.set(model, engineeringDigest(model));
  return model;
};
export function requirePreparedGeometry(model, project = null) {
  if (!prepared.has(model) || prepared.get(model) !== engineeringDigest(model) || (project && engineeringDigest(geometryInput(project)) !== model.fingerprint)) throw new GeometryError('native_receipt', 'This geometry has no current, unaltered preparation receipt. Prepare the current job again.');
}

export function geometryInput(project) {
  if (project?.project) return geometryInput(project.project);
  if (!project?.editors) {
    const input = { mode: 'letter', unitBasis: 'legacy-assumed-mm', engineVersion: 'v4-local-projects-1', settings: {}, entries: [], drainage: [], supports: [], ...project };
    input.settings = { ...input.settings };
    input.source = input.mode === 'box' ? createBoxSource(input.width || input.settings.boxWidth || 500, input.height || input.settings.boxHeight || 300) : normalizeSource(input.source);
    input.joint = input.joint || (input.profile?.recipe ? input.profile : null);
    return input;
  }
  const mode = project.activeMode || 'letter', state = project.editors[mode];
  const source = mode === 'box' ? createBoxSource(state.boxWidth, state.boxHeight) : normalizeSource(state.source?.contours || state.source?.borders ? state.source : state.borders);
  const starter = mode === 'letter' && !state.isImported && state.borders.length === 2 && state.borders.some(b => b.id === 'R0' && b.polygon.points.length === 4) && state.borders.some(b => b.id === 'H0' && b.polygon.points.length === 16);
  if (starter) for (const contour of source.contours) if (contour.authority === 'unresolved-legacy' && contour.loop.segments.every(s => s.type === 'line') && !contour.cornerArcs?.length) contour.authority = 'linear';
  return {
    mode,
    jobId: project.id,
    revision: project.revision || project.updatedAt || '',
    unitBasis: project.unitBasis || 'legacy-assumed-mm',
    engineVersion: project.engineVersion || 'v4-local-projects-1',
    name: project.name || 'Untitled',
    settings: state,
    joint: state.joint || null,
    source,
    entries: state.backingEntries?.enabled ? state.backingEntries.holes || [] : [],
    drainage: state.backingDrainage?.enabled ? state.backingDrainage.cutouts || [] : [],
    drainageSettings: state.backingDrainage || null,
    supports: state.manualRearFrameLines || [],
    pointLayout: state.pointLayout || project.pointLayout || null,
    lighting: state.lighting || null,
    vinylRegions: state.vinylRegions || [],
  };
}

function activeContours(source) {
  return source.contours.filter(c => c.selected !== false && c.enabled !== false && !['ignored', 'ignore', 'off'].includes(c.role));
}

function previewClassify(contours) {
  const list = contours.map(c => ({ ...c, area: Math.abs(signedArea(c.points)) }));
  for (const c of list) {
    const owners = list.filter(p => p.id !== c.id && p.area > c.area && pointInRing(c.points[0], p.points, false)).sort((a, b) => a.area - b.area);
    c.parentId = owners[0]?.id || null;
    c.depth = owners.length;
    if (!['perimeter', 'hole'].includes(c.role)) c.role = c.depth % 2 ? 'hole' : 'perimeter';
  }
  return list;
}

function nativeParts(contours) {
  const lookup = new Map(contours.map(c => [c.id, c]));
  const outerRecords = contours.filter(c => c.role === 'perimeter' && (!c.parentId || lookup.get(c.parentId)?.role !== 'perimeter'));
  return outerRecords.map(c => {
    const holes = contours.filter(h => {
      if (h.role !== 'hole' || lookup.get(h.parentId)?.role === 'hole') return false;
      let owner = lookup.get(h.parentId);
      while (owner && owner.role === 'perimeter' && !outerRecords.some(p => p.id === owner.id)) owner = lookup.get(owner.parentId);
      return owner?.id === c.id;
    });
    return { id: `elem_${c.id}`, outer: { id: c.id, contour: c.native }, holes: holes.map(h => ({ id: h.id, contour: h.native })) };
  });
}

function partFromNative(part, kind) {
  const loops = [part.outer, ...part.holes].map((b, i) => ({ id: b.id, points: nativePoints(b.contour), native: b.contour, role: i ? 'hole' : 'perimeter', depth: i ? 1 : 0, parentId: i ? part.id : null, kind: contourKind(b.contour) }));
  return {
    id: part.id,
    kind,
    name: `${kind === 'glass' ? 'Glass' : kind === 'backing' ? 'Backing' : 'Vinyl'} ${part.id}`,
    loops,
    rings: loops.map(l => l.points),
    native: part,
    bores: [],
    guides: [],
    operations: [],
    issues: [],
    bounds: boundsOf(loops.flatMap(l => l.points)),
    area: Math.max(0, Math.abs(signedArea(loops[0].points)) - loops.slice(1).reduce((a, l) => a + Math.abs(signedArea(l.points)), 0)),
  };
}

function requestFor(parts, inset, input, treatment = null, label = 'offset') {
  const operations = parts.map(p => ({ id: `${label}:${p.id}`, kind: 'material-offset', partId: p.id, insetMm: inset, ...(treatment ? { analytic: { policy: ANALYTIC_OPERATION_POLICY, kind: treatment.kind, sizeMm: treatment.size } } : {}) }));
  return { ticket: { requestId: `${label}:${fingerprint([parts, operations])}`, jobId: input.jobId || 'local', replacementGeneration: 0, manufacturingDigest: engineeringDigest(input), operationPlanDigest: engineeringDigest(operations), policy: NATIVE_POLICY }, parts: clone(parts), operations };
}

function clipperOffset(part, inset) {
  const scale = 100000;
  const paths = [part.outer, ...part.holes].map((b, i) => {
    let points = nativePoints(b.contour);
    if (signedArea(points) > 0 !== (i === 0)) points = [...points].reverse();
    return points.map(p => ({ X: Math.round(p.x * scale), Y: Math.round(p.y * scale) }));
  });
  const offset = new ClipperLib.ClipperOffset(100, 0.001 * scale);
  offset.AddPaths(paths, ClipperLib.JoinType.jtMiter, ClipperLib.EndType.etClosedPolygon);
  const result = [];
  offset.Execute(result, -inset * scale);
  if (!result.length) throw new GeometryError('offset_collapse', `Inset ${inset} mm consumes ${part.id}.`);
  const loops = result.map((path, i) => {
    const points = path.map(p => ({ x: p.X / scale, y: p.Y / scale }));
    return { id: `${part.id}:display:${i}`, points, role: signedArea(points) > 0 ? 'perimeter' : 'hole', native: null, displayOnly: true };
  });
  const outer = loops.filter(l => l.role === 'perimeter');
  if (outer.length !== 1) throw new GeometryError('preview_topology', 'This inset splits the material. Exact topology review is required.');
  return { ...partFromNative(part, 'backing'), loops: [outer[0], ...loops.filter(l => l.role === 'hole')], rings: [outer[0].points, ...loops.filter(l => l.role === 'hole').map(l => l.points)], native: null, displayOnly: true, bounds: boundsOf(loops.flatMap(l => l.points)) };
}

function previewOffset(parts, inset, input, kind) {
  if (!parts.length) return [];
  const linear = p => input.source.contours.some(c => c.authority === 'linear' && p.id === `elem_${c.id}`);
  if (inset !== 0 && parts.some(linear)) return parts.flatMap(p => (linear(p) ? offsetLinearMaterial(p, inset).map(part => partFromNative(part, kind)) : previewOffset([p], inset, input, kind)));
  const request = requestFor(parts, inset, input);
  const candidate = evaluateNativeRequest(undefined, request);
  if (candidate.status === 'candidate') return candidate.parts.map(p => partFromNative(p, kind));
  return parts.flatMap(p => (input.source.contours.some(c => c.authority === 'linear' && p.id === `elem_${c.id}`) ? offsetLinearMaterial(p, inset).map(part => partFromNative(part, kind)) : [{ ...clipperOffset(p, inset), kind, name: `${kind} ${p.id}` }]));
}

function effective(input) {
  const s = input.settings;
  const legacy = input.mode === 'box' ? { glassOffset: 2, backingOffset: 2, chamferLength: s.chamferLength ?? 3, cornerTreatment: s.cornerTreatment, glassRelation: s.glassRelation } : s.profiles?.[s.activeProfile || 'P6'] || { glassOffset: 2, backingOffset: 2, chamferLength: 10 };
  const resolved = input.joint ? resolveProfile(input.joint) : null;
  const surfaces = resolved?.section?.surfaces || {};
  const backInset = input.joint ? surfaces['back.edge'] : Number(legacy.backingOffset ?? 2);
  const treatment = legacy.cornerTreatment?.kind === 'circular' || legacy.cornerTreatment?.kind === 'fillet' ? { kind: 'fillet', size: Number(legacy.cornerTreatment.radiusMm || 0) } : { kind: 'chamfer', size: Number(legacy.chamferLength || 0) };
  return { resolved, backInset, glassInset: Number(legacy.glassOffset ?? 2), treatment, relation: legacy.glassRelation || 'fixed-finished', origins: input.joint ? outputOrigins(input.joint) : [] };
}

function admitMachining(input, facts) {
  const s = input.settings, stock = s.materialThickness ?? 4, tool = s.glassRouterBitDiameter ?? (input.mode === 'box' ? 3 : 10);
  const unspecified = s.glassRouterLinkedToChamfer !== false && (s.glassRouterLinkedToChamfer === true || tool === 0) && facts.treatment.kind === 'chamfer' && facts.treatment.size === 0;
  if (!Number.isFinite(facts.glassInset) || facts.glassInset < 0 || !Number.isFinite(stock) || stock <= 0 || !Number.isFinite(tool) || (unspecified ? tool !== 0 : tool <= 0))
    throw new GeometryError('machining_intent', 'Invalid rebate width, front stock or Glass router intent. A zero router requires the linked zero-chamfer setting.');
  const backingTool = s.backingRouterBitDiameter ?? 3, depth = s.isCutDepthThrough === false ? s.cutDepth : 'Through';
  if (!Number.isFinite(backingTool) || backingTool <= 0 || (depth !== 'Through' && (!Number.isFinite(depth) || depth <= 0))) throw new GeometryError('machining_intent', 'Backing requires a positive router and a Through or positive manual cut depth.');
  if (s.glassMachining) validateGlassMachiningSettings(s.glassMachining);
  if (!Number.isFinite(facts.treatment.size) || facts.treatment.size < 0 || facts.treatment.size > 2000) throw new GeometryError('machining_intent', 'Corner treatment must be finite and within 0–2000 mm.');
}

function addEntries(parts, input, issues) {
  if (input.entries.length > 32) {
    issues.push(issue('entry_capacity', 'At most 32 cable holes can be active.'));
    return;
  }
  for (const entry of input.entries) {
    const center = entry.center || entry.position || entry;
    const diameter = Number(entry.diameterMm ?? entry.diameter ?? entry.diameterMM);
    const clearanceRaw = entry.clearanceMm ?? entry.clearance;
    const clearance = clearanceRaw === null || clearanceRaw === undefined ? NaN : Number(clearanceRaw);
    const id = entry.id || `entry-${parts.reduce((n, p) => n + p.bores.length, 0)}`;
    const requestedOwner = entry.componentId || entry.partId || entry.bodyId;
    const part = parts.find(p => p.id === requestedOwner || p.componentId === requestedOwner) || (!requestedOwner && parts.find(p => pointInPart(center, p)));
    if (!part || !(diameter > 0) || !(clearance >= 0) || !diskFitsPart(center, diameter / 2, part, clearance)) {
      issues.push(issue('entry_fit', `${id}: set a valid material owner, positive diameter and explicit clearance; the whole hole must fit.`, 'error', { ids: [id] }));
      continue;
    }
    const envelope = Number(entry.envelopeDiameterMm ?? entry.envelopeDiameter ?? diameter);
    if (Number.isFinite(envelope) && (envelope < diameter || !diskFitsPart(center, envelope / 2, part, clearance))) {
      issues.push(issue('entry_envelope', `${id}: the installation envelope does not fit the current Backing.`));
      continue;
    }
    if (part.bores.some(b => distance(b, center) < b.radius + diameter / 2 + clearance)) {
      issues.push(issue('entry_collision', `${id}: the cable opening overlaps another hole or attachment.`));
      continue;
    }
    part.bores.push({ id, x: center.x, y: center.y, radius: diameter / 2, diameter, clearance, layer: 'Cable_Entry_Holes', backingId: part.id });
  }
}

function addPoints(parts, layout, issues) {
  if (!layout) return;
  const points = layout.points || [], markSize = Number(layout.markSizeMm ?? layout.markSize ?? 10), half = markSize / 2;
  if (!(markSize > 0)) {
    issues.push(issue('marker_size', 'The centre mark size must be positive.'));
    return;
  }
  for (const p of points) {
    const owner = p.bodyId || p.partId || p.componentId;
    const part = parts.find(b => b.id === owner || b.componentId === owner) || (!owner && parts.length === 1 ? parts[0] : null);
    const a = { x: p.x - half, y: p.y }, b = { x: p.x + half, y: p.y }, c = { x: p.x, y: p.y - half }, d = { x: p.x, y: p.y + half };
    if (!part || !segmentFitsPart(a, b, part) || !segmentFitsPart(c, d, part)) {
      issues.push(issue('centre_mark_fit', `LED centre ${p.id}: the complete cross must fit the current Backing.`, 'error', { ids: [p.id] }));
      continue;
    }
    part.guides.push({ kind: 'line', a, b, layer: 'LED_CENTRES_NONCUT', pointId: p.id }, { kind: 'line', a: c, b: d, layer: 'LED_CENTRES_NONCUT', pointId: p.id });
  }
}

function finalize(input, data, facts, verified = false) {
  const issues = [...data.issues];
  const identities = legacyPipeline({ input, parts: data.parts, issues, drainage: data.drainage });
  for (const part of data.parts.backing)
    part.componentId = backingComponentId(
      identities,
      identities.backing.find(b => b.id === part.id),
    );
  const supports = buildSupports(input.supports, input.settings, data.parts.backing);
  issues.push(...supports.issues);
  for (const bore of supports.bores) data.parts.backing.find(p => p.id === bore.backingId)?.bores.push(clone(bore));
  addEntries(data.parts.backing, input, issues);
  data.parts.supports = supports.parts;
  data.parts.rearFrame = supports.parts;
  let entryModel = null;
  if (input.entries.length || input.settings.backingEntries?.enabled) {
    const geometry = legacyPipeline({ input, parts: data.parts, issues, supportIntent: supports.supportIntent, drainage: data.drainage });
    const state = {
      ...input.settings,
      manualRearFrameLines: input.supports,
      backingEntries: { enabled: true, holes: input.entries },
      lighting: input.settings.lighting || { enabled: false, modules: [], entries: [], source: { location: 'external', envelope: null } },
      sideDepth: input.settings.sideDepth ?? 100,
    };
    entryModel = deriveBackingEntries({ id: input.jobId || 'local', editors: { [input.mode]: state } }, input.mode, geometry);
    for (const finding of entryModel.issues) issues.push(issue(finding.code, `Cable entry ${finding.holeId || ''}: ${finding.code.replaceAll('-', ' ')}.`));
    if (!entryModel.confirmed) issues.push(issue('entry_confirmation', 'Confirm the cable openings on the current Backing before exporting physical cuts.'));
  }
  const drainageModel = deriveDrainageReview(input, legacyPipeline({ input, parts: data.parts, issues, supportIntent: supports.supportIntent, drainage: data.drainage }));
  for (const finding of drainageModel.issues) issues.push(issue('drainage_review', finding));
  if (!drainageModel.confirmed) issues.push(issue('drainage_confirmation', 'Confirm the authored drainage low points against the current installation direction and finished Backing.'));
  if (input.joint) issues.push(issue('joint_inspection_only', 'This saved construction profile is available for inspection. Its machining, forming and material process have not been qualified for cutting.', 'blocker'));
  if (input.settings.ledManufacturing || input.settings.ledEngraving?.enabled) {
    if (!verified) issues.push(issue('led_manufacturing_preview', 'Exact preparation resolves applied LED features and engraving against the finished Backing.', 'info'));
    else {
      const featureGeometry = legacyPipeline({ input, parts: data.parts, issues, supportIntent: supports.supportIntent, drainage: data.drainage });
      const features = resolveManufacturing(input, featureGeometry);
      issues.push(...features.issues);
      data.ledApertures = features.apertures;
      data.backingEngraving = features.engraving;
      for (const hole of features.apertures?.holes || []) {
        const owner = data.parts.backing.find(p => p.componentId === hole.componentId);
        if (!owner) {
          issues.push(issue('led_aperture_owner', 'An applied LED opening has no current Backing owner.'));
          continue;
        }
        owner.bores.push({
          ...hole,
          radius: hole.diameterMm / 2,
          diameter: hole.diameterMm,
          layer: apertureLayer(hole),
          feature: { id: hole.id, sourceId: hole.sourceId, componentId: hole.componentId, operation: hole.operation, face: hole.face, family: hole.family, recipeId: hole.recipeId, pointKey: hole.pointKey, requestDigest: features.apertures.requestDigest },
        });
      }
      for (const mark of features.engraving?.marks || []) {
        const owner = data.parts.backing.find(p => p.componentId === mark.componentId);
        owner?.guides.push({ kind: 'loop', points: mark.footprint, layer: 'LED_ENGRAVE', label: mark.label }, { kind: 'line', a: mark.tick[0], b: mark.tick[1], layer: 'LED_ENGRAVE' });
      }
    }
  }
  addPoints(data.parts.backing, input.pointLayout, issues);
  if (!data.parts.glass.length) issues.push(issue('empty_material', 'No active material parts are selected.'));
  const blockers = issues.filter(i => i.severity === 'error' || i.severity === 'blocker');
  const allParts = Object.entries(data.parts)
    .filter(([k]) => k !== 'rearFrame')
    .flatMap(([, v]) => v);
  return {
    ...data,
    input,
    source: input.source,
    bounds: input.source.bounds,
    supportIntent: supports.supportIntent || null,
    entryModel,
    drainageModel,
    resolvedProfile: facts.resolved,
    origins: facts.origins,
    issues,
    fingerprint: engineeringDigest(input),
    manufacturing: { allowed: verified && blockers.length === 0, verified, blockers },
    metrics: {
      glassParts: data.parts.glass.length,
      backingParts: data.parts.backing.length,
      supports: supports.parts.length,
      glassAreaMm2: data.parts.glass.reduce((n, p) => n + p.area, 0),
      backingAreaMm2: data.parts.backing.reduce((n, p) => n + p.area, 0),
      holeCount: allParts.reduce((n, p) => n + p.bores.length, 0),
    },
  };
}

export function legacyPipeline(model) {
  const backing = legacyElements(model.parts.backing), glassParts = legacyElements(model.parts.glass);
  for (const part of glassParts) part.sourceElementId = part.id;
  const sourceParts = nativeParts(previewClassify(activeContours(model.input.source))).map(p => partFromNative(p, 'source'));
  const elements = legacyElements(sourceParts);
  for (const element of backing)
    element.mountingHoles = model.parts.backing
      .find(p => p.id === element.id)
      .bores.filter(b => b.layer === 'Mounting_Holes')
      .map(({ x, y }) => ({ x, y }));
  if (backing[0] && model.parts.supports.length)
    backing[0].rearFrame = { id: 'authored-rear-frame', outerOutline: model.parts.supports.map(p => ({ points: p.rings[0] })), innerOutline: [], centerline: model.parts.supports.map(p => ({ points: [p.guides[0].a, p.guides[0].b] })), holes: model.supportIntent?.bores || [] };
  const sourceId = id => elements.filter(e => id === e.id || id.startsWith(e.id + '_piece_')).sort((a, b) => b.id.length - a.id.length)[0]?.id || id;
  for (const part of glassParts) part.sourceElementId = sourceId(part.id);
  return {
    document: { elements, diagnostics: model.issues || [] },
    backing,
    glassParts,
    glass: glassParts,
    glassMirrored: false,
    vinyl: legacyElements(model.parts.vinyl),
    lineage: backing.map(p => ({ layer: 'backing', elementId: p.id, sourceElementId: sourceId(p.id) })),
    drainage: model.drainage || null,
    diagnostics: model.issues || [],
  };
}

export function buildGeometry(project) {
  const input = geometryInput(project), facts = effective(input), issues = [];
  const contours = previewClassify(activeContours(input.source));
  const parts = nativeParts(contours);
  const data = { parts: { glass: parts.map(p => partFromNative(p, 'glass')), backing: [], vinyl: parts.map(p => partFromNative(p, 'vinyl')), supports: [] }, issues };
  try {
    data.vinylColors = coloredNativeParts(contours, input.vinylRegions).map(group => ({ color: group.color, parts: group.parts.map(p => partFromNative(p, 'vinyl')) }));
  } catch (error) {
    data.vinylColors = [];
    issues.push(issue(error.code || 'vinyl_ownership', error.message));
  }
  if (parts.length && (Number.isFinite(facts.backInset) || !input.joint)) {
    try {
      data.parts.backing = previewOffset(parts, facts.backInset ?? 0, input, 'backing');
    } catch (error) {
      issues.push(issue(error.code || 'backing_preview', error.message));
    }
  }
  if (input.joint) {
    if (!facts.resolved?.candidate) issues.push(issue('profile_unresolved', 'Complete the driving section dimensions to resolve all parts.'));
    for (const origin of facts.origins.filter(o => Number.isFinite(o.offset) && o.part === 'front' && o.code === 'C')) {
      // SLOT keeps exactly one plan guide; its two cutter walls remain in section.
      if (input.joint.recipe?.includes('SLOT') && origin.part === 'front' && origin.kind !== 'centre' && origin.code !== 'A') continue;
      if (origin.offset === 0) continue;
      try {
        const projected = previewOffset(parts, origin.offset, input, 'glass');
        for (const part of data.parts.glass) {
          const geometry = projected.find(p => p.id === part.id);
          for (const loop of geometry?.loops || []) part.guides.push({ kind: 'loop', points: loop.points, originId: origin.id, label: origin.code, layer: 'Profile_Reference_NONCUT', part: origin.part });
        }
      } catch {
        /* Missing projection is represented by the section's validity. */
      }
    }
  } else if (facts.glassInset > 0) {
    try {
      const shoulder = previewOffset(parts, facts.glassInset, input, 'glass');
      for (const part of data.parts.glass) {
        const inner = shoulder.find(p => p.id === part.id);
        part.operations.push({ kind: 'rebate', loops: inner?.loops || [], inset: facts.glassInset, depth: input.settings.glassMachining?.rebateDepthMm ?? 1, face: input.settings.glassMachining?.rebateFace || 'unresolved' });
      }
    } catch (error) {
      issues.push(issue('glass_shoulder', error.message));
    }
  }
  if (input.drainage.length) issues.push(issue('drainage_pending', 'Drainage subtraction will be resolved from the native Backing during exact review.', 'info'));
  return finalize(input, data, facts);
}

async function exactOffset(parts, inset, input, facts, loadKernel, label, applyTreatment = true, allowLinear = true) {
  if (!parts.length) return [];
  if (allowLinear && inset !== 0) {
    const linear = p => input.source.contours.some(c => c.authority === 'linear' && (p.id === `elem_${c.id}` || p.id.startsWith(`elem_${c.id}_piece_`))) && [p.outer, ...p.holes].every(b => contourKind(b.contour) === 'polyline');
    if (parts.some(linear)) {
      const derived = [];
      for (const part of parts) derived.push(...(linear(part) ? await exactOffset(offsetLinearMaterial(part, inset), 0, input, facts, loadKernel, label, applyTreatment, false) : await exactOffset([part], inset, input, facts, loadKernel, label, applyTreatment, false)));
      const proof = certifyMaterialTopology(derived, 200000);
      if (proof.status !== 'verified') throw new GeometryError('offset_topology', 'Combined offset fragments are unverified: ' + proof.reason);
      return derived;
    }
  }
  const eligible = p =>
    applyTreatment &&
    facts.treatment.size > 0 &&
    [p.outer, ...p.holes].some((b, i) => {
      if (hasNoAcuteNativeJoins(b.contour)) return false;
      try {
        return !hasNoEligibleAnalyticCorners(operationContour(b.contour), i > 0);
      } catch {
        return true;
      }
    });
  const treated = parts.filter(eligible), untouched = parts.filter(p => !eligible(p));
  if (treated.length && untouched.length) {
    const derived = [...(await exactOffset(treated, inset, input, facts, loadKernel, label, applyTreatment)), ...(await exactOffset(untouched, inset, input, facts, loadKernel, label, false))];
    const complete = parts.map(p => derived.find(d => d.id === p.id));
    const proof = certifyMaterialTopology(complete, 200000);
    if (proof.status !== 'verified') throw new GeometryError('offset_topology', 'Combined output topology is unverified: ' + proof.reason);
    return complete;
  }
  const needsTreatment = treated.length > 0;
  const treatment = needsTreatment ? facts.treatment : null;
  const request = requestFor(parts, inset, input, treatment, label);
  let kernel;
  if (treatment && inset !== 0) kernel = await loadKernel('analytic');
  else if (!treatment && inset !== 0 && parts.some(p => [p.outer, ...p.holes].some(b => b.contour.spans.some(s => ['spline', 'ellipse'].includes(s.curve.kind))))) kernel = await loadKernel('smooth');
  const reply = treatment ? evaluateAnalyticRequest(kernel, request) : evaluateNativeRequest(kernel, request);
  return verifyReply(request, reply);
}

/** Native producer and independent mathematical verifier, inside the bounded worker. */
export async function prepareGeometry(
  project,
  {
    loadKernel = async () => {
      throw new Error('The native kernel is not available.');
    },
    phase = () => {},
  } = {},
) {
  const input = geometryInput(project), facts = effective(input), issues = [];
  const contours = activeContours(input.source);
  if (!contours.length) return buildGeometry(project);
  if (contours.some(c => c.authority === 'unresolved-legacy')) throw new GeometryError('legacy_source_authority', 'This legacy import contains sampled contours without native source authority. Replace its DXF to prepare manufacturing geometry.');
  const sourceProof = certifyNativeSource(contours.map(c => ({ id: c.id, contour: c.native, ...(['perimeter', 'hole'].includes(c.role) ? { manualRole: c.role } : {}) })));
  if (sourceProof.status !== 'verified') throw new GeometryError('native_source', sourceProof.message);
  const factMap = new Map(sourceProof.contours.map(f => [f.id, f]));
  const classified = contours.map(c => ({ ...c, ...factMap.get(c.id) }));
  const sourceParts = nativeParts(classified);
  if (input.joint) {
    phase('finish');
    const result = buildGeometry(project);
    result.study = jointStudy(input);
    result.manufacturing.verified = true;
    result.inspectionVerified = true;
    return seal(result);
  }
  admitMachining(input, facts);
  phase('glass-through');
  const through = await exactOffset(sourceParts, 0, input, facts, loadKernel, 'glass-through');
  phase('backing');
  const backingNative = await exactOffset(sourceParts, facts.backInset, input, facts, loadKernel, 'backing');
  phase('vinyl');
  const vinylFacts = { ...facts, treatment: { kind: 'fillet', size: Number(input.settings.glassRouterBitDiameter ?? (input.mode === 'box' ? 3 : 10)) / 2 } };
  const vinylNative = await exactOffset(sourceParts, 0, input, vinylFacts, loadKernel, 'vinyl');
  const data = { parts: { glass: through.map(p => partFromNative(p, 'glass')), backing: backingNative.map(p => partFromNative(p, 'backing')), vinyl: vinylNative.map(p => partFromNative(p, 'vinyl')), supports: [] }, issues, sourceProof };
  data.vinylColors = coloredNativeParts(classified, input.vinylRegions).map(group => ({ color: group.color, parts: group.parts.map(p => partFromNative(p, 'vinyl')) }));
  if (facts.glassInset > 0) {
    phase('glass-shoulder');
    const stock = Number(input.settings.materialThickness ?? 4), depth = Number(input.settings.glassMachining?.rebateDepthMm ?? 1);
    if (!(depth > 0 && depth < stock)) throw new GeometryError('rebate_depth', 'The rebate depth must be positive and smaller than the front stock thickness.');
    const shoulderSource = facts.relation === 'pure-offset' ? through : sourceParts;
    const shoulder = await exactOffset(shoulderSource, facts.glassInset, input, facts, loadKernel, 'glass-shoulder', facts.relation !== 'pure-offset');
    for (const part of data.parts.glass)
      for (const fragment of shoulder.filter(p => p.id === part.id || p.id.startsWith(part.id + '_piece_')))
        part.operations.push({ kind: 'rebate', partId: fragment.id, loops: partFromNative(fragment, 'glass').loops, inset: facts.glassInset, depth, face: input.settings.glassMachining?.rebateFace || 'unresolved', stock });
  }
  if (input.drainage.length) {
    phase('drainage');
    if (input.drainage.length > 32) throw new GeometryError('drainage_capacity', 'At most 32 drainage cutouts are supported.');
    if (!Number.isFinite(input.drainageSettings?.installationDownDeg)) throw new GeometryError('drainage_installation', 'Set the physical installation-down direction for drainage.');
    const prePipeline = legacyPipeline({ input, parts: data.parts, issues }), preBacking = prePipeline.backing, pre = data.parts.backing.map(p => p.native);
    const componentIds = preBacking.map(e => backingComponentId(prePipeline, e));
    const cuts = input.drainage.map(c => {
      const i = componentIds.indexOf(c.preDrainageComponentId);
      if (i < 0) throw new GeometryError('drainage_target', 'A saved drainage target is missing; select its original Backing component.');
      return { ...c, preDrainageComponentId: pre[i].id };
    });
    const rectangles = cuts.filter(c => c.shape === 'rectangular-edge-notch');
    const circles = cuts.filter(c => c.shape === 'circular-edge-notch');
    if (rectangles.length + circles.length !== input.drainage.length) throw new GeometryError('drainage_shape', 'The drainage shape is unknown.');
    let result = rectangles.length ? subtractRectangularDrainage(pre, rectangles) : pre;
    if (circles.length) {
      const operations = circles.map(c => {
        const p = c.center || c.position || c;
        const radius = Number(c.diameterMm ?? c.diameter ?? input.drainageSettings.circularDiameterMm ?? input.drainageSettings.diameterMm) / 2;
        if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !(radius > 0)) throw new GeometryError('drainage_dimensions', 'Drainage requires a finite centre and positive diameter.');
        return { id: c.id, kind: 'subtract-disk', partId: c.preDrainageComponentId, center: [p.x, p.y], radiusMm: radius };
      });
      for (const p of result) if (!operations.some(o => o.partId === p.id)) operations.push({ id: `unchanged:${p.id}`, kind: 'material-offset', partId: p.id, insetMm: 0 });
      const request = requestFor(result, 0, input, null, 'drainage');
      request.operations = operations;
      request.ticket.operationPlanDigest = engineeringDigest(operations);
      result = verifyReply(request, evaluateNativeRequest(undefined, request));
    }
    data.parts.backing = result.map(p => partFromNative(p, 'backing'));
    const final = legacyElements(data.parts.backing);
    const identityMap = final.map((e, i) => {
      const owned = input.drainage.filter(c => c.preDrainageComponentId === componentIds[i]);
      return {
        preDrainageComponentId: componentIds[i],
        preElementId: preBacking[i].id,
        finalElementId: e.id,
        preGeometryDigest: backingContourDigest(preBacking[i]),
        finalGeometryDigest: backingContourDigest(e),
        proof: !owned.length ? 'unchanged' : owned.some(c => c.shape === 'circular-edge-notch') ? 'single-exterior-circle-subtraction' : 'single-exterior-span-splice',
        cutoutIds: owned.map(c => c.id),
      };
    });
    data.drainage = { valid: true, preBacking, identityMap, geometryDigest: engineeringDigest({ policy: 'exterior-rectangle-circle-union-studio-v1', identityMap, cutouts: input.drainage.map(({ confirmationDigest, ...c }) => c) }) };
  }
  phase('finish');
  return seal(finalize(input, data, facts, true));
}

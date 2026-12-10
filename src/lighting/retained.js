import { computeLighting } from './engine.js';
import { computeMetricDocument } from './metric/document.js';
import { resolveAdaptiveSettings } from './metric/adaptiveSettings.js';
import { metricProductSnapshot } from './metric/integration.js';
import { resolveDepthProduct } from './metric/profiles.js';
import { generationLimits } from './generationPolicy.js';
import { validateLightingIntent } from './validateIntent.js';
import { canonicalDomain } from './frame.js';
import { canonicalJSON, engineeringDigest } from './digest.js';
import { rectangle, fits, polygonsOverlap } from './geometry.js';
import { contains } from './pointLayout.js';
import { auditRetainedSnapshot } from './retainedAudit.js';
import { reconcile } from './reconcile.js';
import { autoWire as originalAutoWire, autoWireCurrent } from './autoWire/search.js';
import { verifyWireResult } from './autoWire/verify.js';
import { createUUID } from './uuid.js';
import { adaptLighting } from './adapter.js';
import { legacyPipeline } from '../geometry/core.js';
import { entryObstacleRing } from '../geometry/entries.js';
import { physicalModules, physicalRequest } from './physicalData.js';
import { WorkBudget } from './budget.js';
import { validateWireSettings } from './autoWire/settings.js';
import { prepareLedManufacturing, inspectLedManufacturing, canApplyLedManufacturing } from './manufacturing/ledFeatures.js';
import { derivePlacementCableEntries, deriveCableEntries } from './manufacturing/backingApertures.js';
import { preparePlacementRequest, calculatePlacement, acceptPreparedPlacement, validatePlacementReply, applyPlacementProposal } from './mapped/adapter.js';
export { autoWireCurrent, verifyWireResult };
export { createWireSettings, validateWireSettings } from './autoWire/settings.js';
export { createAdaptiveIntent, createMetricIntent, restoreLegacyLighting } from './metric/integration.js';
export { METRIC_PRODUCTS } from './metric/profiles.js';

export function projectLightingSnapshot(project, model) {
  const pipeline = legacyPipeline(model);
  const mode = project.activeMode;
  const editor = project.editors[mode];
  const entries = derivePlacementCableEntries(project, mode, pipeline);
  return adaptLighting(pipeline, editor.joint?.D ?? editor.sideDepth, editor.lighting.members, entries);
}
export const projectCableEntries = (project, model) => deriveCableEntries(project, project.activeMode, legacyPipeline(model));

const circularObstacle = bore => {
  const radius = (bore.r ?? bore.radius) / Math.cos(Math.PI / 32) + 0.01;
  return Array.from({ length: 32 }, (_, index) => ({ x: bore.x + radius * Math.cos((2 * Math.PI * index) / 32), y: bore.y + radius * Math.sin((2 * Math.PI * index) / 32) }));
};
const domainOf = part => canonicalDomain({ id: part.componentId ?? part.id, outer: part.rings[0], holes: part.rings.slice(1) });

/** All generated positions remain in the original, unmirrored Backing coordinate frame. */
export function lightingSnapshot(parts, { depthMm = 100, targets = [], members = [], snapshot } = {}) {
  if (snapshot) return structuredClone(snapshot);
  const domains = parts.map(part => ({ ...domainOf(part), obstacles: (part.bores ?? []).map(circularObstacle) })).sort((a, b) => a.id.localeCompare(b.id));
  const warnings = ['units-legacy-assumed-mm'];
  const targetAuthority = {};
  const receiving = domains.map(domain => {
    const matches = targets.filter(target => target.id === domain.id || target.sourceElementId === domain.id);
    targetAuthority[domain.id] = matches.length === 1 ? 'finished-visible-face' : 'backing-proxy';
    if (matches.length !== 1) warnings.push('visible-face-correspondence-unresolved:' + domain.id);
    return matches.length === 1 ? { ...domainOf(matches[0]), id: domain.id } : { id: domain.id, outer: domain.outer, holes: domain.holes };
  });
  return { domains, targets: receiving, cableDomains: structuredClone(domains), finishedMembers: structuredClone(members), nominalDepthMm: depthMm, unitBasis: 'legacy-assumed-mm', targetAuthority, warnings, frame: { origin: { x: 0, y: 0 }, angle: 0 } };
}

export function moduleFootprint(module, reserve = 0) {
  if (!module.product?.body) return [];
  return rectangle(module, module.product.body, reserve);
}

export function auditLighting(intent, parts, options = {}) {
  const snapshot = lightingSnapshot(parts, options);
  const result = auditRetainedSnapshot({ lighting: intent, sideDepth: options.depthMm ?? 100 }, snapshot);
  return { ...result, ok: result.audit === 'passed', power: result.result?.power ?? null };
}

/** Freeze the actual allocated poses/products after current geometry and retained-layout checks. */
export function prepareFeatureApplication(project, model) {
  const mode = project.activeMode, editor = project.editors[mode], pipeline = legacyPipeline(model);
  const snapshot = projectLightingSnapshot(project, model);
  const audit = auditLighting(editor.lighting, model.parts.backing, { snapshot, depthMm: editor.joint?.D ?? editor.sideDepth });
  if (!audit.ok) throw new Error('Apply-to-Backing requires a current valid layout: ' + audit.issues.join('; '));
  const next = structuredClone(project), candidate = next.editors[mode];
  if (candidate.lighting.enabled && !candidate.lighting.acceptedDigest) candidate.lighting.acceptedDigest = engineeringDigest({ intent: candidate.lighting, snapshot });
  const features = prepareLedManufacturing(next, mode, pipeline);
  const unchanged = features === candidate.ledManufacturing && candidate.ledEngraving.enabled === features.request.marks;
  candidate.ledManufacturing = features;
  candidate.ledEngraving = { ...candidate.ledEngraving, enabled: features.request.marks, faceConfirmed: unchanged ? candidate.ledEngraving.faceConfirmed : false };
  const inspection = inspectLedManufacturing(next, mode, pipeline);
  if (!canApplyLedManufacturing(next, mode) || !inspection.apertureCurrent || inspection.apertures?.validation !== 'complete' || !['current', 'suspended'].includes(inspection.status)) throw new Error('The prepared manufacturing operands do not match the current Backing.');
  return { lighting: candidate.lighting, ledManufacturing: candidate.ledManufacturing, ledEngraving: candidate.ledEngraving };
}

export function regenerationIntent(intent) {
  if (intent.metric || intent.distribution !== 'auto') throw Error('Only Classic automatic placement can be re-laid out; explicitly upgrade other historical layouts.');
  if (intent.excludedSeatKeys.length) throw Error('Historical exclusions remain protected; reset them explicitly before relayout.');
  const references = new Set(intent.strands.filter(s => s.locked || intent.connection === 'manual').flatMap(s => s.moduleIds));
  const modules = intent.modules.filter(m => m.pinned || references.has(m.id) || m.seatKey.startsWith('manual:'));
  return {
    ...structuredClone(intent),
    modules: structuredClone(modules),
    strands: structuredClone(intent.strands.filter(s => s.locked || intent.connection === 'manual')),
    tombstones: [...new Set([...intent.tombstones, ...intent.modules.filter(m => !modules.includes(m)).map(m => m.id)])],
    acceptedDigest: null,
  };
}

/** Promote only chosen candidate members; orphan anchors remain recoverable. */
export function retainEntryAnchors(intent, anchors, currentMembers) {
  const members = structuredClone(currentMembers.filter(m => !m.id.startsWith('candidate:'))), promoted = new Map();
  const entries = anchors.map(anchor => {
    let member = currentMembers.find(m => m.id === anchor.memberId);
    if (!member) return { ...anchor, orphaned: true };
    if (member.id.startsWith('candidate:')) {
      if (!promoted.has(member.id)) {
        const id = 'member-' + createUUID();
        promoted.set(member.id, { ...structuredClone(member), id, lineageRoot: id });
        members.push(promoted.get(member.id));
      }
      member = promoted.get(member.id);
      return { ...anchor, id: 'entry-' + createUUID(), memberId: member.id, lineageRoot: member.lineageRoot, orphaned: false };
    }
    return structuredClone(anchor);
  });
  return { ...intent, members, entries };
}

/** Calculation is a proposal. It never mutates current saved modules. */
export function calculateLighting(intent, parts, options = {}) {
  validateLightingIntent(intent);
  const snapshot = lightingSnapshot(parts, options);
  if (intent.metric?.version === 3) {
    const request = preparePlacementRequest(intent, snapshot, { action: options.regenerate ? 'whole' : 'calculate', consent: options.regenerate === true, extended: options.extended });
    let prepared;
    const reply = calculatePlacement(request, envelope => {
      prepared = acceptPreparedPlacement(request, envelope);
    });
    return validatePlacementReply(request, prepared, reply);
  }
  const limits = generationLimits(options.extended ? 'extended' : 'standard');
  limits.deadlineMs = Math.min(limits.deadlineMs, options.remainingMs ?? limits.deadlineMs);
  const candidate = options.regenerate ? regenerationIntent(intent) : structuredClone(intent);
  const result = candidate.metric ? computeMetricDocument(snapshot, candidate, limits.deadlineMs) : computeLighting({ snapshot, intent: candidate, operationCap: limits.operations, generationPolicy: options.extended ? 'extended' : 'standard' }, limits.deadlineMs);
  return { result, snapshot, candidate, inputDigest: engineeringDigest({ intent, snapshot }), count: result.seats.length, ok: result.status === 'draft' };
}

/** Stable IDs are allocated only after the user applies a current, independently audited proposal. */
export function applyLightingProposal(intent, proposal, parts, options = {}) {
  const snapshot = lightingSnapshot(parts, options);
  if (intent.metric?.version === 3 || proposal.request) return applyPlacementProposal(intent, snapshot, proposal);
  if (proposal.inputDigest !== engineeringDigest({ intent, snapshot })) throw new Error('The saved layout or backing changed. Calculate again.');
  if (proposal.result.status !== 'draft' || !proposal.result.seats.length) throw new Error('The proposal is incomplete and cannot be applied.');
  const candidate = structuredClone(proposal.candidate);
  if (candidate.metric) {
    const product = resolveDepthProduct(options.depthMm ?? 100, candidate.metric.catalogRevision);
    if (product.status !== 'selected') throw new Error('The effective module product is unresolved.');
    candidate.product = metricProductSnapshot(product.product);
  }
  const reconciled = reconcile(candidate, proposal.result.seats, proposal.result.strands, proposal.inputDigest);
  if (reconciled.issues.length) throw new Error(reconciled.issues.join('; '));
  const audit = auditLighting(reconciled.intent, parts, options);
  if (!audit.ok) throw new Error(audit.issues.join('; '));
  const next = retainEntryAnchors(
    reconciled.intent,
    proposal.result.entries.map(entry => entry.anchor),
    snapshot.finishedMembers,
  );
  validateLightingIntent(next);
  return next;
}

function assertManualEditing(intent) {
  if (!intent.enabled) throw Error('Enable LEDs before editing their layout.');
  if (intent.metric && intent.metric.version !== 3) throw Error('Historical metric modules require explicit adaptive upgrade.');
  if (intent.metric?.version === 3 && intent.strands.length) throw Error('Historical strands retained; explicit Auto replacement required.');
}
function assertClassicBody(intent, module, snapshot) {
  const body = module.product.body, domain = snapshot?.domains.find(d => d.id === module.componentId);
  if (!body || !domain) throw Error('Prepare current body and component geometry before editing.');
  if (!fits(module, body, domain, intent.reserveMm) || intent.modules.some(other => other.id !== module.id && other.componentId === module.componentId && other.product.body && polygonsOverlap(rectangle(module, body, intent.gapMm / 2), rectangle(other, other.product.body, intent.gapMm / 2))))
    throw Error('Full body conflicts with a boundary, hole or another module.');
}
/** Adaptive repair drafts stay editable; Classic retains its original full-body guard. */
export function editModule(intent, id, fields, snapshot) {
  assertManualEditing(intent);
  if (intent.metric?.version === 3 && Object.hasOwn(fields, 'product')) throw new Error('Use product settings to change the audited body.');
  const next = structuredClone(intent);
  const module = next.modules.find(module => module.id === id);
  if (!module) throw new Error('The selected LED module no longer exists.');
  for (const key of ['x', 'y', 'angle', 'pinned', 'product']) if (Object.hasOwn(fields, key)) module[key] = structuredClone(fields[key]);
  module.pinned = fields.pinned ?? true;
  if (!intent.metric) assertClassicBody(intent, module, snapshot);
  next.acceptedDigest = null;
  if (next.metric?.version === 3) next.metric.manualLayout = true;
  validateLightingIntent(next);
  return next;
}

export function addModule(intent, parts, point, product = intent.product, options = {}) {
  assertManualEditing(intent);
  if (intent.modules.length >= 2048) throw new Error('The module limit is 2048.');
  if (intent.metric?.version === 3 && intent.modules.some(module => canonicalJSON(module.product) !== canonicalJSON(product))) throw new Error('Manual module product differs from effective product; apply the declared product to existing positions first.');
  const part = parts.find(part => contains({ ...part, bores: (part.bores ?? []).map(bore => ({ ...bore, r: bore.r ?? bore.radius })) }, point));
  if (!part) throw new Error('Place a new module inside current Backing material.');
  const next = structuredClone(intent), id = 'led-' + createUUID();
  const labels = new Set(next.modules.map(module => module.label));
  for (let probe = 0; probe <= labels.size; probe++) {
    if (next.nextModuleId >= 1e9) next.nextModuleId = 1;
    if (!labels.has('M' + next.nextModuleId)) break;
    next.nextModuleId++;
  }
  const module = { id, label: 'M' + next.nextModuleId++, seatKey: 'manual:' + id, componentId: part.componentId ?? part.id, x: point.x, y: point.y, angle: point.angle ?? intent.angle ?? 0, rowAngle: point.angle ?? intent.angle ?? 0, product: structuredClone(product), pinned: true };
  if (!intent.metric) assertClassicBody(intent, module, lightingSnapshot(parts, options));
  next.modules.push(module);
  next.acceptedDigest = null;
  if (next.metric?.version === 3) next.metric.manualLayout = true;
  validateLightingIntent(next);
  return next;
}

export function deleteModule(intent, id) {
  assertManualEditing(intent);
  if (intent.strands.some(s => (s.locked || intent.connection === 'manual') && s.moduleIds.includes(id))) throw Error('Remove this module from its locked/manual strand first.');
  const next = structuredClone(intent);
  const module = next.modules.find(module => module.id === id);
  if (!module) return next;
  next.modules = next.modules.filter(module => module.id !== id);
  if (next.placementOrigins) next.placementOrigins.entries = next.placementOrigins.entries.filter(origin => origin.id !== id);
  next.tombstones = [...new Set([...next.tombstones, id])];
  next.excludedSeatKeys = [...new Set([...next.excludedSeatKeys, module.seatKey])];
  next.strands = next.strands.map(strand => ({ ...strand, moduleIds: strand.moduleIds.filter(value => value !== id) })).filter(strand => strand.moduleIds.length);
  next.acceptedDigest = null;
  if (next.metric?.version === 3) next.metric.manualLayout = true;
  return next;
}

export function createWireRequest(intent, parts, entry, limits = {}, options = {}) {
  if (!intent.enabled || !intent.modules.length) throw new Error('Enable LEDs and generate or add modules before Auto-wire.');
  const snapshot = lightingSnapshot(parts, options);
  const domains = structuredClone(options.wireDomains ?? snapshot.cableDomains);
  const modules = intent.modules.map(module => {
    if (!module.product.body) throw new Error('Module body dimensions are missing: ' + module.label);
    return { key: module.seatKey, componentId: module.componentId, x: module.x, y: module.y, angle: module.angle, rowAngle: module.rowAngle, body: { length: module.product.body.length, width: module.product.body.width } };
  });
  const converted = physicalModules(modules, intent);
  const physicalIssues = [...converted.issues, ...(options.physicalIssues ?? [])];
  let physical = options.physical ? structuredClone(options.physical) : null;
  if (intent.physicalData && !physical) {
    const { budget, lockedOrders, strandCount, ...input } = physicalRequest(intent.physicalData, converted.modules, domains, intent, new WorkBudget());
    const feedIds = options.feedIds ?? [];
    if (feedIds.length > 2 || new Set(feedIds).size !== feedIds.length) throw new Error('Choose at most two distinct rated feeds.');
    physical = { ...input, feeds: input.feeds.filter(feed => feedIds.includes(feed.id)) };
    if (feedIds.some(id => !input.feeds.some(feed => feed.id === id))) physicalIssues.push('Selected rated feed is unavailable.');
    if (!feedIds.length) physicalIssues.push('Choose the rated feed(s) connected to this entry.');
  }
  const adaptive = intent.metric?.version === 3 ? resolveAdaptiveSettings(intent.metric, options.depthMm ?? snapshot.nominalDepthMm) : null;
  if (adaptive?.status === 'needs-data') throw new Error(adaptive.issue);
  return {
    context: {
      jobId: options.jobId ?? 'current',
      mode: options.mode ?? 'letter',
      layoutRevision: engineeringDigest({ enabled: intent.enabled, modules: intent.modules, metric: intent.metric ?? null, reserveMm: intent.reserveMm, gapMm: intent.gapMm }),
      productRevision: engineeringDigest(intent.product),
      physicalRevision: engineeringDigest({ data: intent.physicalData, source: intent.source, feedIds: options.feedIds ?? [] }),
    },
    geometryRevision: engineeringDigest(snapshot.domains),
    source: structuredClone(intent.source),
    loads: intent.modules.map(module => ({
      id: module.seatKey,
      componentId: module.componentId,
      voltage: module.product.voltage,
      nominalW: module.product.nominalW,
      ratedW: (() => {
        const rated = converted.modules.find(value => value.id === module.seatKey);
        return rated ? rated.ratedCurrentA * rated.voltage : null;
      })(),
    })),
    entry: { id: entry.id ?? 'entry', componentId: entry.componentId ?? entry.partId, point: { x: entry.x, y: entry.y }, revision: entry.revision ?? engineeringDigest(entry), apertureRadiusMm: entry.radius ?? (entry.diameterMm == null ? 0 : entry.diameterMm / 2) },
    modules,
    domains,
    bodyDomains: snapshot.domains,
    placement: { edgeMm: adaptive?.status === 'selected' ? adaptive.edgeMm : intent.reserveMm, gapMm: adaptive?.status === 'selected' ? adaptive.gapMm : intent.gapMm, policy: adaptive?.status === 'selected' ? 'adaptive' : 'legacy' },
    limits: { maxLinkMm: null, maxStrandMm: null, maxModulesPerStrand: null, authority: null, ...limits },
    externalLinks: structuredClone(options.externalLinks ?? []),
    physical,
    physicalIssues,
  };
}

/** Original selected-aperture rule: cables may leave the chosen hole, LED bodies may never occupy it. */
export function createProjectWireRequest(project, model, entryId, limits = {}, options = {}) {
  const mode = project.activeMode, editor = project.editors[mode], intent = editor.lighting;
  const pipeline = legacyPipeline(model), entries = deriveCableEntries(project, mode, pipeline);
  const explicit = entryId?.kind === 'point' ? entryId : null;
  const selectedId = typeof entryId === 'string' ? entryId : entryId?.kind === 'hole' ? entryId.id : null;
  const hole = entries.holes.find(hole => hole.id === selectedId);
  if (!explicit && (!entries.enabled || !hole || entries.issues.some(issue => issue.holeId === selectedId && !issue.code.startsWith('needs-') && !issue.code.includes('confirmation')))) throw new Error('Selected wiring entry hole is invalid or unavailable.');
  const entry = explicit ? { id: 'explicit-point', componentId: explicit.componentId, ...explicit.point, revision: engineeringDigest(explicit), radius: 0 } : { ...hole, id: 'hole:' + hole.id, revision: entries.digest };
  const depthMm = editor.joint?.D ?? editor.sideDepth;
  const snapshot = adaptLighting(pipeline, depthMm, intent.members, entries);
  const base = adaptLighting(pipeline, depthMm, intent.members);
  const wireDomains = snapshot.domains.map(domain => ({ ...domain, obstacles: [...(base.domains.find(value => value.id === domain.id)?.obstacles ?? []), ...entries.holes.filter(value => value.componentId === domain.id && value.id !== selectedId).map(entryObstacleRing)] }));
  const byId = new Map(intent.modules.map(module => [module.id, module]));
  const settings = editor.installation?.autoWire;
  const externalLinks =
    settings?.externalLinks.map(link => {
      const from = link.fromModuleId === null ? null : byId.get(link.fromModuleId), to = byId.get(link.toModuleId);
      if ((link.fromModuleId !== null && !from) || !to) throw new Error('External jumper has a missing LED.');
      return { from: from?.seatKey ?? null, to: to.seatKey, points: [from ? { x: from.x, y: from.y } : { x: entry.x, y: entry.y }, ...link.waypoints, { x: to.x, y: to.y }], authority: link.authority };
    }) ?? [];
  return createWireRequest(intent, model.parts.backing, entry, limits, {
    ...options,
    depthMm,
    jobId: project.id,
    mode,
    snapshot,
    wireDomains,
    feedIds: options.feedIds ?? settings?.feedIds ?? [],
    externalLinks: options.externalLinks ?? externalLinks,
    physicalIssues: hole && (hole.installationUnknown || !entries.confirmed) ? ['needs-approved-entry-installation-data'] : [],
  });
}

export function autoWire(request) {
  const result = originalAutoWire(request);
  if (['complete-unverified', 'supplied-data-feasible'].includes(result.status)) verifyWireResult(request, result);
  return result;
}

/** Persist reference polylines only; worker acceptance and rated physical claims never enter the portable job. */
export function retainWireReference(settings, request, result) {
  if (!autoWireCurrent(result, request)) throw new Error('Wiring inputs changed. Calculate the wire reference again.');
  verifyWireResult(request, result);
  const saved = { inputDigest: result.inputDigest, strands: result.strands.map(strand => ({ ...(strand.sourceApproach ? { sourceApproach: structuredClone(strand.sourceApproach) } : {}), moduleKeys: [...strand.moduleKeys], paths: structuredClone(strand.paths), lengthMm: strand.lengthMm })) };
  const next = { ...settings, saved };
  validateWireSettings(next);
  return next;
}

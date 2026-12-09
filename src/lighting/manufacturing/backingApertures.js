// Original Valofab manufacturing contracts and predicates; current geometry is injected.

import { backingComponentId, backingContourDigest } from '../../geometry/identity.js';
import { canonicalJSON } from '../digest.js';

import { buildProductionGeometry } from './requiredPipeline.js';
import { deriveBackingEntries } from '../../geometry/entries.js';
import { engineeringDigest } from '../digest.js';
import { inspectLedManufacturing } from './ledFeatures.js';

function requested(request, enabled) {
  return !!request && ((enabled && (request.mounting || request.cable)) || (request.cable && request.cableRequests?.some(r => r.kind === 'existing-manual-hole' || r.activity === 'independent')));
}

/** Shared read-only physical inventory. Conflict ghosts never become active cuts. */
export function deriveBackingApertures(document, mode, pipeline, budget) {
  const p = pipeline ?? buildProductionGeometry(document, mode);
  const e = document.editors[mode];
  const manual = deriveBackingEntries(document, mode, p);
  const inspection = inspectLedManufacturing(document, mode, p, budget);
  const generated = inspection.apertures;
  const physicalRequested = requested(e.ledManufacturing?.request, e.lighting.enabled) || requested(e.ledManufacturing?.applied?.request, e.lighting.enabled);
  const current = inspection.apertureCurrent;
  const findings = generated?.findings ?? [];
  const candidates = current && generated?.validation === 'complete' ? generated.holes : [];
  const blockedIds = new Set(), blockedSources = new Set(), blockedFamilies = new Set();
  for (const finding of candidates.length ? findings : []) {
    budget?.tick();
    if (finding.holeId) blockedIds.add(finding.holeId);
    blockedSources.add(`${finding.family}/${finding.sourceId}`);
    if (finding.sourceId === 'backing') blockedFamilies.add(finding.family);
  }
  const holes = candidates.filter(hole => {
    budget?.tick();
    return (hole.activity === 'independent' || inspection.status === 'current') && !blockedIds.has(hole.id) && !blockedSources.has(`${hole.family}/${hole.sourceId}`) && !blockedFamilies.has(hole.family);
  });
  const ready = !physicalRequested || (current && generated?.validation === 'complete' && !findings.length && generated.references.every(reference => reference.ready && reference.confirmed) && (!holes.length || e.ledEngraving.faceConfirmed) && (!e.lighting.enabled || !!e.lighting.acceptedDigest));
  return { manual, generated, current, ready, holes, findings, physicalRequested, digest: engineeringDigest({ policy: 'backing-aperture-inventory-v1', manual: manual.digest, generated: generated?.digest ?? null, current, holes }) };
}

/** Frozen writer operands. Permission remains with the current native delivery owner. */
export function deliveryLedApertures(document, mode, inventory) {
  if (inventory.physicalRequested && !inventory.ready) throw Error('Selected backing apertures need current Apply, supplied facts and INNER-face confirmation');
  if (!inventory.holes.length) return undefined;
  const payload = { policy: 'backing-led-apertures-v1', face: 'inner-mounting', units: 'mm', requestDigest: engineeringDigest(document.editors[mode].ledManufacturing.applied.request), holes: inventory.holes };
  return { ...payload, digest: engineeringDigest(payload) };
}

/** Placement/wiring consume cable openings only; mounts keep their typed attachment allowance. */
export function deriveCableEntries(document, mode, pipeline, budget) {
  if (!document.editors[mode].ledManufacturing?.applied) return deriveBackingEntries(document, mode, pipeline);
  const inventory = deriveBackingApertures(document, mode, pipeline, budget);
  const generated = inventory.holes.filter(hole => hole.purpose === 'cable');
  if (!generated.length) return inventory.manual;
  const holes = [...inventory.manual.holes, ...generated];
  const issues = [...inventory.manual.issues];
  if (holes.length > 32) issues.push({ holeId: null, code: 'entry-hole-count-exceeds-32' });
  const ids = new Set();
  for (const hole of holes) {
    if (ids.has(hole.id)) issues.push({ holeId: hole.id, code: 'duplicate-entry-id' });
    ids.add(hole.id);
  }
  return { enabled: true, face: 'inner-mounting', holes, issues, digest: engineeringDigest({ policy: 'combined-cable-entries-v1', digest: inventory.digest }), confirmed: inventory.manual.confirmed && !issues.length && document.editors[mode].ledEngraving.faceConfirmed && inventory.current };
}

/** Ordinary layout edits do not erase frozen applied openings. Staleness remains
 * a manufacturing finding; it is not permission to omit a physical keepout. */
export function derivePlacementCableEntries(document, mode, pipeline) {
  const manual = deriveBackingEntries(document, mode, pipeline);
  const authored = document.editors[mode].backingEntries;
  const targets = pipeline.backing.map(part => ({ componentId: backingComponentId(pipeline, part), contourDigest: backingContourDigest(part) }));
  // Saved authoring drafts are valid project data, not a COMPLETE obstacle list.
  // Clearance/collision findings and missing confirmation do not erase numeric
  // keepouts. Reject omissions, duplicate identity and unresolved target ownership.
  if (
    manual.enabled &&
    (manual.holes.length !== authored?.holes.length ||
      new Set(manual.holes.map(h => h.id)).size !== manual.holes.length ||
      manual.holes.some(h => !h.id || targets.filter(t => t.componentId === h.componentId).length !== 1) ||
      manual.issues.some(issue => ['entry-hole-count-exceeds-32', 'add-explicit-entry-hole', 'entry-validation-budget-or-uncertainty', 'entry-input-identity-invalid', 'select-backing-component'].includes(issue.code)))
  )
    throw Error('Saved backing opening inventory is incomplete or ambiguous; review geometry before positioning.');
  const applied = document.editors[mode].ledManufacturing?.applied;
  if (!applied?.request.cable) return manual;
  const inspection = inspectLedManufacturing(document, mode, pipeline);
  if (inspection.apertureCurrent) return deriveCableEntries(document, mode, pipeline);
  const generated = inspection.apertures;
  if (canonicalJSON(applied.targets) !== canonicalJSON(targets) || !generated || generated.validation !== 'complete' || generated.findings.length) throw Error('Saved backing openings need geometry review before positioning; no saved opening was omitted.');
  const holes = [...manual.holes, ...generated.holes.filter(h => h.purpose === 'cable')];
  if (holes.length > 32 || new Set(holes.map(h => h.id)).size !== holes.length) throw Error('Saved backing opening inventory is ambiguous or exceeds placement capacity.');
  return { ...manual, enabled: manual.enabled || holes.length > 0, holes, confirmed: false, digest: engineeringDigest({ policy: 'placement-retained-backing-openings-v1', manual: manual.digest, targets, holes, status: inspection.status }) };
}

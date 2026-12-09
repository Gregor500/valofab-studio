import { deriveBackingApertures, deliveryLedApertures, deriveCableEntries } from '../lighting/manufacturing/backingApertures.js';
import { adaptLighting } from '../lighting/adapter.js';
import { auditRetainedSnapshot } from '../lighting/retainedAudit.js';
import { buildBackingEngraving } from '../lighting/engraving.js';
import { engineeringDigest } from './digest.js';

/** Current, typed physical operands; saved requests and ghosts do not become cuts. */
export function resolveManufacturing(input, pipeline) {
  const editor = input.settings;
  const document = { id: input.jobId || 'local', unitBasis: input.unitBasis, engineVersion: input.engineVersion, activeMode: input.mode, editors: { [input.mode]: editor } };
  const issues = [], result = { issues, apertures: null, engraving: null };
  const problem = (code, message) => issues.push({ code, message, severity: 'error' });
  if (editor.ledManufacturing) {
    try {
      const inventory = deriveBackingApertures(document, input.mode, pipeline);
      if (inventory.physicalRequested && !inventory.ready) problem('led_apertures', 'Selected LED mounting or cable openings need current Apply, complete dimensions and INNER-face confirmation.');
      else result.apertures = deliveryLedApertures(document, input.mode, inventory) || null;
      if (inventory.physicalRequested) for (const finding of inventory.findings) problem('led_aperture_' + finding.code, `${finding.sourceId}: ${finding.reason || finding.code}.`);
    } catch (error) {
      problem('led_apertures', error.message);
    }
  }
  if (editor.ledEngraving?.enabled) {
    try {
      const entries = deriveCableEntries(document, input.mode, pipeline);
      const snapshot = adaptLighting(pipeline, editor.joint?.D ?? editor.sideDepth, editor.lighting.members, entries);
      const audit = auditRetainedSnapshot(editor, snapshot);
      if (audit.audit !== 'passed' || !audit.result) throw Error(audit.issues.join('; ') || 'The retained LED layout audit is incomplete.');
      const engraving = buildBackingEngraving(document, input.mode, audit, engineeringDigest(input), pipeline);
      if (engraving.status !== 'ready') throw Error(engraving.reasons.join('; '));
      result.engraving = engraving.model;
    } catch (error) {
      problem('led_engraving', error.message);
    }
  }
  return result;
}

export const apertureLayer = hole => (hole.family === 'cable' ? 'Cable_Entry_Holes' : hole.operation === 'drill-through' ? 'LED_MOUNT_DRILL' : 'LED_MOUNT_CUT');

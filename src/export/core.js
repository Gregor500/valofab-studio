import { productionDxf, inspectionDxf, verifyProductionFile } from './dxf.js';
import { makeZip } from './zip.js';
import { hashBytes } from '../geometry/digest.js';
import { requirePreparedGeometry } from '../geometry/core.js';
const encoder = new TextEncoder();
const nameSafe = value =>
  String(value || 'Valofab')
    .replace(/[^\p{L}\p{N}_. -]/gu, '_')
    .slice(0, 100);
const csv = value => '"' + String(value ?? '').replaceAll('"', '""') + '"';

export function makePacket(model, { scope = 'production', project = null } = {}) {
  if (!['production', 'inspection'].includes(scope)) throw Error('Unknown packet scope.');
  requirePreparedGeometry(model, project);
  const files = [], reports = [], name = nameSafe(model.input.name);
  const textFile = (name, text, mime = 'text/plain') => files.push({ name, bytes: encoder.encode(text), mime });
  if (scope === 'production') {
    if (!model.manufacturing.verified || !model.manufacturing.allowed) throw new Error(model.manufacturing.blockers.map(b => b.message).join('\n') || 'Exact manufacturing review is incomplete.');
    let used = model.sourceProof?.work || 0;
    for (const family of ['glass', 'backing', 'vinyl', 'supports']) {
      if (!model.parts[family].length) continue;
      const candidate = productionDxf(model, family), report = verifyProductionFile(candidate, used);
      used = report.workUsed;
      reports.push(report);
      files.push({ name: `${name}_${family}.dxf`, bytes: candidate.bytes, mime: 'application/dxf' });
    }
    for (const [i, group] of (model.vinylColors || []).entries()) {
      const candidate = productionDxf(model, 'vinyl', group), report = verifyProductionFile(candidate, used);
      used = report.workUsed;
      reports.push(report);
      files.push({ name: `${name}_vinyl-color-${i + 1}-${group.color.slice(1)}.dxf`, bytes: candidate.bytes, mime: 'application/dxf' });
    }
  } else {
    if (model.input.joint && !model.inspectionVerified) throw new Error('The bounded joint inspection study was not verified.');
    let used = 0;
    for (const intent of model.study || []) {
      const { bytes, proof } = inspectionDxf(model, intent, used);
      used = proof.workUsed;
      reports.push(proof);
      files.push({ name: `${intent.id}_NONCUT.dxf`, bytes, mime: 'application/dxf' });
    }
    if (!reports.length) throw Error('The complete joint inspection inventory is missing.');
  }
  const rows = [['Part', 'Family', 'Quantity', 'Area mm2', 'Width mm', 'Height mm', 'Holes', 'Scope']];
  if (scope === 'inspection') for (const intent of model.study) rows.push([intent.id, 'joint-study', 'REFERENCE', '', '', '', '', 'NONCUT: nominal region, not stock or process approval']);
  else for (const family of ['glass', 'backing', 'vinyl', 'supports']) for (const part of model.parts[family]) rows.push([part.id, family, 1, part.area, part.bounds.width, part.bounds.height, part.bores.length, scope]);
  textFile(`${name}_parts.csv`, rows.map(r => r.map(csv).join(',')).join('\n'), 'text/csv');
  textFile(
    `${name}_shop-notes.md`,
    `# ${name}\n\nScope: ${scope === 'production' ? 'Verified current geometry and final DXF bytes' : 'NONCUT inspection only'}.\n\nAll lengths are in millimetres. ${scope === 'inspection' ? 'Nominal joint regions preserve source X and use CAD Y-up. Each DXF carries its stock/Z notes. No mounts, supports, LEDs or other job features are approved by this study.' : 'Glass is mirrored about the global X origin for output. Backing and Vinyl retain source X; model Y is converted to CAD Y once.'}\n\nThe Backing perimeter is the bending reference. A separate developed side strip, tooling compensation or CNC pocket-clearing program is not supplied.\n\nLED_CENTRES_NONCUT crosses and RearFrame_Centerline are references and must be excluded from cutting.\n\n${model.issues.map(i => `- ${i.message}`).join('\n')}\n\n## Section origins\n\n${model.origins.map(o => `- ${o.code}: ${o.label}; ${o.formula}; ${o.offset ?? 'unresolved'} mm`).join('\n')}\n`,
    'text/markdown',
  );
  if (project?.format === 'lightbox-project-core') textFile(`${name}.valofab.json`, JSON.stringify(project, null, 2), 'application/json');
  if (model.input.source.originalText !== null && typeof model.input.source.originalText === 'string') textFile(`source_${nameSafe(model.input.source.filename || 'drawing.dxf')}`, model.input.source.originalText, 'application/dxf');
  const manifest = {
    format: 'valofab-delivery-v1',
    scope,
    createdAt: new Date().toISOString(),
    inputDigest: model.fingerprint,
    files: files.map(f => ({ name: f.name, bytes: f.bytes.length, sha256: hashBytes(f.bytes) })),
    verification: reports,
    source: model.input.source.originalDigest || model.input.source.id,
  };
  textFile('manifest.json', JSON.stringify(manifest, null, 2), 'application/json');
  const zip = makeZip(files);
  return { files, manifest, zip, geometry: model, name: `${name}_${scope}.zip` };
}

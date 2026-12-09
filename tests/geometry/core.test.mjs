import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { prepareGeometry, buildGeometry, createBoxSource, parseDxf, nativeFromPoints, legacyPipeline, paintFaces } from '../../src/geometry/index.js';
import { productionDxf, verifyProductionFile, writeDxf, circleEntity } from '../../src/export/dxf.js';
import { makePacket } from '../../src/export/core.js';
import { hashBytes } from '../../src/geometry/digest.js';
import { backingComponentId } from '../../src/geometry/identity.js';
import { makeZip, verifyZip } from '../../src/export/zip.js';
import { createProject } from '../../src/project/index.js';
import { calculateLighting, applyLightingProposal, projectLightingSnapshot, prepareFeatureApplication } from '../../src/lighting/index.js';
import { engineeringDigest } from '../../src/lighting/digest.js';

const decoder = new TextDecoder();
const encoder = new TextEncoder();
const defaults = JSON.parse(await readFile(new URL('../../src/project/defaultCore.json', import.meta.url), 'utf8'));
const box = () => ({ ...structuredClone(defaults), activeMode: 'box' });
const kernels = new Map();
function appliedManufacturingFixture() {
  const project = createProject({ mode: 'box' }), editor = project.editors.box;
  editor.lighting.enabled = true;
  const model = buildGeometry(project), options = { snapshot: projectLightingSnapshot(project, model), depthMm: 100 };
  editor.lighting = applyLightingProposal(editor.lighting, calculateLighting(editor.lighting, model.parts.backing, options), model.parts.backing, options);
  const recipe = { id: 'drawing-1', version: '1', productKey: engineeringDigest(editor.lighting.product), authority: { kind: 'operator-supplied', source: 'Test mechanical drawing' }, method: 'mechanical', datum: 'module-centre-x-length-y-width', points: [{ key: 'centre', x: 0, y: 0, diameterMm: 2, installationDiameterMm: 2, interfaceDiameterMm: 3, edgeClearanceMm: 1, minWallMm: 1, peerClearanceMm: 0, operation: 'drill-through' }] };
  editor.ledManufacturing = { version: 1, request: { marks: true, mounting: true, cable: false, mountingRecipes: [recipe] }, applied: null };
  editor.ledEngraving.enabled = true;
  Object.assign(editor, prepareFeatureApplication(project, model));
  editor.ledEngraving.faceConfirmed = true;
  return { project, editor };
}
async function loadVendor(kind) {
  if (!kernels.has(kind)) kernels.set(kind, (async () => {
    const bytes = await readFile(new URL(`../../src/geometry/vendor/${kind}.wasm`, import.meta.url));
    const expected = kind === 'smooth' ? '669ae02a9cb08ef854c3ace6d9c49e1fa8bfd355dcc1409e4c95751fcd271e40' : 'e81d5c9c99d36eca319d3388d83ec53935875ebb81e16a6c53c97ca0e79f6fc3';
    assert.equal(hashBytes(bytes), expected);
    const factory = (await import(`../../src/geometry/vendor/${kind}.js`)).default;
    const compiled = await WebAssembly.compile(bytes);
    return factory({ instantiateWasm(imports, receive) { const instance = new WebAssembly.Instance(compiled, imports); receive(instance); return instance.exports; } });
  })());
  return kernels.get(kind);
}
const circle = (id, x, y, radius, role = 'perimeter') => ({ id, role, native: { kind: 'native-curves-v1', coordinates: 'editor-y-down-mm', closed: true, spans: [{ id: `${id}:source`, sourceHandle: null, sourceType: 'CIRCLE', sourceNormal: [0, 0, 1], curve: { kind: 'circle', center: { x, y }, radius }, interval: [0, 2 * Math.PI], reversed: false, fidelity: 'source-exact', operations: [] }] } });
function letter(source) { return { mode: 'letter', name: 'Curve check', source, settings: { profiles: { P6: { glassOffset: 2, backingOffset: 2, chamferLength: 0 } }, activeProfile: 'P6', glassRouterBitDiameter: 0 } }; }

test('ordinary Box uses exact 2 mm backing inset and independent final-byte verification', async () => {
  const project = box(), model = await prepareGeometry(project);
  assert.equal(model.manufacturing.allowed, true);
  assert.deepEqual(model.parts.backing[0].bounds, { x: 2, y: 2, width: 496, height: 296, minX: 2, minY: 2, maxX: 498, maxY: 298 });
  for (const family of ['glass', 'backing', 'vinyl']) {
    const file = productionDxf(model, family), report = verifyProductionFile(file);
    assert.equal(report.sha256, hashBytes(file.bytes));
    assert.ok(report.bytes > 0);
  }
});

test('source units, retained original and clean core11 borders survive DXF import', () => {
  const bytes = writeDxf([circleEntity({ x: 10, y: 20 }, 5, 'Art', false)]);
  const text = decoder.decode(bytes).replace('$INSUNITS\n70\n4\n', '$INSUNITS\n70\n1\n');
  const parsed = parseDxf(text, { filename: 'inch.dxf' });
  assert.equal(parsed.units.scaleToMm, 25.4);
  assert.equal(parsed.contours[0].native.spans[0].curve.radius, 127);
  assert.equal(parsed.originalText, text);
  assert.equal(parsed.borders[0].points, undefined);
  assert.equal(parsed.borders[0].kind, undefined);
  assert.throws(() => parseDxf(text.replace('$INSUNITS\n70\n1\n', '$INSUNITS\n70\n0\n')), { code: 'dxf_units_required' });
  assert.throws(() => parseDxf(text.replace('$INSUNITS\n70\n1\n', '$INSUNITS\n70\n9\n')), { code: 'dxf_units_unsupported' });
});

test('unsupported entities require deliberate omission acknowledgement', () => {
  const text = decoder.decode(writeDxf([circleEntity({ x: 0, y: 0 }, 50, 'Art')], ['A text annotation']));
  assert.throws(() => parseDxf(text), { code: 'dxf_omissions_confirmation' });
  const result = parseDxf(text, { acknowledgeOmissions: true });
  assert.equal(result.omissions.TEXT, 1);
  assert.equal(result.omissionAcknowledged, true);
});

test('native circular hole ownership shrinks outer and enlarges counter', async () => {
  const model = await prepareGeometry(letter({ contours: [circle('outer', 100, 50, 50), circle('counter', 100, 50, 10, 'hole')] }));
  assert.equal(model.parts.backing.length, 1);
  const contours = model.parts.backing[0].loops;
  assert.equal(contours[0].native.spans[0].curve.radius, 48);
  assert.equal(contours[1].native.spans[0].curve.radius, 12);
  verifyProductionFile(productionDxf(model, 'backing'));
});

test('invalid open, self-crossing and collapsed sources cannot become cutting output', async () => {
  const crossing = nativeFromPoints([{ x: 0, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }, { x: 100, y: 0 }]);
  await assert.rejects(prepareGeometry(letter({ contours: [{ id: 'cross', native: crossing }] })));
  const small = letter({ contours: [circle('small', 0, 0, 1)] });
  await assert.rejects(prepareGeometry(small));
  const model = buildGeometry(box());
  assert.equal(model.manufacturing.verified, false);
  assert.throws(() => makePacket(model));
});

test('through/trimmed crossing yields three finite supports and seven shared bores', async () => {
  const project = box();
  project.editors.box.manualRearFrameLines = [
    { start: { x: 10, y: 150 }, end: { x: 490, y: 150 }, trimRole: 'through' },
    { start: { x: 250, y: 10 }, end: { x: 250, y: 290 }, trimRole: 'trimmed' },
  ];
  const model = await prepareGeometry(project);
  assert.equal(model.parts.supports.length, 3);
  assert.equal(model.parts.supports.reduce((n, p) => n + p.bores.length, 0), 7);
  assert.equal(model.parts.backing[0].bores.length, 7);
  const supports = model.parts.supports.flatMap((p) => p.bores).map(({ x, y }) => `${x},${y}`).sort();
  assert.deepEqual(model.parts.backing[0].bores.map(({ x, y }) => `${x},${y}`).sort(), supports);
  verifyProductionFile(productionDxf(model, 'supports'));
  verifyProductionFile(productionDxf(model, 'backing'));
});

test('same-role crossing is refused by the original finite support verifier', async () => {
  const project = box();
  project.editors.box.manualRearFrameLines = [
    { start: { x: 10, y: 150 }, end: { x: 490, y: 150 }, trimRole: 'through' },
    { start: { x: 250, y: 10 }, end: { x: 250, y: 290 }, trimRole: 'through' },
  ];
  const model = await prepareGeometry(project);
  assert.throws(() => verifyProductionFile(productionDxf(model, 'supports')));
});

test('a complete LED cross must fit, and final bytes cannot be modified', async () => {
  const project = box();
  project.editors.box.pointLayout = { markSizeMm: 10, points: [{ id: 'p1', partId: 'elem_box_perimeter', x: 250, y: 150 }] };
  const model = await prepareGeometry(project), candidate = productionDxf(model, 'backing');
  verifyProductionFile(candidate);
  const altered = decoder.decode(candidate.bytes).replace('LED_CENTRES_NONCUT', 'CUT_LED');
  assert.throws(() => verifyProductionFile({ ...candidate, bytes: encoder.encode(altered) }));
  project.editors.box.pointLayout.points[0].x = 3;
  const invalid = await prepareGeometry(project);
  assert.ok(invalid.manufacturing.blockers.some((x) => x.code === 'centre_mark_fit'));
});

test('entry review is current and multipart auxiliary holes retain exact output order', async () => {
  const project = structuredClone(defaults);
  project.editors.letter.borders = [circle('one', 0, 0, 60), circle('two', 180, 0, 60)];
  const state = project.editors.letter;
  state.backingEntries = { enabled: true, holes: ['elem_one', 'elem_two'].map((componentId, i) => ({ id: `cable-${i}`, componentId, x: i * 180, y: 0, diameterMm: 10, clearanceMm: 2, installationDiameterMm: null, installationUnknown: true, confirmationDigest: null })) };
  const unconfirmed = await prepareGeometry(project);
  assert.deepEqual(unconfirmed.entryModel.issues, []);
  assert.equal(unconfirmed.manufacturing.allowed, false);
  for (const hole of state.backingEntries.holes) hole.confirmationDigest = unconfirmed.entryModel.digest;
  const confirmed = await prepareGeometry(project);
  assert.equal(confirmed.entryModel.confirmed, true);
  verifyProductionFile(productionDxf(confirmed, 'backing'));
  state.backingEntries.holes[0].diameterMm = 12;
  assert.equal((await prepareGeometry(project)).entryModel.confirmed, false);
  state.backingEntries.holes = [];
  assert.ok((await prepareGeometry(project)).entryModel.issues.some((i) => i.code === 'add-explicit-entry-hole'));
});

test('circular edge subtraction remains native and confirmation invalidates after installation change', async () => {
  const project = box(), state = project.editors.box;
  state.backingDrainage = { enabled: true, installationDownDeg: 90, circularDiameterMm: 10, cutouts: [{ id: 'drain', preDrainageComponentId: 'elem_box_perimeter', shape: 'circular-edge-notch', x: 250, y: 298, angleDeg: null, widthMm: null, depthMm: null, confirmationDigest: null }] };
  const pending = await prepareGeometry(project);
  assert.equal(pending.drainageModel.confirmed, false);
  assert.ok(pending.parts.backing[0].loops[0].native.spans.some((s) => ['circle', 'arc'].includes(s.curve.kind)));
  state.backingDrainage.cutouts[0].confirmationDigest = pending.drainageModel.digest;
  const confirmed = await prepareGeometry(project);
  assert.equal(confirmed.drainageModel.confirmed, true);
  const pipeline = legacyPipeline(confirmed);
  assert.equal(backingComponentId(pipeline, pipeline.backing[0]), 'elem_box_perimeter');
  verifyProductionFile(productionDxf(confirmed, 'backing'));
  state.backingDrainage.installationDownDeg = 0;
  assert.equal((await prepareGeometry(project)).drainageModel.confirmed, false);
});

test('legacy rectangular notch preserves a straight-span splice and rejects invalid contact', async () => {
  const project = box(), state = project.editors.box;
  state.backingDrainage = { enabled: true, installationDownDeg: 90, cutouts: [{ id: 'rect', preDrainageComponentId: 'elem_box_perimeter', shape: 'rectangular-edge-notch', x: 250, y: 298, angleDeg: 180, widthMm: 20, depthMm: 10, confirmationDigest: null }] };
  const model = await prepareGeometry(project);
  assert.equal(model.drainage.identityMap[0].proof, 'single-exterior-span-splice');
  assert.ok(Math.abs(model.parts.backing[0].area - (496 * 296 - 200)) < 1e-6);
  verifyProductionFile(productionDxf(model, 'backing'));
  state.backingDrainage.cutouts[0].x = 498;
  await assert.rejects(prepareGeometry(project));
});

test('manifest hashes and stored ZIP members exactly match direct files', async () => {
  const packet = makePacket(await prepareGeometry(box()));
  for (const row of packet.manifest.files) {
    const file = packet.files.find((f) => f.name === row.name);
    assert.equal(row.sha256, hashBytes(file.bytes));
    assert.equal(row.bytes, file.bytes.length);
  }
  const view = new DataView(packet.zip.buffer, packet.zip.byteOffset, packet.zip.byteLength);
  let at = 0, count = 0;
  while (view.getUint32(at, true) === 0x04034b50) {
    const size = view.getUint32(at + 18, true), length = view.getUint16(at + 26, true), extra = view.getUint16(at + 28, true);
    const name = decoder.decode(packet.zip.subarray(at + 30, at + 30 + length));
    const start = at + 30 + length + extra;
    assert.deepEqual(packet.zip.slice(start, start + size), packet.files.find((f) => f.name === name).bytes);
    count++; at = start + size;
  }
  assert.equal(count, packet.files.length);
});

test('equal-color nested faces cancel one shared cut and stale fills are refused', async () => {
  const source = { contours: [circle('outer', 0, 0, 60), circle('inner', 0, 0, 25)] };
  const targets = paintFaces(source);
  assert.equal(targets.length, 2);
  assert.equal(targets[0].holes[0].id, 'inner');
  const project = { ...letter(source), vinylRegions: [{ color: '#FF0000', elements: targets }] };
  const model = await prepareGeometry(project);
  assert.equal(model.vinylColors.length, 1);
  assert.equal(model.vinylColors[0].parts.length, 1);
  assert.equal(model.vinylColors[0].parts[0].loops.length, 1);
  assert.equal(makePacket(model).files.filter((f) => f.name.includes('vinyl-color')).length, 1);
  project.vinylRegions = [{ color: '#FF0000', elements: [targets[0]] }, { color: '#0000FF', elements: [targets[1]] }];
  const different = await prepareGeometry(project);
  assert.equal(different.vinylColors[0].parts[0].loops.length, 2);
  assert.equal(makePacket(different).files.filter((f) => f.name.includes('vinyl-color')).length, 2);
  project.source.contours[1].native.spans[0].curve.radius = 26;
  await assert.rejects(prepareGeometry(project), { code: 'vinyl_ownership' });
});

test('editable linear source retains every offset fragment and original component hashes', async () => {
  const project = structuredClone(defaults), state = project.editors.letter;
  state.profiles.P6.chamferLength = 0;
  state.glassRouterBitDiameter = 0;
  const hole = state.borders.find((b) => b.id === 'H0');
  hole.polygon.points = Array.from({ length: 16 }, (_, i) => ({ x: 150 + 15 * Math.cos(i * Math.PI / 8), y: 75 + 73.5 * Math.sin(i * Math.PI / 8) }));
  hole.loop = { segments: [{ type: 'line', points: [...hole.polygon.points, hole.polygon.points[0]] }] };
  const model = await prepareGeometry(project), preview = buildGeometry(project);
  assert.deepEqual(model.parts.backing.map((p) => p.id), ['elem_R0_piece_0', 'elem_R0_piece_1']);
  assert.deepEqual(model.parts.backing.map((p) => p.componentId), ['elem_R0:piece:7b8f3f015a98c8e569ec', 'elem_R0:piece:f38a85e638dd81d82f8b']);
  assert.deepEqual(preview.parts.backing.map((p) => p.componentId), model.parts.backing.map((p) => p.componentId));
  for (const part of model.parts.backing) assert.ok(Math.abs(part.area - 19616.788693359398) < 1e-8);
  assert.equal(model.parts.glass[0].operations.length, 2);
  assert.ok(makePacket(model).manifest.verification.every((r) => r.positionBoundMm === 0));
  state.isImported = true;
  await assert.rejects(prepareGeometry(project), { code: 'legacy_source_authority' });
});

test('mixed native concave polygon and full circle preserve separate analytic backends', async () => {
  const native = nativeFromPoints([{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 50, y: 40 }, { x: 80, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }], 'notch');
  const input = letter({ contours: [{ id: 'notch', native, role: 'perimeter' }, circle('separate', 200, 50, 30)] });
  input.settings.profiles.P6.chamferLength = 5;
  input.settings.glassRouterBitDiameter = 4;
  const model = await prepareGeometry(input, { loadKernel: loadVendor });
  assert.equal(model.parts.backing.length, 2);
  assert.equal(model.parts.backing[1].loops[0].native.spans[0].curve.radius, 28);
  assert.ok(model.parts.vinyl[0].loops[0].native.spans.some((s) => s.curve.kind === 'arc' || s.curve.kind === 'polyline' && s.curve.vertices.some((v) => v.bulge !== 0)));
  for (const family of ['glass', 'backing', 'vinyl']) verifyProductionFile(productionDxf(model, family));
});

test('full native ellipse and bulged semicircles retain curved offset output', async () => {
  const ellipse = circle('ellipse', 0, 0, 50);
  ellipse.native.spans[0].curve = { kind: 'ellipse', center: { x: 0, y: 0 }, major: { x: 80, y: 0 }, ratio: 0.5, normal: 1, domain: [0, 2 * Math.PI] };
  const model = await prepareGeometry(letter({ contours: [ellipse] }), { loadKernel: loadVendor });
  assert.equal(model.parts.backing[0].loops[0].native.spans[0].curve.kind, 'spline');
  verifyProductionFile(productionDxf(model, 'backing'));
  const bulged = nativeFromPoints([{ x: -50, y: 0 }, { x: 50, y: 0 }], 'bulged');
  bulged.spans[0].curve.vertices.forEach((v) => { v.bulge = 1; });
  const arcs = await prepareGeometry(letter({ contours: [{ id: 'bulged', native: bulged, role: 'perimeter' }] }));
  assert.equal(arcs.parts.backing[0].loops[0].native.spans.length, 2);
  assert.ok(arcs.parts.backing[0].loops[0].native.spans.every((s) => s.curve.kind === 'arc' && s.curve.radius === 48));
  verifyProductionFile(productionDxf(arcs, 'backing'));
});

test('completed ZIP rejects payload, central-directory, traversal and capacity changes', () => {
  const files = [{ name: 'one.txt', bytes: encoder.encode('physical output') }];
  const zip = makeZip(files);
  assert.equal(verifyZip(zip, files).verified, true);
  const payload = zip.slice(); payload[37] ^= 1;
  assert.throws(() => verifyZip(payload, files));
  const directory = zip.slice(); directory[directory.length - 6] ^= 1;
  assert.throws(() => verifyZip(directory, files));
  assert.throws(() => makeZip([{ name: '../escape', bytes: new Uint8Array() }]));
  assert.throws(() => makeZip(Array.from({ length: 101 }, (_, i) => ({ name: `${i}.txt`, bytes: new Uint8Array() }))));
});

test('pinned real WASM preserves a rational NURBS circle through exact offset and delivery', async () => {
  const w = Math.SQRT1_2;
  const curve = { kind: 'spline', degree: 2, flags: 5, fit: [], startTangent: null, endTangent: null, tolerances: [null, null, null], controls: [{ x: 50, y: 0 }, { x: 50, y: 50 }, { x: 0, y: 50 }, { x: -50, y: 50 }, { x: -50, y: 0 }, { x: -50, y: -50 }, { x: 0, y: -50 }, { x: 50, y: -50 }, { x: 50, y: 0 }], weights: [1, w, 1, w, 1, w, 1, w, 1], knots: [0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 4], domain: [0, 4] };
  const record = circle('nurbs', 0, 0, 50);
  record.native.spans[0].curve = curve;
  record.native.spans[0].interval = [0, 4];
  record.native.spans[0].sourceType = 'SPLINE';
  const model = await prepareGeometry(letter({ contours: [record] }), { loadKernel: loadVendor });
  assert.equal(model.parts.backing[0].loops[0].native.spans[0].curve.kind, 'spline');
  for (const family of ['glass', 'backing', 'vinyl']) verifyProductionFile(productionDxf(model, family));
});

test('applied mounting and INNER engraving retain typed feature identity through final DXF bytes', async () => {
  const { project, editor } = appliedManufacturingFixture();
  const model = await prepareGeometry(project), count = editor.lighting.modules.length;
  assert.equal(model.manufacturing.allowed, true);
  assert.equal(model.ledApertures.holes.length, count);
  assert.equal(model.backingEngraving.marks.length, count);
  assert.deepEqual(prepareFeatureApplication(project, model).ledManufacturing, editor.ledManufacturing);
  const file = productionDxf(model, 'backing'), report = verifyProductionFile(file);
  assert.equal(report.auxiliaryEntities, count * 4);
  assert.equal(report.auxiliaryInventory.filter((r) => r.layer === 'LED_MOUNT_DRILL').length, count);
  assert.equal(report.auxiliaryInventory.filter((r) => r.layer === 'LED_ENGRAVE').length, count * 3);
  assert.ok(report.auxiliaryInventory.every((r) => r.feature.componentId === model.parts.backing[0].componentId));
  assert.throws(() => verifyProductionFile({ ...file, bytes: encoder.encode(decoder.decode(file.bytes).replace('8\nLED_MOUNT_DRILL\n', '8\nLED_MOUNT_CUT\n')) }));
  assert.throws(() => verifyProductionFile({ ...file, bytes: encoder.encode(decoder.decode(file.bytes).replace('1\nM1\n', '1\nM999\n')) }));
  const packet = makePacket(model, { project });
  assert.ok(packet.files.some((f) => f.name.endsWith('_backing.dxf')));
  editor.ledEngraving.faceConfirmed = false;
  assert.equal((await prepareGeometry(project)).manufacturing.allowed, false);
  editor.ledEngraving.faceConfirmed = true;
  editor.lighting.modules[0].x += 1;
  const stale = await prepareGeometry(project);
  assert.equal(stale.manufacturing.allowed, false);
  assert.ok(stale.manufacturing.blockers.some((b) => b.code.startsWith('led_')));
});

test('independent typed cable aperture remains physical with lighting disabled and rejects incomplete installation facts', async () => {
  const project = createProject({ mode: 'box' }), editor = project.editors.box, preview = buildGeometry(project);
  editor.ledManufacturing = { version: 1, request: { marks: false, mounting: false, cable: true, cableRequests: [{ id: 'power', kind: 'backing-point', componentId: preview.parts.backing[0].componentId, face: 'inner-mounting', x: 100, y: 100, diameterMm: 10, clearanceMm: 2, installationDiameterMm: 14, installationUnknown: false, activity: 'independent' }] }, applied: null };
  Object.assign(editor, prepareFeatureApplication(project, preview));
  editor.ledEngraving.faceConfirmed = true;
  const model = await prepareGeometry(project);
  assert.equal(model.manufacturing.allowed, true);
  assert.equal(model.parts.backing[0].bores[0].radius, 5);
  const report = verifyProductionFile(productionDxf(model, 'backing'));
  assert.equal(report.auxiliaryEntities, 1);
  assert.equal(report.auxiliaryInventory[0].layer, 'Cable_Entry_Holes');
  assert.equal(report.auxiliaryInventory[0].feature.sourceId, 'power');
  editor.ledManufacturing.request.cableRequests[0].installationDiameterMm = null;
  assert.equal((await prepareGeometry(project)).manufacturing.allowed, false);
});

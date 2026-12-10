import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateCentres, buildWireGuide, checkCentreFit, createPointLayout,
  validatePointLayout, moveCentre, nearestCentreDistances, centreEntities,
  createLightingIntent, calculateLighting, applyLightingProposal, editModule,
  createWireRequest, autoWire, auditLighting, verifyWireResult, createAdaptiveIntent,
  createProjectWireRequest, projectLightingSnapshot,
} from '../../src/lighting/index.js';
import { inside, distanceSegment } from '../../src/lighting/geometry.js';
import { createProject } from '../../src/project/index.js';
import { buildGeometry } from '../../src/geometry/core.js';

const rectangle = (x, y, w, h) => [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];
const part = (id, x, y, w, h, holes = [], bores = []) => ({ id, rings: [rectangle(x, y, w, h), ...holes], bores });
const layout = points => ({ version: 1, pitchMm: 50, guide: false, points });

test('source generator panel and annulus numerical witnesses', () => {
  const panel = part('panel', 3, 7, 300, 200);
  const points = generateCentres([panel], 50);
  assert.equal(points.length, 24);
  for (const point of points) {
    const nearest = Math.min(...points.filter(p => p !== point).map(p => Math.hypot(p.x - point.x, p.y - point.y)));
    assert.ok(nearest >= 40 && nearest <= 60, `nearest ${nearest}`);
  }
  const ring = part('ring', 0, 0, 340, 260, [rectangle(75, 70, 190, 120)]);
  const marks = generateCentres([ring], 50);
  assert.ok(marks.length >= 16);
  for (const point of marks) {
    assert.ok(inside(point, ring.rings[0]) && !inside(point, ring.rings[1]));
    for (const boundary of ring.rings) for (let index = 0; index < boundary.length; index++) {
      assert.ok(distanceSegment(point, boundary[index], boundary[(index + 1) % boundary.length]) >= 24);
    }
    const nearest = Math.min(...marks.filter(p => p !== point).map(p => Math.hypot(p.x - point.x, p.y - point.y)));
    assert.ok(nearest >= 39);
  }
});

test('source narrow-strip witness keeps midline and capacity refusal', () => {
  const strip = part('strip', 21, -3, 480, 14);
  for (const pitch of [50, 80]) {
    const points = generateCentres([strip], pitch);
    assert.ok(points.length >= Math.floor(480 / pitch) - 1);
    assert.ok(points.every(p => Math.abs(p.y - 4) <= 0.6));
  }
  assert.throws(() => generateCentres([strip], 0), /positive spacing/);
  assert.throws(() => generateCentres([strip], 1e-9), /reference layout limit/);
});

test('ring, bore and original radius alias remain clear', () => {
  const ring = part('r', 40, -5, 180, 60, [rectangle(50, 5, 160, 40)], [{ x: 120, y: 0, radius: 8 }]);
  const points = generateCentres([ring], 20);
  assert.ok(points.length > 14);
  assert.ok(points.some(p => p.y < 5) && points.some(p => p.y > 45));
  assert.ok(points.every(p => Math.hypot(p.x - 120, p.y) > 8));
});

test('guide refuses bore shortcut and never branches', () => {
  const strip = part('r', 0, 0, 100, 10, [], [{ x: 50, y: 5, radius: 5 }]);
  const points = [{ id: 'a', partId: 'r', x: 5, y: 5 }, { id: 'b', partId: 'r', x: 95, y: 5 }];
  const blocked = buildWireGuide([strip], points);
  assert.equal(blocked.breaks, 1);
  assert.deepEqual(blocked.runs, []);
  const plus = [{ x: 50, y: 50 }, { x: 20, y: 50 }, { x: 80, y: 50 }, { x: 50, y: 20 }, { x: 50, y: 80 }].map((p, index) => ({ ...p, id: String(index), partId: 'p' }));
  const result = buildWireGuide([part('p', 0, 0, 100, 100)], plus);
  assert.equal(result.runs.length, 1);
  assert.equal(result.breaks, 0);
  assert.equal(new Set(result.runs[0].points.filter(p => p.id).map(p => p.id)).size, 5);
});

test('whole cross fits, saved invalid centre survives and move retains owner', () => {
  const parts = [part('p', 0, 0, 100, 60), part('q', 150, 0, 100, 60)];
  const saved = layout([{ id: 'a', partId: 'p', x: 3, y: 30 }]);
  const result = checkCentreFit(parts, saved);
  assert.equal(result.ok, false);
  assert.equal(result.issues[0].repairKind, 'led-centre');
  assert.equal(saved.points.length, 1);
  assert.throws(() => moveCentre(saved, parts, 'a', { x: 160, y: 30 }), /original backing part/);
  const moved = moveCentre(saved, parts, 'a', { x: 20, y: 30 });
  assert.equal(checkCentreFit(parts, moved).ok, true);
});

test('strict centre schema and precise glyph output', () => {
  const point = { id: 'a', partId: 'p', x: 12, y: 20 };
  const value = { ...layout([point]), markSizeMm: 12.5 };
  validatePointLayout(value);
  assert.throws(() => validatePointLayout({ ...value, points: [point, point] }), /Invalid LED/);
  assert.throws(() => validatePointLayout({ ...value, extra: 1 }), /Invalid LED/);
  assert.throws(() => validatePointLayout({ ...value, markSizeMm: Infinity }), /Invalid LED/);
  const entities = centreEntities(value);
  assert.equal(entities.length, 2);
  assert.equal(entities[0].start.x, 5.75);
  assert.equal(entities[0].end.x, 18.25);
  assert.equal(entities[0].start.y, -20);
  assert.equal(centreEntities(value, { standalone: true })[0].type, 'POINT');
});

test('third neighbour threshold uses true distance and owner', () => {
  const centre = { id: 'c', partId: 'p', x: 0, y: 0 };
  const points = [centre, { id: 'a', partId: 'p', x: 8, y: 0 }, { id: 'b', partId: 'p', x: 0, y: 8 }, { id: 'd', partId: 'p', x: 18, y: 0 }];
  assert.equal(nearestCentreDistances(centre, points).length, 3);
  points[3].x = 18.001;
  assert.equal(nearestCentreDistances(centre, points).length, 2);
});

test('original legacy automatic proposal is separate from Apply; stale proposal rejected', () => {
  const parts = [part('p', 0, 0, 300, 200)];
  const intent = createLightingIntent();
  intent.enabled = true;
  const proposal = calculateLighting(intent, parts, { depthMm: 100 });
  assert.equal(proposal.result.status, 'draft');
  assert.ok(proposal.count > 0);
  assert.equal(intent.modules.length, 0);
  assert.equal(proposal.result.power.status, 'needs-data');
  const accepted = applyLightingProposal(intent, proposal, parts, { depthMm: 100 });
  assert.equal(accepted.modules.length, proposal.count);
  assert.equal(auditLighting(accepted, parts, { depthMm: 100 }).ok, true);
  assert.throws(() => applyLightingProposal({ ...intent, gapMm: 9 }, proposal, parts, { depthMm: 100 }), /changed/);
  assert.throws(() => editModule(accepted, accepted.modules[0].id, { x: -40 }, proposal.snapshot), /body.*conflict/i);
  assert.ok(accepted.modules[0].x > 0);
  assert.equal(auditLighting(accepted, parts, { depthMm: 100 }).ok, true);
});

test('mapped adaptive solver and practical replay preserve explicit placement ownership', () => {
  const parts = [part('p', 0, 0, 500, 300)];
  const intent = createAdaptiveIntent(100);
  intent.enabled = true;
  const proposal = calculateLighting(intent, parts, { depthMm: 100 });
  assert.equal(proposal.result.status, 'draft');
  assert.equal(proposal.practical.physical, 'passed');
  assert.ok(proposal.count > 0);
  const applied = applyLightingProposal(intent, proposal, parts, { depthMm: 100 });
  const module = applied.modules[0];
  const edited = editModule(applied, module.id, { x: module.x + 0.1 });
  const replay = calculateLighting(edited, parts, { depthMm: 100 });
  const retained = replay.result.seats.find(seat => seat.key === module.seatKey);
  assert.equal(retained.x, module.x + 0.1);
  const repairDraft = editModule(applied, module.id, { x: -40 });
  assert.equal(repairDraft.modules[0].x, -40);
  assert.equal(repairDraft.acceptedDigest, null);
  assert.equal(auditLighting(repairDraft, parts, { depthMm: 100 }).ok, false);
});

test('one/two-strand source wiring is NONCUT and independent replay detects tamper', () => {
  const intent = createLightingIntent();
  intent.enabled = true;
  intent.modules = [40, 80, 120].map((x, index) => ({ id: 'm' + index, label: 'M' + index, seatKey: 's' + index, componentId: 'p', x, y: 50, angle: 0, rowAngle: 0, pinned: false, product: structuredClone(intent.product) }));
  const parts = [part('p', 0, 0, 160, 100)];
  const request = createWireRequest(intent, parts, { id: 'entry', partId: 'p', x: 10, y: 50 }, { maxLinkMm: 80, maxStrandMm: 400, maxModulesPerStrand: 3, authority: 'operator-supplied' });
  const result = autoWire(request);
  assert.equal(result.status, 'complete-unverified');
  assert.equal(result.purpose, 'NONCUT');
  assert.equal(result.strands.length, 1);
  assert.deepEqual(result.unassigned, []);
  assert.equal(result.strands[0].lengthMm, 110);
  assert.equal(intent.modules[0].x, 40);
  const tampered = structuredClone(result);
  tampered.strands[0].paths[0][0].x = -10;
  assert.throws(() => verifyWireResult(request, tampered));
  const changed = structuredClone(request);
  changed.limits.maxLinkMm = 1;
  const incomplete = autoWire(changed);
  assert.notEqual(incomplete.status, 'complete-unverified');
});

test('finished Glass receiving target remains in the same unmirrored frame as Backing', () => {
  const project = createProject({mode:'box'}), model = buildGeometry(project);
  const snapshot = projectLightingSnapshot(project, model);
  assert.equal(Object.values(snapshot.targetAuthority)[0], 'finished-visible-face');
  assert.equal(Math.min(...snapshot.targets[0].outer.map(point => point.x)), 0);
  assert.equal(Math.max(...snapshot.targets[0].outer.map(point => point.x)), 500);
});

test('selected cable aperture is exempt only from wire routing, never from LED bodies', () => {
  const project = createProject({mode:'box'}), editor = project.editors.box;
  const owner = buildGeometry(project).parts.backing[0].id;
  editor.lighting.enabled = true;
  editor.lighting.modules = [40,80,120].map((x,index)=>({id:'m'+index,label:'M'+index,seatKey:'s'+index,componentId:owner,x,y:150,angle:0,rowAngle:0,pinned:false,product:structuredClone(editor.lighting.product)}));
  editor.backingEntries = {enabled:true,holes:[10,460].map((x,index)=>({id:'entry-'+index,componentId:owner,x,y:150,diameterMm:4,clearanceMm:1,installationDiameterMm:6,installationUnknown:false,confirmationDigest:null}))};
  const model = buildGeometry(project);
  const request = createProjectWireRequest(project,model,'entry-0',{maxLinkMm:80,maxStrandMm:400,maxModulesPerStrand:3,authority:'fixture'});
  assert.equal(request.bodyDomains[0].obstacles.length,2);
  assert.equal(request.domains[0].obstacles.length,1);
  assert.equal(request.entry.apertureRadiusMm,2);
  assert.equal(request.loads.every(load=>load.ratedW===null),true);
  assert.ok(request.physicalIssues.includes('needs-approved-entry-installation-data'));
  const proposal = autoWire(request);
  assert.equal(proposal.status,'complete-unverified');
  assert.equal(proposal.strands.length,1);
  assert.equal(proposal.strands[0].lengthMm,110);
  const collision = structuredClone(request);
  collision.modules[0].x=16;
  assert.equal(autoWire(collision).status,'invalid');
});

test('matching supplied physical ratings survive request construction; unmatched remain unknown', () => {
  const intent = createLightingIntent(); intent.enabled=true;
  intent.modules=[{id:'m',label:'M1',seatKey:'seat',componentId:'p',x:50,y:50,angle:0,rowAngle:0,pinned:false,product:structuredClone(intent.product)}];
  const port=(x)=>({point:{x,y:0},outward:{x:Math.sign(x),y:0},straightExitMm:0,connector:'fixture',currentA:1,z:0,polarity:'paired-plus-return',authority:'fixture'});
  intent.physicalData={productPorts:[{productId:intent.product.id,productVersion:intent.product.version,body:structuredClone(intent.product.body),voltage:12,ratedW:.65,input:port(-13.5),output:port(13.5),authority:'fixture'}],distribution:null,feeds:[],stock:[],cableRadiusMm:1,bendRadiusMm:2,layers:[]};
  const args=[intent,[part('p',0,0,100,100)],{id:'e',partId:'p',x:10,y:50}];
  const known=createWireRequest(...args);
  assert.equal(known.loads[0].ratedW,.65);
  assert.equal(known.physical.modules.length,1);
  assert.equal(known.source.permissibleW,null);
  intent.physicalData.productPorts[0].productVersion='different';
  const unknown=createWireRequest(...args);
  assert.equal(unknown.loads[0].ratedW,null);
  assert.equal(unknown.physical.modules.length,0);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { createProject, validateProject } from '../../src/project/index.js';
import { starterJoint } from '../../src/profile/index.js';
import { prepareGeometry, geometryInput } from '../../src/geometry/core.js';
import { parseDxf, readGroups } from '../../src/geometry/dxf.js';
import { engineeringDigest } from '../../src/geometry/digest.js';
import { writeDxf, circleEntity } from '../../src/export/dxf.js';
import { makePacket } from '../../src/export/core.js';
import { runNativeTask, isVerifiedGeometry, resetNativePreparation } from '../../src/geometry/native-client.js';
import { requestDigest } from '../../src/geometry/native-protocol.js';

const text = new TextDecoder().decode(writeDxf([circleEntity({ x: 100, y: 100 }, 50, 'Artwork')]));
const insertEntity = entity => text.replace('0\nENDSEC\n0\nSECTION\n2\nOBJECTS', entity + '0\nENDSEC\n0\nSECTION\n2\nOBJECTS');
let send, intercept = value => value, onTerminate = () => {};
globalThis.self = { postMessage: value => send(intercept(value)) };
await import('../../src/geometry/native-worker.js');
const workerHandler = self.onmessage;
globalThis.document = { baseURI: 'https://app.test/' };
globalThis.Worker = class {
  terminated = false;
  postMessage(data) {
    send = value => queueMicrotask(() => { if (!this.terminated) this.onmessage?.({ data: value }); });
    queueMicrotask(() => workerHandler({ data }));
  }
  terminate() { this.terminated = true; onTerminate(); }
};

test('unitless chooser inspection accepts a supplied unit string through the real worker adapter', async () => {
  const result = await runNativeTask('inspect-import', { text: text.replace('$INSUNITS\n70\n4\n', '$INSUNITS\n70\n0\n'), options: { units: 'mm' } });
  assert.equal(result.units.basis, 'user-selected');
  assert.equal(result.units.unit, 'mm');
});

for (const type of ['VERTEX', 'SEQEND']) test(`orphan ${type} cannot disappear from the accepted source inventory`, () => {
  assert.throws(() => parseDxf(insertEntity(`0\n${type}\n10\n123\n20\n234\n30\n0\n`)), /orphan|ownership/i);
});

test('joined source spans cover the supported DXF records once and preserve unsupported inventory', () => {
  const square = '0\nLINE\n10\n0\n20\n0\n11\n10\n21\n0\n0\nLINE\n10\n10\n20\n0\n11\n10\n21\n10\n0\nLINE\n10\n10\n20\n10\n11\n0\n21\n10\n0\nLINE\n10\n0\n20\n10\n11\n0\n21\n0\n';
  const input = new TextDecoder().decode(writeDxf([square], ['retained omission disclosure']));
  const parsed = parseDxf(input, { acknowledgeOmissions: true });
  assert.equal(parsed.contours[0].native.spans.length, 4);
  assert.deepEqual(parsed.omissions, { TEXT: 1 });
  assert.deepEqual(parsed.contours[0].native.spans.map(s => Number(s.id.split(':').at(-1))).sort(), [0, 1, 2, 3]);
});

for (const [name, change] of [
  ['negative rebate', (e, p) => { p.glassOffset = -2; }],
  ['zero stock with no rebate', (e, p) => { p.glassOffset = 0; e.materialThickness = 0; }],
  ['zero Backing router', e => { e.backingRouterBitDiameter = 0; }],
  ['negative manual Backing cut depth', e => { e.isCutDepthThrough = false; e.cutDepth = -1; }],
  ['unlinked zero Glass router', e => { e.glassRouterLinkedToChamfer = false; }],
]) test(`schema-valid portable job with ${name} is refused before manufacturing admission`, async () => {
  const project = createProject(), editor = project.editors.letter, profile = editor.profiles[editor.activeProfile];
  profile.chamferLength = 0;
  editor.glassRouterBitDiameter = 0;
  change(editor, profile);
  validateProject(project);
  await assert.rejects(prepareGeometry(project), /rebate|stock|tool|router|depth/i);
});

test('linked zero chamfer remains a permitted unspecified Glass tool intent', async () => {
  const project = createProject(), editor = project.editors.letter;
  editor.profiles[editor.activeProfile].chamferLength = 0;
  editor.glassRouterBitDiameter = 0;
  const result = await prepareGeometry(project);
  assert.equal(result.manufacturing.allowed, true);
  assert.ok(makePacket(result, { project }).manifest.verification.length >= 3);
});

test('SLOT study has front, actual band, return, retainer and Back output families', async () => {
  const project = createProject({ mode: 'box' });
  project.editors.box.joint = starterJoint('P6_SLOT_STRIP');
  const geometry = await prepareGeometry(project), packet = makePacket(geometry, { scope: 'inspection', project });
  const files = packet.files.filter(file => file.name.endsWith('.dxf'));
  assert.equal(files.length, 5);
  for (const suffix of ['front', 'band', 'return-section', 'retainer-section', 'back']) assert.ok(files.some(file => file.name.includes(suffix)), suffix);
  assert.equal(packet.manifest.verification.length, files.length);
});

test('a valid section on a collapsing Box cannot obtain an inspection receipt', async () => {
  const project = createProject({ mode: 'box' });
  project.editors.box.joint = starterJoint('P6_SLOT_STRIP');
  project.editors.box.boxWidth = 5;
  validateProject(project);
  await assert.rejects(prepareGeometry(project), /collapse|usable material/i);
});

test('serialized manufacturing flags and cloned or mutated exact models cannot authorize packet release', async () => {
  const project = createProject({ mode: 'box' }), geometry = await prepareGeometry(project);
  assert.throws(() => makePacket(structuredClone(geometry), { project }), /receipt|current|verification|prepared/i);
  geometry.parts.backing[0].bores.push({ id: 'foreign', x: 50, y: 50, radius: 3, layer: 'Cable_Entry_Holes' });
  assert.throws(() => makePacket(geometry, { project }), /receipt|current|verification|prepared/i);
});

test('worker transport receipt binds returned content, project identity and request parameters', async () => {
  const project = createProject({ mode: 'box' }), geometry = await runNativeTask('geometry', project);
  assert.equal(isVerifiedGeometry(geometry, project), true);
  assert.equal(isVerifiedGeometry(structuredClone(geometry), project), false);
  assert.equal(isVerifiedGeometry(geometry, structuredClone(project)), false);
  geometry.parts.backing[0].loops[0].points[0].x += 1;
  assert.equal(isVerifiedGeometry(geometry, project), false);
  intercept = reply => {
    if (reply.result?.parts) reply.result.parts.backing[0].loops[0].points[0].x += 1;
    return reply;
  };
  try { await assert.rejects(runNativeTask('geometry', createProject({ mode: 'box' })), /binding|digest|receipt|verification|content/i); }
  finally { intercept = value => value; }
});

test('a late wall-clock reply cannot win over a delayed timeout callback', async () => {
  const clock = Date.now, started = clock();
  let time = started;
  Date.now = () => time;
  intercept = reply => { time = started + 90001; return reply; };
  try { await assert.rejects(runNativeTask('geometry', createProject({ mode: 'box' })), /deadline|expired/i); }
  finally { Date.now = clock; intercept = value => value; }
});

test('unknown packet scope is never treated as generic inspection', async () => {
  const project = createProject({ mode: 'box' }), geometry = await prepareGeometry(project);
  assert.throws(() => makePacket(geometry, { project, scope: 'foreign' }), /scope|purpose/i);
});

test('exhausted source-family retries and role-only changes keep their deadline until explicit reset', async()=>{
  const project=createProject({mode:'box'}),clock=Date.now,started=clock();
  let time=started;
  Date.now=()=>time;
  intercept=reply=>{time=started+90001;return reply;};
  try {
    await assert.rejects(runNativeTask('geometry',project),{code:'native_expired'});
    intercept=value=>value;
    project.editors.box.boxWidth=500;
    project.editors.box.materialColor='Blue';
    await assert.rejects(runNativeTask('geometry',project),{code:'native_expired'});
    resetNativePreparation(project);
    const geometry=await runNativeTask('geometry',project);
    assert.equal(isVerifiedGeometry(geometry,project),true);
    resetNativePreparation(project);
    assert.equal(isVerifiedGeometry(geometry,project),false);
  } finally {Date.now=clock;intercept=value=>value;}
});

test('inspection and final import with a changed units choice share one 131072 ms allowance',async()=>{
  const project={text:text.replace('$INSUNITS\n70\n4\n','$INSUNITS\n70\n0\n'),options:{units:'mm'}},clock=Date.now,started=clock();
  let time=started;
  Date.now=()=>time;
  resetNativePreparation(project);
  try {
    await runNativeTask('inspect-import',project);
    time=started+131073;
    project.options={units:'in',filename:'chosen.dxf'};
    await assert.rejects(runNativeTask('parse-import',project),{code:'native_expired'});
    resetNativePreparation(project);
    const parsed=await runNativeTask('parse-import',project);
    assert.equal(parsed.units.unit,'in');
  } finally {Date.now=clock;resetNativePreparation(project);}
});

test('a failed attempt after a completed preparation cannot borrow its old success marker to renew work',async()=>{
  const project=createProject({mode:'box'}),clock=Date.now,started=clock();
  let time=started;
  Date.now=()=>time;
  try {
    await runNativeTask('geometry',project);
    time=started+1000;
    intercept=reply=>({...reply,error:{message:'Injected incomplete preparation'}});
    await assert.rejects(runNativeTask('geometry',project),/incomplete preparation/i);
    intercept=reply=>reply;
    time=started+91001;
    project.editors.box.materialColor='Rebound after failure';
    await assert.rejects(runNativeTask('geometry',project),{code:'native_expired'});
  } finally {Date.now=clock;intercept=reply=>reply;resetNativePreparation(project);}
});

test('worker teardown cannot publish altered results or a replaced owner',async()=>{
  for(const kind of ['owner','result']) {
    const project=createProject({mode:'box'});
    let value;
    intercept=reply=>{value=reply.result;return reply;};
    onTerminate=()=>{if(kind==='owner')project.name='Changed during cleanup';else value.parts.glass[0].loops[0].points[0].x+=2;};
    try {await assert.rejects(runNativeTask('geometry',project),/owner changed|result changed/i);}
    finally {intercept=reply=>reply;onTerminate=()=>{};resetNativePreparation(project);}
  }
});

test('request identity covers task purpose, complete project, scope, owner and every phase lease',()=>{
  const project=createProject({mode:'box'}),input=geometryInput(project),base={id:'owned',type:'packet',scope:'production',project,input,deadline:{mono:1000,wall:2000},owner:{mono:240000,wall:241000},leases:{source:{mono:1000,wall:2000}}},digest=requestDigest(base);
  for(const mutation of [{scope:'inspection'},{type:'geometry'},{deadline:{mono:1001,wall:2000}},{owner:{mono:240001,wall:241000}},{leases:{source:{mono:1001,wall:2000}}},{project:{...project,name:'Other'}}]) assert.notEqual(requestDigest({...base,...mutation}),digest);
});

test('bounded ingress refuses unknown getters and over-depth data before invoking or cloning it',async()=>{
  let invoked=false;
  const accessor={text};
  Object.defineProperty(accessor,'unexpected',{enumerable:true,get(){invoked=true;return 'not plain data';}});
  await assert.rejects(runNativeTask('inspect-import',accessor),/capacity|descriptor/i);
  assert.equal(invoked,false);
  const project=createProject({mode:'box'});
  project.unexpected={};
  let child=project.unexpected;
  for(let i=0;i<42;i++)child=child.next={};
  await assert.rejects(runNativeTask('geometry',project),/depth|complex|capacity/i);
});

test('raw group limit is enforced before split allocates its line and record arrays',()=>{
  const split=String.prototype.split,input='0\n'.repeat(524290);
  let allocated=false;
  String.prototype.split=function(...args){allocated=true;return split.apply(this,args);};
  try {assert.throws(()=>readGroups(input),/group-count capacity/i);assert.equal(allocated,false);}
  finally {String.prototype.split=split;}
});

test('loaded native source is charged as one aggregate before preview sampling',async()=>{
  const project=createProject(),source=parseDxf(text).borders[0];
  project.editors.letter.borders=Array.from({length:101},(_,i)=>({...structuredClone(source),id:'loaded-'+i}));
  await assert.rejects(prepareGeometry(project),/capacity.*\(C\)|contour inventory/i);
});

test('packet worker authenticates actual member bytes and archive content, not just model flags',async()=>{
  const project=createProject({mode:'box'}),packet=await runNativeTask('packet',project,{scope:'production'});
  assert.equal(isVerifiedGeometry(packet.geometry,project),true);
  intercept=reply=>{if(reply.result?.files)reply.result.files[0].bytes[200]^=1;return reply;};
  try {await assert.rejects(runNativeTask('packet',createProject({mode:'box'})),/digest|content/i);}
  finally {intercept=reply=>reply;}
});

test('real worker reports every applicable machining phase before verified production delivery',async()=>{
  const project=createProject({mode:'box'}),phases=[];
  intercept=reply=>{if(reply.phase)phases.push(reply.phase.name);return reply;};
  try {
    const packet=await runNativeTask('packet',project,{scope:'production'});
    assert.deepEqual(phases,['glass-through','backing','vinyl','glass-shoulder','finish','delivery']);
    assert.equal(isVerifiedGeometry(packet.geometry,project),true);
    assert.equal(packet.manifest.verification.length,packet.files.filter(file=>file.name.endsWith('.dxf')).length);
  } finally {intercept=reply=>reply;resetNativePreparation(project);}
});

test('real joint worker skips inapplicable machining phases but proves every nominal study member',async()=>{
  const project=createProject({mode:'box'}),phases=[];
  project.editors.box.joint=starterJoint('P6_SLOT_STRIP');
  intercept=reply=>{if(reply.phase)phases.push(reply.phase.name);return reply;};
  try {
    const packet=await runNativeTask('packet',project,{scope:'inspection'});
    assert.deepEqual(phases,['finish','delivery']);
    assert.equal(isVerifiedGeometry(packet.geometry,project),true);
    assert.equal(packet.files.filter(file=>file.name.endsWith('.dxf')).length,5);
    assert.equal(packet.manifest.verification.length,5);
  } finally {intercept=reply=>reply;resetNativePreparation(project);}
});

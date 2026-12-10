import test from 'node:test';
import assert from 'node:assert/strict';
import { createProject } from '../../src/project/index.js';
import { recipes, starterJoint } from '../../src/profile/index.js';
import { geometryInput, prepareGeometry } from '../../src/geometry/core.js';
import { parseDxf } from '../../src/geometry/dxf.js';
import { DeliveryLedger, decodeDeliveryDXF } from '../../src/geometry/native/deliveryVerification.js';
import { writeDxf, circleEntity, productionDxf, verifyProductionFile } from '../../src/export/dxf.js';
import { buildUntrustedNativeEntities } from '../../src/geometry/native/dxfWriter.js';
import { makePacket } from '../../src/export/core.js';
import { generatedJointStudy } from './joint-original-oracle.mjs';

const circles = parseDxf(new TextDecoder().decode(writeDxf([
  circleEntity({x:73,y:41},150,'Artwork'),
  circleEntity({x:73,y:41},30,'Artwork'),
  circleEntity({x:450,y:65},100,'Artwork'),
])));
function original(input) {
  const generated = input.mode === 'box';
  const snapshot = {
    id: 'original-reference',
    source: input.source.contours.map(s => generated
      ? {id:s.id,kind:'linear',provenance:'generated-box'}
      : {id:s.id,kind:'native',native:s.native,...(['hole','perimeter'].includes(s.role)?{manualRole:s.role}:{})}),
  };
  return generatedJointStudy(snapshot,input.joint,new DeliveryLedger(0),generated?{boxWidth:input.settings.boxWidth,boxHeight:input.settings.boxHeight}:null);
}
const nominal = intent => ({
  ...intent,
  boundaries:intent.boundaries.map(({contour,...b})=>({...b,contour:{closed:contour.closed,spans:contour.spans.map(({curve,interval,reversed})=>({curve,interval,reversed}))}})),
});

for (const mode of ['box','letter']) for (const {id} of recipes) test(`${id} ${mode}: complete original study inventory, every nominal boundary and stock/Z label`,async()=>{
  const project=createProject({mode}), editor=project.editors[mode];
  editor.joint=starterJoint(id);
  if(mode==='letter') { editor.borders=structuredClone(circles.borders); editor.isImported=true; }
  const input=geometryInput(project), expected=original(input), model=await prepareGeometry(project), packet=makePacket(model,{scope:'inspection',project});
  assert.deepEqual(model.study.map(nominal),expected.map(f=>nominal(f.intent)));
  const files=packet.files.filter(f=>f.name.endsWith('.dxf'));
  assert.equal(files.length,expected.length);
  assert.equal(packet.manifest.verification.length,expected.length);
  for(const reference of expected) {
    const file=files.find(f=>f.name===reference.intent.id+'_NONCUT.dxf');
    assert.ok(file,reference.intent.id);
    // Independent readback matches the original frozen intended geometry, not
    // the new producer's claimed inventory or preview paths.
    const proof=verifyProductionFile({bytes:file.bytes,intent:reference.intent});
    assert.equal(proof.id,reference.intent.id);
  }
  assert.match(new TextDecoder().decode(packet.files.find(f=>f.name.endsWith('_parts.csv')).bytes),/joint-study/);
});

test('collapsed rectangle and circle-seat ownership fail in both original and repaired study builders',async()=>{
  for(const mode of ['box','letter']) {
    const project=createProject({mode}),editor=project.editors[mode];
    editor.joint=starterJoint('P6_SLOT_STRIP');
    if(mode==='box') editor.boxWidth=5;
    else {
      editor.borders=parseDxf(new TextDecoder().decode(writeDxf([circleEntity({x:0,y:0},2,'Artwork')]))).borders;
      editor.isImported=true;
    }
    assert.throws(()=>original(geometryInput(project)),/collapse|ownership|arrangement/i);
    await assert.rejects(prepareGeometry(project),/collapse|ownership|arrangement/i);
  }
});

test('a generated-box flag on a foreign source does not establish Box study authority',async()=>{
  const project=createProject({mode:'box'});
  project.editors.box.joint=starterJoint('P6_SLOT_STRIP');
  const foreign=geometryInput(project);
  foreign.mode='letter';
  await assert.rejects(prepareGeometry(foreign),/exact full circles|generated Box/i);
});

test('nominal study proof rejects deleted, moved and extra final entities and missing stock/Z notes',async()=>{
  const project=createProject({mode:'box'});
  project.editors.box.joint=starterJoint('P6_SLOT_STRIP');
  const model=await prepareGeometry(project),packet=makePacket(model,{scope:'inspection',project}),reference=original(geometryInput(project)).find(f=>f.intent.id.endsWith('-band'));
  const file=packet.files.find(f=>f.name===reference.intent.id+'_NONCUT.dxf'),text=new TextDecoder().decode(file.bytes),bytes=value=>new TextEncoder().encode(value);
  const entities=text.slice(text.indexOf('2\nENTITIES\n'));
  assert.match(entities,/Joint_Interior_NONCUT/);
  for(const altered of [text.replace('Joint_Interior_NONCUT','Wrong_NONCUT'),text.replace(/Rear SLOT[^\n]+/,'Removed note'),text.replace(/(0\nLWPOLYLINE[\s\S]*?\n10\n)([^\n]+)\n/,(_,prefix,x)=>prefix+(Number(x)+1)+'\n')]) assert.throws(()=>verifyProductionFile({bytes:bytes(altered),intent:reference.intent}));
  const chunks=reference.intent.boundaries.map(b=>buildUntrustedNativeEntities(b.contour,b.layer));
  for(const changed of [chunks.slice(1),[...chunks,circleEntity({x:20,y:20},2,'Joint_Inspection_NONCUT',false)]]) assert.throws(()=>verifyProductionFile({bytes:writeDxf(changed,reference.intent.labels),intent:reference.intent}));
  const decoded=decodeDeliveryDXF(file.bytes,new DeliveryLedger(0));
  assert.ok(decoded.entities.length>=2);
});

test('final process labels preserve loaded manual depth, Half trim, custom material and frame dimensions',async()=>{
  const project=createProject({mode:'box'}),s=project.editors.box;
  Object.assign(s,{isCutDepthThrough:false,cutDepth:2.5,isAttachmentTrimCutDepthHalf:true,customGlassType:'  Cast acrylic  ',customMaterialColor:'#abc',sideDepth:123,rearFrameInset:27});
  const model=await prepareGeometry(project);
  for(const family of ['glass','backing','vinyl']) {
    const file=productionDxf(model,family),text=new TextDecoder().decode(file.bytes);
    verifyProductionFile(file);
    for(const note of ['Glass Type: Cast acrylic','Material Color: #AABBCC','Side Depth: 123mm','Rear Frame Inset: 27mm']) assert.ok(text.includes(note),note);
    if(family==='glass') {
      assert.match(text,/Glass_Original \+ Glass_Original_Holes: THROUGH; nominal stock 4mm/);
      assert.match(text,/REBATE shoulder; depth 1mm; face unresolved; remaining 3mm/);
    } else {
      assert.ok(text.includes('Cut Depth: 2.5mm'));
      assert.ok(text.includes('Attachment Trim Cut Depth: Half'));
    }
  }
});

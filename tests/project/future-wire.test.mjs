import test from 'node:test';
import assert from 'node:assert/strict';
import {createProject,ProjectStore,parsePortable,serializePortable} from '../../src/project/index.js';
import {createWireSettings,retainWireReference,createWireRequest,createLightingIntent,autoWire} from '../../src/lighting/index.js';

test('opaque future profile payload roundtrips through portable jobs and ordinary edits unchanged',()=>{
  const project=createProject();
  project.editors.letter.joint={recipe:'FUTURE_JOIN',revision:4,measured:{width:12.34,notes:['keep','all']},extra:true};
  project.editors.box.joint={recipe:'P6_STEP',revision:2,unknownValue:null};
  const store=new ProjectStore(parsePortable(serializePortable(project)));
  store.transact('Rename',draft=>{draft.name='Preserve future profile';});
  const next=parsePortable(serializePortable(store.portable)).project;
  assert.deepEqual(next.editors.letter.joint,project.editors.letter.joint);
  assert.deepEqual(next.editors.box.joint,project.editors.box.joint);
});

test('saved wire references survive portable roundtrip and never retain physical acceptance claims',()=>{
  const intent=createLightingIntent();intent.enabled=true;
  intent.modules=[{id:'m',label:'M1',seatKey:'s',componentId:'p',x:50,y:50,angle:0,rowAngle:0,pinned:false,product:structuredClone(intent.product)}];
  const parts=[{id:'p',rings:[[{x:0,y:0},{x:100,y:0},{x:100,y:100},{x:0,y:100}]],bores:[]}];
  const request=createWireRequest(intent,parts,{id:'point',partId:'p',x:10,y:50},{maxLinkMm:100,maxStrandMm:200,maxModulesPerStrand:3,authority:'fixture'});
  const proposal=autoWire(request);
  const settings=retainWireReference({...createWireSettings(),entry:{kind:'point',componentId:'p',point:{x:10,y:50}}},request,proposal);
  assert.equal(settings.saved.strands.length,1);
  assert.deepEqual(Object.keys(settings.saved).sort(),['inputDigest','strands']);
  const project=createProject({mode:'box'});project.editors.box.lighting=intent;project.editors.box.installation.autoWire=settings;
  const opened=parsePortable(serializePortable(project));
  assert.deepEqual(opened.project.editors.box.installation.autoWire,settings);
  const unsafe=structuredClone(project);unsafe.editors.box.installation.autoWire.saved.strands[0].accepted=true;
  assert.throws(()=>serializePortable(unsafe),/Invalid authored/);
});

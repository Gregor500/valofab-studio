import test from 'node:test';
import assert from 'node:assert/strict';
import {createProject} from '../../src/project/index.js';
import {buildGeometry,legacyPipeline} from '../../src/geometry/core.js';
import {calculateLighting,applyLightingProposal,projectLightingSnapshot,prepareFeatureApplication,auditLighting} from '../../src/lighting/index.js';
import {inspectLedManufacturing} from '../../src/lighting/manufacturing/ledFeatures.js';
import {deriveBackingApertures,deliveryLedApertures} from '../../src/lighting/manufacturing/backingApertures.js';
import {buildBackingEngraving} from '../../src/lighting/engraving.js';
import {engineeringDigest} from '../../src/lighting/digest.js';

function layout() {
 const project=createProject({mode:'box'}),editor=project.editors.box;
 editor.lighting.enabled=true;
 const model=buildGeometry(project),options={snapshot:projectLightingSnapshot(project,model),depthMm:100};
 editor.lighting=applyLightingProposal(editor.lighting,calculateLighting(editor.lighting,model.parts.backing,options),model.parts.backing,options);
 return {project,editor,model};
}
test('manufacturing Apply freezes actual operands; exact repeat is idempotent and edits retain stale geometry',()=>{
 const {project,editor,model}=layout();
 editor.ledManufacturing={version:1,request:{marks:true,mounting:false,cable:false},applied:null};editor.ledEngraving.enabled=true;
 Object.assign(editor,prepareFeatureApplication(project,model));
 assert.deepEqual(inspectLedManufacturing(project,'box',legacyPipeline(model)).status,'current');
 const applied=structuredClone(editor.ledManufacturing.applied);
 const again=prepareFeatureApplication(project,model);
 assert.deepEqual(again.ledManufacturing,editor.ledManufacturing);
 editor.lighting.modules[0].x+=1;
 assert.equal(inspectLedManufacturing(project,'box',legacyPipeline(model)).status,'stale');
 assert.deepEqual(editor.ledManufacturing.applied,applied);
});

test('INNER engraving derives footprints, direction ticks and readable M labels; invalid selection blocks',()=>{
 const {project,editor,model}=layout();
 editor.ledManufacturing={version:1,request:{marks:true,mounting:false,cable:false},applied:null};editor.ledEngraving.enabled=true;
 Object.assign(editor,prepareFeatureApplication(project,model));
 editor.ledEngraving.faceConfirmed=true;
 const snapshot=projectLightingSnapshot(project,model),audit=auditLighting(editor.lighting,model.parts.backing,{snapshot,depthMm:100});
 const engraving=buildBackingEngraving(project,'box',audit,engineeringDigest(editor.lighting),legacyPipeline(model));
 assert.equal(engraving.status,'ready');
 assert.equal(engraving.model.marks.length,editor.lighting.modules.length);
 assert.equal(engraving.model.face,'inner-mounting');
 assert.equal(engraving.model.marks[0].footprint.length,4);
 assert.equal(engraving.model.marks[0].tick.length,2);
 assert.match(engraving.model.marks[0].label,/^M[1-9]/);
 editor.ledEngraving.faceConfirmed=false;
 assert.equal(buildBackingEngraving(project,'box',audit,'x',legacyPipeline(model)).status,'blocked');
});

test('only an explicitly matching mechanical recipe supplies mount holes and release operands',()=>{
 const {project,editor,model}=layout();
 const recipe={id:'fixture',version:'1',productKey:engineeringDigest(editor.lighting.product),authority:{kind:'operator-supplied',source:'fixture drawing'},method:'mechanical',datum:'module-centre-x-length-y-width',points:[{key:'centre',x:0,y:0,diameterMm:2,installationDiameterMm:2,interfaceDiameterMm:3,edgeClearanceMm:1,minWallMm:1,peerClearanceMm:0,operation:'drill-through'}]};
 editor.ledManufacturing={version:1,request:{marks:false,mounting:true,cable:false,mountingRecipes:[recipe]},applied:null};
 Object.assign(editor,prepareFeatureApplication(project,model));editor.ledEngraving.faceConfirmed=true;
 const inventory=deriveBackingApertures(project,'box',legacyPipeline(model));
 assert.equal(inventory.ready,true);
 assert.equal(inventory.holes.length,editor.lighting.modules.length);
 assert.equal(deliveryLedApertures(project,'box',inventory).holes.length,inventory.holes.length);
 editor.ledManufacturing.request.mountingRecipes[0].productKey='unmatched-product';
 const stale=deriveBackingApertures(project,'box',legacyPipeline(model));
 assert.equal(stale.ready,false);
 assert.throws(()=>deliveryLedApertures(project,'box',stale),/Selected backing apertures/);
});

test('audited feature transaction preserves acceptance and repeated Apply is a true history no-op',async()=>{
 const {ProjectStore}=await import('../../src/project/index.js');
 const {project,editor}=layout();
 editor.ledManufacturing={version:1,request:{marks:true,mounting:false,cable:false},applied:null};editor.ledEngraving.enabled=true;
 const store=new ProjectStore(project);
 const apply=()=>{const current=store.snapshot,model=buildGeometry(current),prepared=prepareFeatureApplication(current,model);return store.updateEditor('Apply features',draft=>Object.assign(draft,prepared),{acceptedMode:'box',acceptedFeatures:true});};
 assert.equal(apply(),true);assert.ok(store.snapshot.editors.box.lighting.acceptedDigest);
 store.updateEditor('Confirm INNER face',draft=>{draft.ledEngraving.faceConfirmed=true;});
 const revision=store.revision,applied=structuredClone(store.snapshot.editors.box.ledManufacturing.applied);
 assert.equal(apply(),false);assert.equal(store.revision,revision);assert.equal(store.snapshot.editors.box.ledEngraving.faceConfirmed,true);assert.deepEqual(store.snapshot.editors.box.ledManufacturing.applied,applied);
});

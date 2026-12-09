import test from 'node:test';
import assert from 'node:assert/strict';
import * as original from './original-display-runtime.mjs';
import {computeHalftoneFrame,resolveInfluenceDistance} from '../../src/lighting/influencePreview.js';
import {computeRelativeField,relativeInfluence} from '../../src/lighting/relativeInfluence.js';
import {draftSVG,draftPrintHTML} from '../../src/lighting/print.js';
const ring=(x,y,w,h)=>[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];
const input={identity:'display-source-parity',targets:[{id:'one',outer:ring(-30,20,180,120),holes:[ring(40,60,20,20)]},{id:'two',outer:ring(250,-30,90,90),holes:[]}],seats:[{key:'a',componentId:'one',x:0,y:50},{key:'b',componentId:'one',x:100,y:100},{key:'c',componentId:'two',x:300,y:0}],h:40,beamAngleDeg:120,now:()=>0};
test('original v1/v3 halftone path and v2 relative fields preserve complete source results',async()=>{
 for(const radius of [30,37.5])assert.deepEqual(await computeHalftoneFrame(input,radius),await original.computeHalftoneFrame(input,radius));
 for(const quality of ['coarse','balanced','fine']){
  const value={...input,requestedQuality:quality};assert.deepEqual(await computeRelativeField(value),await original.computeRelativeField(value));
 }
 for(const r of [0,1e-8,20,100,1e6])for(const h of [.001,40,1e6])assert.equal(relativeInfluence(r,h,175),original.relativeInfluence(r,h,175));
 for(const v of [{opticalGapMm:40},{surfaceGapMm:50,stack:{emissionOriginMm:10}},{opticalGapMm:100,surfaceGapMm:40},{}])assert.deepEqual(resolveInfluenceDistance(v,30),original.resolveInfluenceDistance(v,30));
});
test('original stock side, SVG and script-free tiled print outputs remain byte identical',()=>{
 const model={domains:input.targets,modules:[{id:'M1',componentId:'one',body:ring(0,40,30,10),centre:{x:15,y:45},angle:0,pinned:true}],strands:[{id:'wire',paths:[[{x:20,y:20},{x:30,y:20}]]}],entries:[{id:'entry',point:{x:0,y:30}}],sourceEnvelope:ring(300,-20,20,20),datumX:155,qualificationNotes:['Unverified electrical facts & no optical claim']};
 for(const side of ['front-interior','back-exterior'])for(const confirmed of [false,true]){assert.equal(draftSVG(model,side,confirmed),original.draftSVG(model,side,confirmed));assert.equal(draftPrintHTML(model,side,confirmed),original.draftPrintHTML(model,side,confirmed));}
});

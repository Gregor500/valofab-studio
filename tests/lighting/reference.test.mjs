import test from 'node:test';
import assert from 'node:assert/strict';
import * as original from './original-reference-runtime.mjs';
import {cloneProduct,PRODUCTS} from '../../src/lighting/products.js';
import {wireReferenceSVG} from '../../src/lighting/autoWire/reference.js';
import {createLightingIntent,createWireRequest,autoWire,createWireSettings,retainWireReference} from '../../src/lighting/index.js';

test('custom products retain the original immutable parent/root provenance and reasons',()=>{
 let source=PRODUCTS[0];
 const before=JSON.stringify(source);
 for(const [id,patch,reasons]of [['custom-one',{name:'Measured copy',body:{length:41,width:13,height:8}},{body:'Measured with supplier sheet'}],['custom-two',{voltage:null,nominalW:.5},{}]]){
  const actual=cloneProduct(source,id,patch,reasons),expected=original.cloneProduct(source,id,patch,reasons);
  assert.deepEqual(actual,expected);source=actual;
 }
 assert.equal(JSON.stringify(PRODUCTS[0]),before);assert.equal(source.sourceSnapshot.id,PRODUCTS[0].id);assert.equal(source.voltage,null);
 assert.throws(()=>cloneProduct(source,source.id,{}),/custom-product-id/);
});
test('wire SVG keeps exact original scale, transform and NONCUT bytes and refuses stale intent',()=>{
 const intent=createLightingIntent();intent.enabled=true;
 intent.modules=[40,80,120].map((x,i)=>({id:'m'+i,label:'M'+(i+1),seatKey:'s'+i,componentId:'p',x,y:50,angle:0,rowAngle:0,pinned:false,product:structuredClone(intent.product)}));
 const parts=[{id:'p',rings:[[{x:0,y:0},{x:160,y:0},{x:160,y:100},{x:0,y:100}]],bores:[]}];
 const request=createWireRequest(intent,parts,{id:'entry',partId:'p',x:10,y:50},{maxLinkMm:80,maxStrandMm:400,maxModulesPerStrand:3,authority:'operator-supplied'});
 const result=autoWire(request),settings=retainWireReference(createWireSettings(),request,result);
 assert.equal(wireReferenceSVG(request,settings),original.wireReferenceSVG(request,settings));
 assert.match(wireReferenceSVG(request,settings),/100 mm/);assert.match(wireReferenceSVG(request,settings),/NONCUT/);
 assert.throws(()=>wireReferenceSVG({...request,entry:{...request.entry,point:{x:11,y:50}}},settings),/stale/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { canonicalJSON,engineeringDigest } from '../../src/geometry/digest.js';
import { canonicalJSON as previousJSON,engineeringDigest as previousDigest } from './digest-original-oracle.mjs';
import { makeZip,verifyZip } from '../../src/export/zip.js';
import { makeZip as previousZip } from './zip-original-oracle.mjs';
import { createProject } from '../../src/project/index.js';
import { starterJoint,recipes } from '../../src/profile/index.js';

let state=1234567;
const random=()=>((state=(state*1664525+1013904223)>>>0)/4294967296);
function value(depth=0) {
  const kind=Math.floor(random()*(depth>3?5:7));
  if(kind===0)return null;
  if(kind===1)return random()<0.5;
  if(kind===2)return (random()-0.5)*1e9;
  if(kind===3)return ['ä😀\ud800','\n\t"\\','',String(random())][Math.floor(random()*4)];
  if(kind===4)return -0;
  const items=Array.from({length:Math.floor(random()*8)},()=>value(depth+1));
  return kind===5?items:Object.fromEntries(items.map((v,i)=>[i%2?'field'+i:String(i),v]));
}
test('shared bounded traversal retains baseline canonical bytes and SHA-256 for 1013 valid engineering records',()=>{
  const cases=[createProject(),createProject({mode:'box'}),...recipes.map(r=>starterJoint(r.id)),...Array.from({length:1000},()=>value())];
  assert.equal(cases.length,1013);
  for(const record of cases){assert.equal(canonicalJSON(record),previousJSON(record));assert.equal(engineeringDigest(record),previousDigest(record));}
});
test('canonical bytes remain bounded before cloning and getters cannot execute',()=>{
  const circle={};circle.self=circle;
  for(const invalid of [NaN,Infinity,undefined,{a:undefined},circle,JSON.parse('{"__proto__":1}')]) {
    assert.throws(()=>previousJSON(invalid));assert.throws(()=>canonicalJSON(invalid));
  }
  let invoked=false;
  assert.throws(()=>canonicalJSON({get x(){invoked=true;return 3;}}),/descriptor|capacity/i);
  assert.equal(invoked,false);
  assert.throws(()=>canonicalJSON({text:'x'.repeat(20*1024*1024)}),/20 MiB|bytes/i);
});
test('shared ZIP record encoding is byte-identical to baseline and independently read back',()=>{
  const encoder=new TextEncoder(),cases=[[],[{name:'single.txt',text:'hello'}],[{name:'folder/Ä😀.txt',bytes:encoder.encode('ümlaut\n')}]];
  for(const count of [2,17,100]) cases.push(Array.from({length:count},(_,i)=>({name:`part-${i}.bin`,bytes:Uint8Array.from({length:i*17+1},(_,j)=>(i+j*13)%256)})));
  for(const files of cases){const bytes=makeZip(files);assert.deepEqual(bytes,previousZip(files));assert.equal(verifyZip(bytes,files).verified,true);}
});

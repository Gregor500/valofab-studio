import test from 'node:test';
import assert from 'node:assert/strict';
import {generateCentresAsync, calculateLightingAsync, runLightingWorker} from '../../src/lighting/workerClient.js';

test('owned workers terminate on success, malformed reply, stale ownership and external cancellation', async () => {
  const OriginalWorker=globalThis.Worker, instances=[];
  let respond;
  globalThis.Worker=class {
    constructor(){this.terminations=0;instances.push(this);}
    postMessage(payload){queueMicrotask(()=>respond?.(this,payload));}
    terminate(){this.terminations++;}
  };
  try {
    const points=[{id:'p',partId:'part',x:10,y:20}];
    respond=(worker,payload)=>worker.onmessage({data:{owner:payload.owner,ok:true,points}});
    assert.deepEqual(await generateCentresAsync([],50,{owner:{revision:7}}),points);
    assert.equal(instances.at(-1).terminations,1);
    respond=(worker,payload)=>worker.onmessage({data:{owner:payload.owner,ok:true,points:[{...points[0],x:NaN}]}});
    await assert.rejects(generateCentresAsync([],50),/Invalid or empty/);
    assert.equal(instances.at(-1).terminations,1);
    respond=(worker,payload)=>worker.onmessage({data:{owner:{...payload.owner,requestId:'old'},ok:true,result:{status:'draft'}}});
    await assert.rejects(calculateLightingAsync({},[],{},{}),/job changed/);
    assert.equal(instances.at(-1).terminations,1);
    respond=()=>{};
    const controller=new AbortController();
    const pending=calculateLightingAsync({},[],{},{signal:controller.signal});
    controller.abort();
    await assert.rejects(pending,error=>error.name==='AbortError');
    assert.equal(instances.at(-1).terminations,1);
    const count=instances.length;
    await assert.rejects(generateCentresAsync([],50,{signal:controller.signal}),error=>error.name==='AbortError');
    assert.equal(instances.length,count);
    let accepted;
    respond=(worker,payload)=>{
      worker.onmessage({data:{owner:payload.owner,ok:true,preparedPlan:{digest:'bounded-plan'}}});
      assert.equal(worker.terminations,0);
      worker.onmessage({data:{owner:payload.owner,ok:true,result:{digest:'final'}}});
    };
    assert.deepEqual(await runLightingWorker({kind:'placement'},{onPrepared:plan=>{accepted=plan},read:reply=>({prepared:accepted,final:reply.result})}),{prepared:{digest:'bounded-plan'},final:{digest:'final'}});
    assert.equal(instances.at(-1).terminations,1);
    respond=(worker,payload)=>{
      worker.onmessage({data:{owner:payload.owner,ok:true,preparedPlan:{}}});
      worker.onmessage({data:{owner:payload.owner,ok:true,preparedPlan:{}}});
    };
    await assert.rejects(runLightingWorker({kind:'placement'},{onPrepared:()=>{}}),/Invalid calculation preparation/);
    assert.equal(instances.at(-1).terminations,1);
    respond=(worker,payload)=>worker.onmessage({data:{owner:payload.owner,ok:true,preparedPlan:{}}});
    await assert.rejects(runLightingWorker({kind:'calculate'}),/Invalid calculation preparation/);
    assert.equal(instances.at(-1).terminations,1);
    let current=true;
    respond=(worker,payload)=>{
      worker.onmessage({data:{owner:payload.owner,ok:true,preparedPlan:{}}});
      current=false;
      worker.onmessage({data:{owner:payload.owner,ok:true,result:{}}});
    };
    await assert.rejects(runLightingWorker({kind:'placement'},{onPrepared:()=>{},isCurrent:()=>current}),/job changed/);
    assert.equal(instances.at(-1).terminations,1);
  } finally { globalThis.Worker=OriginalWorker; }
});

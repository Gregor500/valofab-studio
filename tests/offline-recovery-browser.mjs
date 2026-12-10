import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {mkdir,writeFile} from 'node:fs/promises';
import {browserHarness} from './browser-helpers.mjs';
import {createProject} from '../src/project/index.js';
const harness=await browserHarness(),checks=[],errors=[];
const check=(name,value)=>{assert.ok(value,name);checks.push(name);};
const context=await harness.browser.newContext({acceptDownloads:true}),page=await context.newPage();
const bytes=async download=>{const chunks=[];for await(const chunk of await download.createReadStream())chunks.push(chunk);return Buffer.concat(chunks);};
page.on('pageerror',error=>errors.push(error.message));
try {
 await page.goto('file://'+resolve('dist/Valofab_Studio.html'));await page.waitForFunction(()=>window.__VALOFAB__&&document.querySelector('.save-status')?.textContent==='Saved on this device');
 await page.evaluate(async project=>{window.__VALOFAB__.store.replace(project);await window.__VALOFAB__.store.checkpoint('Offline snapshot', async () => {});},createProject({mode:'box',name:'Offline recovery job'}));
 // This browser runtime treats a Promise-returning waitForFunction predicate as truthy before it settles.
 // Await the real read explicitly, and open recovery only after the fixture's committed revision exists.
 let saved;
 for(let attempt=0;attempt<100;attempt++){
  saved=await page.evaluate(async()=>{
   const request=indexedDB.open('valofab-studio-projects-v1');
   const db=await new Promise((resolve,reject)=>{request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});
   const read=db.transaction('jobs','readonly').objectStore('jobs').get('current');
   try{return await new Promise((resolve,reject)=>{read.onsuccess=()=>resolve(read.result);read.onerror=()=>reject(read.error);});}finally{db.close();}
  });
  if(saved?.portable?.project?.name==='Offline recovery job'&&saved.portable.revisions.some(r=>r.name==='Offline snapshot'))break;
  await page.waitForTimeout(50);
 }
 assert.equal(saved?.portable?.project?.name,'Offline recovery job','fixture must be durably committed before recovery opens');
 assert.ok(saved.portable.revisions.some(r=>r.name==='Offline snapshot'),'fixture version must be durably committed');
 const recovery=await context.newPage(),requests=[];recovery.on('pageerror',error=>errors.push(error.message));recovery.on('request',request=>{if(/^https?:/.test(request.url()))requests.push(request.url());});
 await recovery.goto('file://'+resolve('dist/recovery.html'));
 await recovery.getByRole('heading',{name:'Current saved job',exact:true}).waitFor();
 const current=recovery.locator('#records > section').filter({has:recovery.getByRole('heading',{name:'Current saved job',exact:true})});
 check('file recovery reads the actual file-app saved namespace',(await current.locator('small').first().innerText())==='valofab-studio-projects-v1 · revision '+saved.revision);
 const rawReceive=recovery.waitForEvent('download');await current.getByRole('button',{name:'Download retained job',exact:true}).click();
 const raw=JSON.parse(await bytes(await rawReceive));assert.deepEqual(raw,saved.portable);check('independent recovery downloads the exact retained job',raw.project.name==='Offline recovery job');
 await current.getByRole('button',{name:'Inspect versions & originals',exact:true}).click();
 const versionButton=current.getByRole('button',{name:'Download version',exact:true});await versionButton.waitFor({timeout:20000});
 const versionReceive=recovery.waitForEvent('download');await versionButton.click();
 const version=JSON.parse(await bytes(await versionReceive));check('file recovery worker extracts a saved version',version.project?.name==='Offline recovery job'||version.name==='Offline recovery job');
 check('recovery remains independent of the app graph',await recovery.evaluate(()=>!window.__VALOFAB__));
 check('offline recovery performs no network request',requests.length===0);
 check('offline recovery emits no browser errors',errors.length===0);
 await mkdir('tests/results',{recursive:true});await writeFile('tests/results/offline-recovery-browser-results.json',JSON.stringify({passed:checks.length,checks,errors},null,2));
 console.log(JSON.stringify({passed:checks.length,checks},null,2));
} finally {await harness.close();}

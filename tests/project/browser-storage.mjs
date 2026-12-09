import {mkdir} from 'node:fs/promises';
await mkdir('tests/results',{recursive:true});
import {build} from 'esbuild';
import {writeFile} from 'node:fs/promises';
import {browserHarness} from '../browser-helpers.mjs';
const harness=await browserHarness();
const bundle=await build({entryPoints:['src/project/index.js'],bundle:true,platform:'browser',format:'esm',write:false});
try {
 const page=await harness.browser.newPage();
 await page.route('**/__storage_verify.js',route=>route.fulfill({contentType:'application/javascript',body:bundle.outputFiles[0].text}));
 await page.goto(harness.url);
 const report=await page.evaluate(async()=>{
   const {BrowserStorage,ProjectStore,createProject,serializePortable,parsePortable,makeSourceAsset}=await import('/__storage_verify.js');
   const name='valofab-studio-test-'+crypto.randomUUID();
   const first=new BrowserStorage({name}),second=new BrowserStorage({name});
   const checks=[];
   function check(label,pass){if(!pass)throw Error(label);checks.push(label);}
   check('empty storage hydrated before defaults save',(await first.load())===null);
   const store=new ProjectStore(createProject({mode:'box'}));
   check('first atomic autosave revision',await first.save(store.portable,0)===1);
   const loaded=await second.load();
   check('second tab sees exact current state',loaded.revision===1&&loaded.portable.project.id===store.snapshot.id);
   store.transact('Width',p=>{p.editors.box.boxWidth=690});
   check('second atomic autosave revision',await first.save(store.portable,1)===2);
   let stale=false;
   try{await second.save(loaded.portable,1)}catch(e){stale=e.name==='StorageConflictError'}
   check('stale tab cannot overwrite',stale);
   const current=await first.readRaw();
   check('current survives conflict',current.revision===2&&current.portable.project.editors.box.boxWidth===690);
   const previous=await first.recoverPrevious();
   check('previous autosave retained',previous.portable.project.editors.box.boxWidth===500);
   const portable=structuredClone(store.portable);
   portable.provenance.assets.push(makeSourceAsset(new TextEncoder().encode('Original\r\nDXF\n')));
   check('portable source bytes survive browser file cycle',parsePortable(serializePortable(portable)).provenance.assets[0].bytesBase64===portable.provenance.assets[0].bytesBase64);
   const database=await first.open();
   const corrupt=structuredClone(current);corrupt.portable.project.schemaVersion=999;
   await new Promise((resolve,reject)=>{const tx=database.transaction('jobs','readwrite');tx.objectStore('jobs').put(corrupt,'current');tx.oncomplete=resolve;tx.onerror=reject;});
   const recovery=new BrowserStorage({name});
   let rejected=false;
   try{await recovery.load()}catch(e){rejected=!!e.raw}
   check('corrupt current exposes recoverable raw data',rejected);
   let protectedFromDefaults=false;
   try{await recovery.save(new ProjectStore(createProject()).portable,2)}catch(e){protectedFromDefaults=/recover/.test(e.message)}
   check('corrupt current not overwritten by defaults',protectedFromDefaults);
   check('corrupt bytes unchanged',(await recovery.readRaw()).portable.project.schemaVersion===999);
   first.close();second.close();recovery.close();
   await new Promise((resolve,reject)=>{const req=indexedDB.deleteDatabase(name);req.onsuccess=resolve;req.onerror=reject;});
   return {engine:navigator.userAgent,passed:checks.length,checks};
 });
 await writeFile('tests/results/project-browser-results.json',JSON.stringify(report,null,2));
 console.log(JSON.stringify(report,null,2));
} finally { await harness.close(); }

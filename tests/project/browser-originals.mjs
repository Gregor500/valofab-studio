import {mkdir} from 'node:fs/promises';
await mkdir('tests/results',{recursive:true});
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {browserHarness} from '../browser-helpers.mjs';
const harness=await browserHarness();
const page=await harness.browser.newPage({viewport:{width:1440,height:1000}});
const errors=[];page.on('pageerror',error=>errors.push(error.message));
const checks=[];
try {
  await page.goto(harness.url);
  await page.waitForFunction(()=>window.__VALOFAB__&&document.querySelector('.save-status')?.textContent==='Saved on this device');
  const dxf=['0','SECTION','2','HEADER','9','$INSUNITS','70','4','0','ENDSEC','0','SECTION','2','ENTITIES','0','CIRCLE','5','C1','8','ART','10','125','20','-45','30','0','40','30','0','ENDSEC','0','EOF',''].join('\r\n');
  const original=Buffer.concat([Buffer.from([0xef,0xbb,0xbf]),Buffer.from(dxf)]);
  await page.locator('input[type="file"][accept=".dxf"]').setInputFiles({name:'retained-bom.dxf',mimeType:'application/dxf',buffer:original});
  await page.locator('dialog').getByRole('button',{name:'Import supported geometry',exact:true}).click();
  await page.waitForFunction(()=>window.__VALOFAB__.store.portable.provenance.assets.length===1);
  const portable=await page.evaluate(()=>structuredClone(window.__VALOFAB__.store.portable));
  assert.equal(portable.provenance.assets[0].bytesBase64,original.toString('base64'));
  checks.push('real DXF upload retains UTF-8 BOM and CRLF bytes exactly');
  assert.equal(portable.provenance.imports[0].displayName,'retained-bom.dxf');
  checks.push('original import name and provenance survive source replacement');
  await page.getByRole('button',{name:'Saved versions and originals',exact:true}).click();
  const receive=page.waitForEvent('download');
  await page.locator('dialog').getByRole('button',{name:'Download',exact:true}).click();
  const download=await receive,stream=await download.createReadStream(),chunks=[];
  for await (const chunk of stream)chunks.push(chunk);
  assert.deepEqual(Buffer.concat(chunks),original);
  checks.push('original download is byte-identical to uploaded file');
  assert.deepEqual(errors,[]);
  checks.push('source import and original download have no browser errors');
  const report={engine:await page.evaluate(()=>navigator.userAgent),passed:checks.length,checks,filename:download.suggestedFilename(),errors};
  await writeFile('tests/results/originals-browser-results.json',JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));
} catch(error) {
  console.error(await page.locator('body').innerText());console.error(errors);throw error;
} finally {await harness.close();}

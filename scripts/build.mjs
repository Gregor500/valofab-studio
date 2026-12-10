import { build } from 'esbuild';
import { readFile, writeFile, mkdir, cp, readdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {Script} from 'node:vm';

await rm('dist', { recursive: true, force: true });
await mkdir('dist', { recursive: true });
await cp('public', 'dist', { recursive: true });
await cp('src/recovery', 'dist', { recursive: true });
const recoveryWorker = await readFile('src/recovery/recovery-worker.js','utf8');
const recoveryCode = await readFile('src/recovery/recovery.js','utf8');
const recovery = (await readFile('public/recovery.html','utf8')).replace('<script src="recovery.js"></script>',
  `<script>window.__VALOFAB_RECOVERY_WORKER_SOURCE__=${JSON.stringify(recoveryWorker).replaceAll('<','\\u003c')};</script><script>${recoveryCode.replaceAll('</script','<\\/script')}</script>`);
await writeFile('dist/recovery.html',recovery);
const options = {
  bundle: true, minify: true, sourcemap: false, target: ['es2022'], metafile:true,
  legalComments: 'eof', define: { 'process.env.NODE_ENV': '"production"' },
};
const app = await build({ ...options, entryPoints: ['src/main.jsx'], format: 'iife', write: false });
const graph={app:app.metafile.inputs};
let worker = '';
if (existsSync('src/lighting/worker.js')) {
  const result = await build({ ...options, entryPoints: ['src/lighting/worker.js'], format: 'iife', write: false });
  worker = result.outputFiles[0].text;
  graph.lightingWorker=result.metafile.inputs;
  await writeFile('dist/centres-worker.js', worker);
}
let nativeWorker = '';
if (existsSync('src/geometry/native-worker.js')) {
  const result = await build({ ...options, entryPoints: ['src/geometry/native-worker.js'], format: 'iife', write: false });
  nativeWorker = result.outputFiles[0].text;
  graph.nativeWorker=result.metafile.inputs;
  await writeFile('dist/native-worker.js', nativeWorker);
  await cp('src/geometry/vendor', 'dist/native-kernel', { recursive: true });
}
const css = await readFile('src/ui/styles.css', 'utf8');
const font = (await readFile('public/paper-mono.woff2')).toString('base64');
const inlineCSS = css.replaceAll('./paper-mono.woff2', `data:font/woff2;base64,${font}`);
async function notices(directory) {
  let entries=[];
  for (const entry of await readdir(directory,{withFileTypes:true})) {
    const file=path.join(directory,entry.name);
    if(entry.isDirectory()) entries.push(...await notices(file));
    else entries.push(`${file}\n${await readFile(file,'utf8')}`);
  }
  return entries;
}
const licenseTexts = await notices('src/geometry/vendor/licenses');
for (const name of ['react','react-dom','clipper-lib','dxf-parser','@noble/hashes']) {
  for (const filename of ['LICENSE','LICENSE.txt','LICENSE.md']) {
    const file=path.join('node_modules',name,filename);
    if(existsSync(file)){licenseTexts.push(`${name}\n${await readFile(file,'utf8')}`);break;}
  }
}
licenseTexts.unshift('Valofab Studio incorporates the libraries below. Original Valofab source and PaperMono asset provenance: Gregor500/Lighbox-app_V4 at 9e3c74085817d3db7f39ca7f6e58b936cfe630d8. No additional font license is asserted by this distribution.');
const thirdPartyNotices=licenseTexts.join('\n\n');
await writeFile('dist/THIRD_PARTY_NOTICES.txt',thirdPartyNotices);
const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#edf1f2"><title>valofab — Studio</title>
<style>${inlineCSS}</style></head><body><div id="root"></div>
<script type="application/json" id="third-party-notices">${JSON.stringify(thirdPartyNotices).replaceAll('<','\\u003c')}</script>
<script>window.__VALOFAB_WORKER_SOURCE__=${JSON.stringify(worker).replaceAll('<', '\\u003c')};window.__VALOFAB_NATIVE_WORKER_SOURCE__=${JSON.stringify(nativeWorker).replaceAll('<', '\\u003c')};</script>
<script>${app.outputFiles[0].text.replaceAll('</script', '<\\/script')}</script>
</body></html>`;
await writeFile('dist/index.html', html);
const assets = {};
for (const kind of ['smooth','analytic']) {
  if (!existsSync(`src/geometry/vendor/${kind}.wasm`)) continue;
  assets[kind] = {
    wasm: (await readFile(`src/geometry/vendor/${kind}.wasm`)).toString('base64'),
    glue: await readFile(`src/geometry/vendor/${kind}.js`,'utf8'),
  };
}
const bodyEnd=html.lastIndexOf('</body>');
if(bodyEnd<0)throw Error('Missing document body boundary');
const offline = html.slice(0,bodyEnd)+`<script type="application/json" id="native-assets">${JSON.stringify(assets).replaceAll('<','\\u003c')}</script>`+html.slice(bodyEnd);
for(const [name,document,expected] of [['index',html,3],['offline',offline,4],['recovery',recovery,2]]){
  const scripts=[...document.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  if(scripts.length!==expected)throw Error(name+' has unexpected script boundaries');
  for(const [,attributes,source] of scripts)if(!attributes.includes('application/json'))new Script(source,{filename:name+'.inline.js'});
}
await writeFile('dist/Valofab_Studio.html', offline);
const inputs=[...new Set(Object.values(graph).flatMap(entries=>Object.keys(entries)))].sort();
if(inputs.some(file=>file.startsWith('tests/')||file.includes('/reference/')))throw Error('Test/reference code entered the production bundle.');
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
async function assetFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  return (await Promise.all(entries.map(entry => {
    const file = path.join(directory, entry.name);
    return entry.isDirectory() ? assetFiles(file) : file;
  }))).flat().sort();
}
await writeFile('dist/BUILD_MANIFEST.json',JSON.stringify({
  version:JSON.parse(await readFile('package.json','utf8')).version,sourceBaseline:'9e3c74085817d3db7f39ca7f6e58b936cfe630d8',
  lockfileSha256:sha256(await readFile('package-lock.json')),
  firstPartyBundledInputs:inputs.filter(file=>file.startsWith('src/')&&!file.startsWith('src/geometry/vendor/')),
  firstPartyStandaloneInputs:['public/recovery.html','src/recovery/recovery.js','src/recovery/recovery-worker.js','src/ui/styles.css'],
  externalPackages:inputs.filter(file=>!file.startsWith('src/')),
  assets:Object.fromEntries(await Promise.all((await assetFiles('dist')).map(async file=>{const bytes=await readFile(file);return[file,{bytes:bytes.length,sha256:sha256(bytes)}];}))),
},null,2));
console.log(`Built interface: ${(Buffer.byteLength(html) / 1024).toFixed(0)} KiB; complete offline file: ${(Buffer.byteLength(offline)/1024/1024).toFixed(1)} MiB`);


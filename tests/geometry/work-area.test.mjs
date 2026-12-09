import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { build } from 'esbuild';
import DxfParser from 'dxf-parser';
import { createProject } from '../../src/project/index.js';
import { prepareGeometry } from '../../src/geometry/index.js';
import { productionDxf, verifyProductionFile } from '../../src/export/dxf.js';

test('independent DXF reader sees one centred WorkArea reference and labels outside every production family', async () => {
  for (const [setting, width, height] of [['2500x1250', 2500, 1250], ['3000x1500', 3000, 1500]]) {
    const project=createProject({mode:'box'}), editor=project.editors.box;
    editor.workArea=setting;
    editor.manualRearFrameLines=[{start:{x:-100,y:150},end:{x:600,y:150},trimRole:'through'}];
    const model=await prepareGeometry(project);
    for (const family of ['glass','backing','vinyl','supports']) {
      const file=productionDxf(model,family);verifyProductionFile(file);
      const entities=new DxfParser().parseSync(new TextDecoder().decode(file.bytes)).entities;
      const areas=entities.filter(e=>e.layer==='WorkArea');assert.equal(areas.length,1);
      const area=areas[0];assert.equal(area.type,'LWPOLYLINE');assert.equal(area.shape,true);assert.equal(area.vertices.length,4);
      const [a,b,c,d]=area.vertices;assert.equal(b.x-a.x,width);assert.equal(c.y-b.y,height);assert.equal(a.y,b.y);assert.equal(b.x,c.x);assert.equal(c.y,d.y);assert.equal(d.x,a.x);
      const points=model.parts[family].flatMap(p=>p.loops.flatMap(l=>l.points));
      const xs=points.map(p=>family==='glass'?-p.x:p.x), ys=points.map(p=>-p.y);
      assert.equal((a.x+c.x)/2,(Math.min(...xs)+Math.max(...xs))/2);
      assert.equal((a.y+c.y)/2,(Math.min(...ys)+Math.max(...ys))/2);
      const labels=entities.filter(e=>e.layer==='Manufacturing_Info');assert.ok(labels.length);
      assert.ok(labels.every(e=>e.type==='TEXT'&&e.startPoint.y>Math.max(c.y,...ys)));
      assert.ok(labels.some(e=>/Exclude WorkArea from CAM/.test(e.text)));
      const bad=new TextDecoder().decode(file.bytes).replace(/(8\nWorkArea\n100\nAcDbPolyline\n90\n4\n70\n1\n10\n)[^\n]+/, '$1'+(a.x+1));
      assert.notEqual(bad,new TextDecoder().decode(file.bytes));
      assert.throws(()=>verifyProductionFile({...file,bytes:new TextEncoder().encode(bad)}));
    }
  }
});

test('source work-area viewport centres on source, support and hole bounds and includes 100 mm fit margins', async () => {
  const result=await build({entryPoints:[new URL('../../src/ui/PlanViewport.jsx',import.meta.url).pathname],bundle:true,platform:'node',format:'cjs',packages:'external',write:false});
  const module={exports:{}};
  new Function('require','module','exports',result.outputFiles[0].text)(createRequire(import.meta.url),module,module.exports);
  const Viewport=module.exports.default, props={loops:[[{x:0,y:0},{x:500,y:0},{x:500,y:300},{x:0,y:300}]],extraBounds:[{x:-200,y:150},{x:600,y:150},{x:620,y:100}],workArea:'2500x1250'};
  const html=renderToStaticMarkup(React.createElement(Viewport,props));
  assert.match(html,/<rect x="-1040" y="-475" width="2500" height="1250" fill="none"/);
  const view=html.match(/viewBox="([^"]+)"/)[1].split(' ').map(Number);
  assert.ok(view[0]<=-1140&&view[1]<=-575);assert.ok(view[0]+view[2]>=1560&&view[1]+view[3]>=875);
  assert.doesNotMatch(renderToStaticMarkup(React.createElement(Viewport,{...props,workArea:'default'})),/reference work area/);
});

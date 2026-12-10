import test from 'node:test';
import assert from 'node:assert/strict';
import { createProject } from '../../src/project/index.js';
import { buildGeometry, prepareGeometry, paintFaces, parseDxf } from '../../src/geometry/index.js';
import { writeDxf, circleEntity } from '../../src/export/dxf.js';
import { shopDocuments, shopParts } from '../../src/ui/shopDocuments.js';
import { calculateLighting, applyLightingProposal, projectLightingSnapshot } from '../../src/lighting/index.js';
const decode = bytes => new TextDecoder().decode(bytes);
test('fabrication Glass mirrors every outline, bore and rebate shoulder without changing cut geometry', async () => {
  const project = createProject({mode:'box'}), geometry = structuredClone(await prepareGeometry(project));
  const glass = geometry.parts.glass[0];
  glass.bores.push({x:31,y:47,radius:3,diameter:6});
  const before = structuredClone(geometry);
  const result = shopDocuments(project, geometry, {purpose:'fabrication',draft:true});
  const html = decode(result.files.find(file => file.name === 'fabrication.html').bytes);
  const view = html.split('<h2>glass</h2>')[1].split('<h2>backing</h2>')[0];
  assert.match(view, /L-500,0/);
  assert.match(view, /cx="-31" cy="47" r="3"/);
  assert.match(view, /data-operation="rebate-shoulder"/);
  assert.match(view, /L-498,2/);
  assert.match(html, /Glass is shown rear face up, reflected about X=0/);
  assert.match(html, /Remaining skin mm/);
  assert.deepEqual(geometry, before);
});
function completeFacts(project, geometry) {
  const e=project.editors[project.activeMode], parts=shopParts(project,geometry);
  e.shop.orderQuantity=3;
  e.lighting.stockSideConfirmed=true;e.backingDrainage.installationDownDeg=90;
  e.shop.materials=parts.filter(p=>p.role!=='led').map((p,i)=>({id:'mat'+i,componentId:p.partId,role:p.role,material:'Explicit '+p.role,thicknessMm:p.role==='vinyl'?0.2:4}));
  e.shop.finishes=parts.filter(p=>p.role!=='led').map((p,i)=>({id:'finish'+i,componentId:p.partId,face:p.role==='vinyl'?'all':'outer',system:p.role==='vinyl'?'film':'operator supplied finish',color:'#F0F0F0',coats:p.role==='vinyl'?null:1}));
  e.shop.packing=[{id:'package',label:'Assembly kit',parts:parts.filter(p=>p.physical).map(p=>({partId:p.partId,count:1})),widthMm:600,heightMm:400,depthMm:150,protectionAllowanceMm:10,weightG:5000,notes:'Supplied packing drawing'}];
  return parts;
}

test('physical part identities distinguish roles and stay current across preview, exact and factual edits', async()=>{
  const p=createProject({mode:'box'}), preview=buildGeometry(p), exact=await prepareGeometry(p);
  assert.deepEqual(shopParts(p,preview).map(p=>p.partId),shopParts(p,exact).map(p=>p.partId));
  const parts=completeFacts(p,exact), ids=parts.map(p=>p.partId);
  assert.equal(new Set(ids).size,ids.length);
  assert.equal(parts.filter(p=>p.physical).length,3);
  p.editors.box.shop.orderQuantity=8;
  assert.deepEqual(shopParts(p,exact).map(p=>p.partId),ids);
  p.editors.box.boxWidth+=1;
  assert.notDeepEqual(shopParts(p,buildGeometry(p)).map(p=>p.partId),ids);
});

test('one Glass blank, manual quantities and packing receive the order multiplier once', async()=>{
  const p=createProject({mode:'box'}), exact=await prepareGeometry(p);
  completeFacts(p,exact);
  p.editors.box.shop.manualQuantities=[{id:'screws',kind:'fastener',label:'Screws',value:4,unit:'each',reason:'Assembly drawing',sourceIds:['elem_box_perimeter']}];
  const result=shopDocuments(p,exact);
  assert.deepEqual(result.findings,[]);
  assert.equal(result.model.parts.filter(p=>p.role==='glass').length,1);
  assert.equal(result.model.parts.find(p=>p.role==='glass').quantity,3);
  assert.ok(result.model.parts.find(p=>p.role==='glass').operations.length);
  assert.equal(result.model.manualQuantities[0].orderValue,12);
  assert.ok(result.model.packing[0].parts.every(p=>p.count===1&&p.orderCount===3));
  assert.match(decode(result.files.find(f=>f.name==='bom.csv').bytes),/"Screws","fastener","12"/);
  p.editors.box.shop.packing[0].parts[0].count=2;
  assert.ok(shopDocuments(p,exact).findings.some(x=>x.includes('exactly once')));
});

test('selected-color stock replaces generic Vinyl and packing never silently resolves an ambiguous component', async()=>{
  const p=createProject({mode:'box'}), e=p.editors.box;
  e.vinylRegions=[{color:'#FF0000',elements:paintFaces(buildGeometry(p).source)}];
  const exact=await prepareGeometry(p), parts=completeFacts(p,exact);
  const report=shopDocuments(p,exact);
  assert.equal(report.model.parts.filter(p=>p.role==='vinyl').length,1);
  assert.equal(report.model.film.length,1);
  assert.equal(report.model.film[0].color,'#FF0000');
  const backing=parts.find(p=>p.role==='backing'), member=e.shop.packing[0].parts.find(p=>p.partId===backing.partId);
  member.partId=backing.aliases[0];
  assert.equal(shopDocuments(p,exact).model.packing[0].parts.find(p=>p.partId===backing.partId).count,1);
  member.partId='elem_box_perimeter';
  assert.ok(shopDocuments(p,exact).findings.some(x=>x.includes('reselect the exact physical part')));
});

test('unknown quantities remain null and incomplete packing facts do not become implied stock or weight', async()=>{
  const p=createProject({mode:'box'}), exact=await prepareGeometry(p);completeFacts(p,exact);
  const e=p.editors.box;e.shop.orderQuantity=null;e.shop.packing[0].weightG=null;e.shop.materials[0].thicknessMm=null;
  const result=shopDocuments(p,exact,{draft:true});
  assert.equal(result.complete,false);
  assert.ok(result.model.parts.every(p=>p.quantity===null));
  assert.ok(result.model.packing[0].parts.every(p=>p.orderCount===null));
  assert.ok(result.findings.some(x=>x.includes('protection and weight')));
  assert.ok(result.files.filter(f=>f.name.endsWith('.html')).every(f=>decode(f.bytes).includes('DRAFT · NONCUT')));
  assert.ok(!result.files.some(f=>f.name.endsWith('.dxf')));
});

test('LED Off suppresses linked active quantities, packing and routes while retaining independent facts and saved intent', async()=>{
  const p=createProject({mode:'box'}), e=p.editors.box;e.lighting.enabled=true;
  let geometry=buildGeometry(p), options={snapshot:projectLightingSnapshot(p,geometry),depthMm:100};
  e.lighting=applyLightingProposal(e.lighting,calculateLighting(e.lighting,geometry.parts.backing,options),geometry.parts.backing,options);
  geometry=await prepareGeometry(p);const parts=completeFacts(p,geometry);
  e.shop.manualQuantities=[{id:'led-driver',kind:'driver',label:'Driver',value:1,unit:'each',reason:'Supplied device',sourceIds:['source']},{id:'independent',kind:'fastener',label:'Hook',value:2,unit:'each',reason:'Installation drawing',sourceIds:['elem_box_perimeter']}];
  const provenance={kind:'operator',method:null};
  e.installation.routes=[{id:'dependent',componentId:'elem_box_perimeter',start:{kind:'module',id:e.lighting.modules[0].id},end:{kind:'free',point:{x:123,y:234}},waypoints:[],provenance,label:'LED route'},{id:'independent-route',componentId:'elem_box_perimeter',start:{kind:'free',point:{x:10,y:15}},end:{kind:'free',point:{x:20,y:25}},waypoints:[],provenance,label:'Reference route'}];
  assert.equal(parts.filter(p=>p.role==='led').length,e.lighting.modules.length);
  e.lighting.enabled=false;const saved=structuredClone(p), off=shopDocuments(p,buildGeometry(p),{draft:true});
  assert.ok(!off.model.parts.some(p=>p.role==='led'));
  assert.deepEqual(off.model.manualQuantities.map(q=>q.id),['independent']);
  assert.ok(off.model.packing.every(g=>g.parts.every(p=>!p.partId.startsWith('led:'))));
  const svg=decode(off.files.find(f=>f.name==='installation-reference.svg').bytes);
  assert.match(svg,/10,-15 20,-25/);assert.doesNotMatch(svg,/123,-234/);
  assert.deepEqual(p,saved);
  e.lighting.stockSide='back-exterior';
  assert.match(decode(shopDocuments(p,buildGeometry(p),{draft:true}).files.find(f=>f.name==='installation-reference.svg').bytes),/490,-15 480,-25/);
});

test('verified native stock quantities use full circular area enclosures instead of sampled preview area', async()=>{
  const project=createProject({mode:'letter'}), editor=project.editors.letter;
  editor.borders=parseDxf(decode(writeDxf([circleEntity({x:100,y:100},50,'Art')]))).borders;
  editor.isImported=true;
  const geometry=await prepareGeometry(project), backing=shopParts(project,geometry).find(p=>p.role==='backing'), radius=geometry.parts.backing[0].loops[0].native.spans[0].curve.radius;
  assert.equal(backing.areaBasis,'native-area-enclosure');
  assert.ok(backing.areaBoundsMm2[0]<=Math.PI*radius**2&&backing.areaBoundsMm2[1]>=Math.PI*radius**2);
  assert.ok(backing.areaBoundsMm2[1]-backing.areaBoundsMm2[0]<=0.01);
});

test('body and support lengths remain descriptive and printable reference files retain datum, scale, identity and packing context', async()=>{
  const project=createProject({mode:'box',name:'Reference <assembly>'}), editor=project.editors.box;
  editor.manualRearFrameLines=[{start:{x:20,y:150},end:{x:480,y:150},trimRole:'through'}];
  const geometry=await prepareGeometry(project), parts=completeFacts(project,geometry), body=parts.find(p=>p.role==='body'), support=parts.find(p=>p.role==='rear-support');
  assert.equal(body.physical,false);assert.equal(body.perimeterMm,2*(496+296));
  assert.equal(support.physical,false);assert.equal(support.quantityPerAssembly,null);assert.equal(support.areaMm2,null);
  assert.equal(support.perimeterMm,Math.hypot(support.part.guides[0].b.x-support.part.guides[0].a.x,support.part.guides[0].b.y-support.part.guides[0].a.y));
  assert.ok(editor.shop.packing[0].parts.every(p=>!p.partId.startsWith('rear-support:')));
  const result=shopDocuments(project,geometry,{draft:true}), file=name=>decode(result.files.find(f=>f.name===name).bytes);
  for(const name of ['film.svg','installation-reference.svg']) {
    const svg=file(name);assert.match(svg,/<text[^>]+>DRAFT · NONCUT · Reference &lt;assembly&gt;/);
    assert.ok(svg.includes(project.id));assert.ok(svg.includes(project.updatedAt));
    assert.match(svg,/width="[\d.]+mm" height="[\d.]+mm"/);assert.match(svg,/verify print scale/);
  }
  assert.match(file('film.svg'),/Registration [\d.-]+, [\d.-]+ mm/);
  assert.match(file('bom.csv'),/"body-length","4752","mm"/);
  assert.match(file('fabrication.html'),/Backing outside and cutout perimeters; no forming or strip count/);
  assert.match(file('fabrication.html'),/Finished support centreline; no stock allowance or machine cut list/);
  assert.match(file('packing.html'),/Package member geometry/);assert.match(file('packing.html'),/Member world bounds: 500 × 300 mm/);
});

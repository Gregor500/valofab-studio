import test from 'node:test';
import assert from 'node:assert/strict';
import * as actual from '../../src/lighting/print.js';
import * as original from './print-original-oracle.mjs';
import { createAnnotations } from '../../src/lighting/annotations.js';

const ring = (x, y, w, h) => [{x,y}, {x:x+w,y}, {x:x+w,y:y+h}, {x,y:y+h}];
const model = createAnnotations(
  [{id:'body',outer:ring(-12.345678,3.456789,450,560),holes:[ring(40,40,30,30)],obstacles:[ring(100,50,5,5)]}],
  [{key:'one',componentId:'body',x:10,y:15,angle:37,pinned:true},{key:'two',componentId:'body',x:80,y:160,angle:-11}],
  {length:35,width:12},
  [{key:'route',moduleKeys:['one','two'],paths:[[{x:10,y:15},{x:80,y:160}]]}],
  [{anchor:{id:'entry'},point:{x:6,y:3.456789}},{anchor:{id:'unknown'},point:null}],
  {one:'M "1" & <source>',two:'M2'},
  {x:-30,y:-20,width:17,height:24},
);
model.qualificationNotes=['Check "gland" & seal', '<not a cut file>'];
for (const side of ['front-interior','back-exterior']) for (const confirmed of [false,true]) {
  test(`stock renderer remains byte-identical with routes, entries, envelope and notes: ${side}, ${confirmed}`, () => {
    assert.deepEqual(actual.annotationBounds(model,side),original.annotationBounds(model,side));
    assert.equal(actual.annotationMarkup(model,side),original.annotationMarkup(model,side));
    assert.equal(actual.draftSVG(model,side,confirmed),original.draftSVG(model,side,confirmed));
    assert.equal(actual.draftPrintHTML(model,side,confirmed),original.draftPrintHTML(model,side,confirmed));
  });
}
test('empty references and the original 256-page refusal remain unchanged', () => {
  const empty=createAnnotations([],[],{length:1,width:1},[],[]);
  assert.equal(actual.draftSVG(empty,'front-interior'),original.draftSVG(empty,'front-interior'));
  assert.equal(actual.draftPrintHTML(empty,'front-interior'),original.draftPrintHTML(empty,'front-interior'));
  const huge={...empty,domains:[{id:'large',outer:ring(0,0,100000,100000),holes:[]}]};
  assert.throws(()=>actual.draftPrintHTML(huge,'front-interior'),/256-page cap/);
  assert.throws(()=>original.draftPrintHTML(huge,'front-interior'),/256-page cap/);
});

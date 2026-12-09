import test from 'node:test';
import assert from 'node:assert/strict';
import fixtures from './source-fixtures.json' with {type:'json'};
import {generateCentres} from '../../src/lighting/generateCentres.js';
import {computeLighting} from '../../src/lighting/engine.js';
import {computeMetricDocument} from '../../src/lighting/metric/document.js';
const clean=value=>Array.isArray(value)?value.map(clean):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).filter(([key])=>key!=='elapsedMs').map(([key,v])=>[key,clean(v)])):value;
// Old placeAdaptive fixtures describe the superseded source branch. Current
// mapped/practical differential fixtures exercise the actual accepted UI path.
for(const fixture of fixtures.examples.filter(fixture=>!fixture.id.startsWith('adaptive-')))test(`source parity: ${fixture.id}`,()=>{
  let actual;
  if(fixture.kind==='centres'){
    try {actual=generateCentres(fixture.input.parts,fixture.input.pitchMm??fixture.input.pitch).map(({id,...point})=>point);}
    catch(error){actual={error:error.message};}
  }else if(fixture.kind==='legacy')actual=clean(computeLighting(fixture.input));
  else actual=clean(computeMetricDocument(fixture.input.snapshot,fixture.input.intent,10000));
  assert.deepEqual(actual,fixture.expected);
});

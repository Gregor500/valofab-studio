import test from 'node:test';
import assert from 'node:assert/strict';
import {ProjectStore,createProject,serializePortable,parsePortable} from '../../src/project/index.js';
test('version portable copies restore the chosen snapshot while deletion preserves current job and originals',()=>{
 const store=new ProjectStore(createProject({mode:'box',name:'Version test'}));
 const first=store.addVersion('First');store.updateEditor('Widen',e=>{e.boxWidth=700;});store.addVersion('Second');
 const before=structuredClone(store.portable),selected=store.versions.find(v=>v.id===first);
 const copy=parsePortable(serializePortable({...structuredClone(store.portable),...structuredClone(selected.snapshot),revisions:[]},{kind:'current'}));
 assert.equal(copy.project.editors.box.boxWidth,500);assert.equal(copy.revisions.length,0);assert.equal(store.snapshot.editors.box.boxWidth,700);
 assert.equal(store.deleteVersion(first),true);assert.equal(store.versions.length,1);assert.deepEqual(store.portable.project,before.project);assert.deepEqual(store.portable.provenance,before.provenance);
 assert.equal(store.deleteVersion(first),false);assert.equal(parsePortable(serializePortable(store.portable)).revisions.length,1);
});

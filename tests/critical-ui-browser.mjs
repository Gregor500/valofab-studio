import assert from 'node:assert/strict';
import { writeFile, mkdir } from 'node:fs/promises';
import { browserHarness } from './browser-helpers.mjs';
import { createProject } from '../src/project/index.js';
import { starterJoint, editPart, partControls } from '../src/profile/index.js';
import { buildGeometry, paintFaces } from '../src/geometry/index.js';

const h = await browserHarness(), checks = [], errors = [];
const page = await h.browser.newPage({ viewport: { width: 1440, height: 1000 } });
page.setDefaultTimeout(10000);
page.on('pageerror', error => errors.push(error.message));
const check = (name, result) => { assert.ok(result, name); checks.push(name); };
const state = () => page.evaluate(() => structuredClone(window.__VALOFAB__.store.getSnapshot()));
const active = async () => { const p = await state(); return p.editors[p.activeMode]; };
const replace = project => page.evaluate(p => window.__VALOFAB__.store.replace(p), project);
const setup = (recipe='P4') => {
  const project = createProject({mode:'letter'});
  project.editors.letter.joint = starterJoint(recipe);
  return project;
};
try {
  await page.goto(h.url);
  await page.waitForFunction(() => window.__VALOFAB__ && document.querySelector('.save-status')?.textContent === 'Saved on this device');
  for (const recipe of ['P6_STEP','P6_SLOT_STRIP','P6_SLOT_METAL']) {
    await replace(setup(recipe));
    await page.waitForFunction(code => document.querySelector('.construction-card .badge')?.textContent === code,recipe.replaceAll('_',' '));
    const lengths = await page.locator('.output-card svg[aria-label="Glass"] path[stroke="#c18e43"]').evaluateAll(paths => {
      const guides = window.__VALOFAB__.getModel().parts.glass.flatMap(part => part.guides);
      return paths.map((path,i) => ({ actual:path.getTotalLength(), expected:guides[i].points.reduce((length,p,j,points) => {const next=points[(j+1)%points.length];return length+Math.hypot(next.x-p.x,next.y-p.y);},0) }));
    });
    assert.equal(lengths.length,2,recipe+' has one perimeter and one star guide');
    assert.ok(lengths.every(({actual,expected}) => Math.abs(actual-expected)<0.01),recipe+' draws the complete closing edges of both reference loops');
  }
  check('all P6 closed reference loops include the rectangle right edge and star closing flank',true);
  const openGuide = createProject({mode:'letter'});
  openGuide.editors.letter.manualRearFrameLines = [{start:{x:10,y:15},end:{x:80,y:125},trimRole:'through'}];
  await replace(openGuide);
  await page.getByRole('button',{name:'Artwork & colors',exact:true}).click();
  const openLength = await page.locator('svg[aria-label="Source artwork"] path[stroke="#c18e43"]').evaluateAll(paths => paths.map(path => path.getTotalLength()));
  check('genuine open support guides retain their single open segment',openLength.length===1 && Math.abs(openLength[0]-Math.hypot(70,110))<0.01);
  await page.getByRole('button',{name:'Close dialog',exact:true}).click();
  await replace(setup());
  await page.getByRole('combobox', {name:'Joint lighting', exact:true}).selectOption('FRONT_PLUS_HALO');
  check('halo variant is authorable in the core section', (await active()).joint.lighting === 'FRONT_PLUS_HALO' && (await active()).joint.S === 20);
  await page.getByRole('button', {name:'Settings', exact:true}).click();
  await page.getByText('Measured process records', {exact:true}).click();
  check('halo supplier and standoff records are reachable', await page.getByRole('textbox', {name:'Transparent rear stock / supplier specification', exact:true}).count() === 1 && await page.getByRole('textbox', {name:'Installation standoff and wall fixing record',exact:true}).count() === 1);
  const supplier = page.getByRole('textbox', {name:'Cap metal lot and gauge record',exact:true});
  await supplier.fill('bad<reference');
  await supplier.press('Tab');
  check('blur stages process text without committing partial records', !(await active()).jointProcess);
  await page.getByRole('button', {name:'Save process record',exact:true}).click();
  check('invalid reference cannot enter a committed process record', !(await active()).jointProcess && (await page.locator('.settings-drawer').innerText()).includes('Invalid joint process field'));
  await supplier.fill('LOT-2026-42');
  await supplier.press('Tab');
  const thickness = page.getByRole('textbox', {name:'Measured cap gauge',exact:true});
  await thickness.fill('1e');
  await thickness.press('Tab');
  await page.getByRole('button', {name:'Save process record',exact:true}).click();
  check('unfinished numeric process field blocks whole-record Save', !(await active()).jointProcess && await thickness.getAttribute('aria-invalid') === 'true');
  await thickness.fill('1.');
  await thickness.press('Tab');
  const historyBefore = await page.evaluate(() => window.__VALOFAB__.store.history.length);
  await page.getByRole('button', {name:'Save process record',exact:true}).click();
  const record = (await active()).jointProcess;
  check('complete process record commits atomically', record.capStockRef === 'LOT-2026-42' && record.capGaugeMm === 1 && await page.evaluate(() => window.__VALOFAB__.store.history.length) === historyBefore + 1);
  await supplier.fill('unfinished replacement');
  await supplier.press('Escape');
  check('Escape restores text without changing committed evidence', (await active()).jointProcess.capStockRef === 'LOT-2026-42' && await supplier.inputValue() === 'LOT-2026-42');
  await page.getByRole('button', {name:'Close settings',exact:true}).click();
  await page.locator('[data-profile-id="P4"] .profile-card-select').click();
  check('selecting the current profile preserves measured process evidence', JSON.stringify((await active()).jointProcess) === JSON.stringify(record));

  await replace(setup('P01'));
  const section = page.locator('.section-editor');
  await section.getByRole('combobox', {name:'Selected section part',exact:true}).selectOption('body');
  await section.getByRole('group', {name:'Radial held reference',exact:true}).getByRole('button', {name:'Right',exact:true}).click();
  const baseline = (await active()).joint;
  const control = partControls(baseline, 'body', {u:1,z:0}).find(c => c.kind === 'size' && c.axis === 'u');
  const handle = section.getByRole('button', {name:'Resize Metal return horizontally',exact:true});
  await handle.focus();
  await handle.press('ArrowLeft');
  assert.deepEqual((await active()).joint, editPart(baseline, {part:'body',axis:'u',kind:'size',anchor:1,value:control.value + 0.1}).intent);
  check('focused resize keyboard gesture honors its held right reference', true);
  await section.getByRole('combobox', {name:'Selected section part',exact:true}).selectOption('front');
  await section.getByRole('button', {name:/^Edit Front thickness:/}).click();
  const inline = section.getByRole('textbox', {name:'Section T_f',exact:true});
  await inline.fill('8');
  await page.evaluate(() => {
    const store = window.__VALOFAB__.store;
    store.updateEditor('A to B', e => { e.sideDepth += 1; });
    store.updateEditor('B to A', e => { e.sideDepth -= 1; });
  });
  await inline.press('Enter');
  check('identical-section A–B–A ownership change cannot revive an old inline draft', (await active()).joint.T_f !== 8 && (await section.innerText()).includes('section changed'));
  await inline.press('Escape');

  const colored = createProject({mode:'letter'});
  colored.editors.letter.vinylRegions = [{color:'#FF0000',elements:paintFaces(buildGeometry(colored).source)}];
  await replace(colored);
  const originalColors = JSON.stringify((await active()).vinylRegions);
  await page.getByRole('button', {name:'Artwork & colors',exact:true}).click();
  await page.locator('.shape-list .shape-row').first().click();
  await page.getByRole('button', {name:'Make hole / excluded',exact:true}).click();
  check('changing one source role retains saved color assignments for review', JSON.stringify((await active()).vinylRegions) === originalColors);
  await page.getByRole('button', {name:'Close dialog',exact:true}).click();
  await replace(createProject({mode:'box'}));
  await page.getByRole('button', {name:'Backing & supports',exact:true}).click();
  await page.getByRole('button', {name:'Cable holes',exact:true}).click();
  await page.getByRole('textbox', {name:'Diameter',exact:true}).fill('1e');
  page.once('dialog', dialog => dialog.dismiss());
  await page.getByRole('button', {name:'Cancel',exact:true}).click();
  check('invalid staged backing input requires explicit discard before closing', await page.locator('dialog[open]').count() === 1);
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', {name:'Cancel',exact:true}).click();
  check('confirmed discard closes backing without changing saved geometry', (await active()).backingEntries.holes.length === 0 && await page.locator('dialog[open]').count() === 0);
  check('critical UI flows emit no uncaught application errors', errors.length === 0);
  console.log(JSON.stringify({passed:checks.length,checks,errors},null,2));
} catch (error) {
  console.error(await page.locator('body').innerText());
  console.error({checks,errors});
  throw error;
} finally {
  await mkdir('tests/results', {recursive:true});
  await writeFile('tests/results/critical-ui-browser.json', JSON.stringify({passed:checks.length,checks,errors},null,2));
  await h.close();
}

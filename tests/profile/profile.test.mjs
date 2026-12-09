#!/usr/bin/env node
/** Executable profile-parity tests: candidate must export specified pure functions. */
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { deepStrictEqual } from 'node:assert/strict';
import { adapterModule, compare, data, flag } from './common.mjs';
const api = await adapterModule(flag('adapter', fileURLToPath(new URL('../../src/profile/index.js', import.meta.url))));
for (const name of ['resolveProfile', 'outputOrigins', 'partControls', 'editDimension', 'editPart']) {
  if (typeof api[name] !== 'function') throw Error(`Missing adapter function: ${name}`);
}
const references = data('profile_reference_fixtures.json').profiles;
const cases = data('profile_edit_cases.json').cases;
const byRecipe = new Map(references.map(x => [x.recipe, x.intent]));
for (const ref of references) {
  test(`${ref.recipe}: full nominal section`, async () => {
    const intent = structuredClone(ref.intent);
    compare(await api.resolveProfile(intent), ref.result, ref.recipe);
    deepStrictEqual(intent, ref.intent, 'resolver must not mutate authored input');
  });
  test(`${ref.recipe}: all named output origins`, async () => {
    compare(await api.outputOrigins(structuredClone(ref.intent)), ref.outputOrigins, ref.recipe + '.origins');
  });
  for (const part of ref.parts)
    for (const entry of part.references) {
      test(`${ref.recipe}: ${part.part} anchors (${entry.u},${entry.z})`, async () => {
        compare(await api.partControls(structuredClone(ref.intent), part.part, { u: entry.u, z: entry.z }), entry.controls, `${ref.recipe}.${part.part}.${entry.u}.${entry.z}`);
      });
    }
}
for (const c of cases) {
  test(`inverse ${c.id}`, async () => {
    const source = structuredClone(c.input ?? byRecipe.get(c.recipe));
    if (!source) throw Error(`Fixture ${c.id} has no input or recipe`);
    const before = structuredClone(source);
    const observed = c.operation === 'editDimension' ? await api.editDimension(source, c.field, c.value) : await api.editPart(source, c.edit);
    compare(observed, c.result, c.id);
    deepStrictEqual(source, before, `${c.id}: editing mutated authored input`);
    if (c.derived) {
      if (!observed.ok) throw Error('Derived proof requested for rejected edit');
      compare(await api.resolveProfile(observed.intent), c.derived, c.id + '.derived');
    }
  });
}

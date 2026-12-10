import test from 'node:test';
import assert from 'node:assert/strict';
import { createProject, ProjectStore } from '../../src/project/index.js';
import { invalidateChangedBackingEntries } from '../../src/project/entryHoleSettings.js';
import { invalidateChangedDrainage, invalidateChangedEngraving, invalidateChangedLightingAcceptance } from '../../src/project/lightingLifecycle.js';

const approved = () => {
  const p = createProject({ mode: 'box' });
  for (const mode of ['letter', 'box']) {
    const e = p.editors[mode];
    e.backingEntries = {
      enabled: true,
      holes: [
        { id: 'entry', componentId: 'elem_box_perimeter', x: 20, y: 30, diameterMm: 8, clearanceMm: 3, installationDiameterMm: null, installationUnknown: true, confirmationDigest: 'approved-entry' },
      ],
    };
    e.backingDrainage = {
      enabled: true,
      installationDownDeg: 90,
      cutouts: [
        { id: 'drain', preDrainageComponentId: 'elem_box_perimeter', x: 30, y: 40, angleDeg: 0, widthMm: 8, depthMm: 4, shape: 'rectangular-edge-notch', confirmationDigest: 'approved-drain' },
      ],
    };
    e.ledEngraving.faceConfirmed = true;
    e.lighting.acceptedDigest = 'approved-lighting';
  }
  return p;
};

test('entry approval preserves confirmation/view-only changes and revokes across the original whole-project scope', () => {
  const before = approved(),
    after = structuredClone(before);
  after.updatedAt = '2026-12-10T00:00:00.000Z';
  after.editors.box.currentView = 'backing';
  after.editors.box.backingEntries.holes[0].confirmationDigest = 'replacement-review';
  assert.equal(invalidateChangedBackingEntries(before, after), after);
  after.editors.box.boxWidth++;
  const result = invalidateChangedBackingEntries(before, after);
  assert.equal(result.editors.box.backingEntries.holes[0].confirmationDigest, null);
  assert.equal(result.editors.letter.backingEntries.holes[0].confirmationDigest, null);
  assert.equal(before.editors.box.backingEntries.holes[0].confirmationDigest, 'approved-entry');
});

test('drainage and engraving keep distinct per-mode physical scopes and annotation exemptions', () => {
  const before = approved(),
    after = structuredClone(before);
  after.editors.box.shop.manual = [];
  after.editors.box.currentView = 'vinyl';
  assert.equal(invalidateChangedDrainage(before, after), after);
  assert.equal(invalidateChangedEngraving(before, after), after);
  after.editors.box.boxWidth++;
  const drainage = invalidateChangedDrainage(before, after),
    engraving = invalidateChangedEngraving(before, after);
  assert.equal(drainage.editors.box.backingDrainage.cutouts[0].confirmationDigest, null);
  assert.equal(drainage.editors.letter.backingDrainage.cutouts[0].confirmationDigest, 'approved-drain');
  assert.equal(engraving.editors.box.ledEngraving.faceConfirmed, false);
  assert.equal(engraving.editors.letter.ledEngraving.faceConfirmed, true);
});

test('generic commands cannot mint an acceptance receipt; audited Apply cannot cover an unrelated physical edit', () => {
  const before = approved(),
    after = structuredClone(before);
  after.editors.box.lighting.acceptedDigest = 'new-audited-receipt';
  assert.equal(invalidateChangedLightingAcceptance(before, after).editors.box.lighting.acceptedDigest, null);
  assert.equal(invalidateChangedLightingAcceptance(before, after, 'box').editors.box.lighting.acceptedDigest, 'new-audited-receipt');
  after.editors.box.boxWidth++;
  assert.equal(invalidateChangedLightingAcceptance(before, after, 'box').editors.box.lighting.acceptedDigest, null);
});

test('committed edits and history cannot resurrect stale physical confirmations, and undo retains saved versions', async () => {
  const store = new ProjectStore(approved());
  const { id: version } = await store.checkpoint('Before physical edit', async () => {});
  store.updateEditor('Change physical width', e => {
    e.boxWidth++;
  });
  const check = () => {
    const e = store.snapshot.editors.box;
    assert.equal(e.backingEntries.holes[0].confirmationDigest, null);
    assert.equal(e.backingDrainage.cutouts[0].confirmationDigest, null);
    assert.equal(e.ledEngraving.faceConfirmed, false);
    assert.equal(e.lighting.acceptedDigest, null);
    assert.ok(store.versions.some(v => v.id === version));
  };
  check();
  store.undo();
  check();
  store.redo();
  check();
});

test('audited feature publication may replace only its operand receipt, never its request or other physical settings', () => {
  const before = approved();
  before.editors.box.ledManufacturing = { version: 1, request: { marks: true, mounting: false, cable: false }, applied: null };
  const after = structuredClone(before);
  after.editors.box.ledManufacturing.applied = { sourceDigest: 'new-audited-operands' };
  after.editors.box.lighting.acceptedDigest = 'new-audited-receipt';
  assert.equal(invalidateChangedLightingAcceptance(before, after, 'box').editors.box.lighting.acceptedDigest, null);
  assert.equal(invalidateChangedLightingAcceptance(before, after, 'box', true).editors.box.lighting.acceptedDigest, 'new-audited-receipt');
  assert.equal(invalidateChangedLightingAcceptance(before, after, undefined, true).editors.box.lighting.acceptedDigest, null);
  after.editors.box.ledManufacturing.request.cable = true;
  assert.equal(invalidateChangedLightingAcceptance(before, after, 'box', true).editors.box.lighting.acceptedDigest, null);
  after.editors.box.ledManufacturing.request.cable = false;
  after.editors.box.boxWidth++;
  assert.equal(invalidateChangedLightingAcceptance(before, after, 'box', true).editors.box.lighting.acceptedDigest, null);
});

test('current staged Backing approval preserves only the exact authorized mode and feature digests', () => {
  const store = new ProjectStore(approved());
  store.updateEditor(
    'Apply checked backing stage',
    e => {
      e.backingEntries.holes[0].x++;
      e.backingEntries.holes[0].confirmationDigest = 'current-entry';
      e.backingEntries.holes.push({ ...e.backingEntries.holes[0], id: 'other', confirmationDigest: 'stale-entry' });
      e.backingDrainage.cutouts[0].x++;
      e.backingDrainage.cutouts[0].confirmationDigest = 'current-drain';
    },
    { acceptedBacking: { mode: 'box', entries: 'current-entry', drainage: 'current-drain' } },
  );
  const p = store.snapshot;
  assert.equal(p.editors.box.backingEntries.holes[0].confirmationDigest, 'current-entry');
  assert.equal(p.editors.box.backingEntries.holes[1].confirmationDigest, null);
  assert.equal(p.editors.box.backingDrainage.cutouts[0].confirmationDigest, 'current-drain');
  assert.equal(p.editors.letter.backingEntries.holes[0].confirmationDigest, null);
  store.updateEditor('Ordinary physical edit', e => {
    e.boxWidth++;
  });
  assert.equal(store.snapshot.editors.box.backingEntries.holes[0].confirmationDigest, null);
  assert.equal(store.snapshot.editors.box.backingDrainage.cutouts[0].confirmationDigest, null);
});

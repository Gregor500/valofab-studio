import test from 'node:test';
import assert from 'node:assert/strict';
import * as actual from '../../src/geometry/frame.js';
import * as original from './frame-original-oracle.mjs';

const line = (ax, ay, bx, by, trimRole = 'through') => ({ start: { x: ax, y: ay }, end: { x: bx, y: by }, trimRole });
const connected = [line(0, 0, 100, 0), line(25, 0.3, 25, 70, 'trimmed'), line(100.3, 0.3, 120, 60), line(50, 0.5, 50, 90), line(75, 0.50001, 75, 100), line(110, 0, 110, 40)];

test('member translation preserves physical attachments, tolerance offsets and segment limits exactly', () => {
  const before = structuredClone(connected), next = line(12, 17, 112, 17);
  assert.deepEqual(actual.moveFrameLineWithAttachments(before, 0, next), original.moveFrameLineWithAttachments(before, 0, next));
  const moved = actual.moveFrameLineWithAttachments(before, 0, next);
  assert.deepEqual(moved[1].start, { x: 37, y: 17.3 });
  assert.deepEqual(moved[4], before[4]);
  assert.deepEqual(moved[5], before[5]);
  assert.deepEqual(before, connected);
  const degenerate = [line(2, 2, 2, 2), line(2, 2, 8, 8)];
  assert.deepEqual(actual.moveFrameLineWithAttachments(degenerate, 0, line(5, 5, 5, 5)), original.moveFrameLineWithAttachments(degenerate, 0, line(5, 5, 5, 5)));
});

test('endpoint edit interpolates attached segment endpoints and snaps coincident joints, with explicit Alt detach', () => {
  for (const endpoint of ['start', 'end']) for (const detach of [false, true]) for (const tolerance of [0, 0.5, 1]) {
    const point = { x: 143, y: 29 };
    assert.deepEqual(actual.editFrameEndpointWithAttachments(connected, 0, endpoint, point, detach, tolerance), original.editFrameEndpointWithAttachments(connected, 0, endpoint, point, detach, tolerance));
  }
  const detached = actual.editFrameEndpointWithAttachments(connected, 0, 'end', { x: 125, y: 20 }, true);
  assert.deepEqual(detached.slice(1), connected.slice(1));
  assert.equal(actual.editFrameEndpointWithAttachments(connected, 0, 'end', { x: NaN, y: 0 }), connected);
});

test('Near / Ortho / increment resolver matches original projected-member and axis-guide priority', () => {
  const lines = [...connected, line(150, -30, 190, 130), line(-40, 100, 80, 100), line(250, -20, 250, 140), line(10, -70, 10, -70)];
  let state = 0x79834;
  const random = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 2 ** 32; };
  for (let i = 0; i < 400; i++) {
    const point = { x: -60 + random() * 350, y: -90 + random() * 250 }, anchor = i % 3 ? { x: 0, y: 0 } : undefined;
    const options = { ortho: i % 2 === 0, near: i % 7 !== 0, increment: i % 5 === 0 ? 10 : 0, excludeLineIndex: i % 4 === 0 ? 0 : undefined };
    assert.deepEqual(actual.resolveFrameSnap(lines, point, anchor, options), original.originalSnap(lines, point, anchor, options), `original snap ${i}`);
  }
  const priorityLines = [line(0, 0, 100, 0), line(30, 100, 30, 200)];
  assert.equal(actual.resolveFrameSnap(priorityLines, { x: 31, y: 5 }, undefined, { ortho: false }).target.kind, 'line');
  assert.equal(actual.resolveFrameSnap(priorityLines, { x: 31, y: 50 }, undefined, { ortho: false }).target.kind, 'guide');
  assert.deepEqual(actual.resolveFrameSnap(priorityLines, { x: 32, y: 60 }, { x: 0, y: 60 }).point, { x: 30, y: 60 });
});

test('drag previews always use pointer-down geometry and match original constrained moves and detached endpoints', () => {
  const lines = [...connected, line(50, 17, 70, 50)];
  for (const kind of ['move', 'start', 'end']) for (const detachEndpoint of [false, true]) for (const point of [{ x: 45, y: 17 }, { x: 50, y: 35 }, { x: 130, y: 24 }]) {
    const state = { originalLines: lines, index: 0, kind, pointerStart: { x: 50, y: 0 }, detachEndpoint };
    const anchor = kind === 'move' ? undefined : lines[0][kind === 'start' ? 'end' : 'start'];
    const snap = kind === 'move' ? { point, target: null } : original.originalSnap(lines, point, anchor, { excludeLineIndex: 0 });
    const expected = original.applyFrameDragUpdate(state, original.buildConstrainedDragLine(snap.point, state, !!snap.target));
    const result = actual.dragFrameLines(lines, 0, kind === 'move' ? undefined : kind, state.pointerStart, point, detachEndpoint);
    assert.deepEqual(result, expected);
    if (kind === 'move') assert.deepEqual(result.at(-1), lines.at(-1), 'crossed unrelated endpoint never attaches');
  }
});

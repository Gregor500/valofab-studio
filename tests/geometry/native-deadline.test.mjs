import test from 'node:test';
import assert from 'node:assert/strict';
import { createProject } from '../../src/project/index.js';
import { prepareGeometry } from '../../src/geometry/core.js';
import { runNativeTask, isVerifiedGeometry, resetNativePreparation } from '../../src/geometry/native-client.js';
import { advanceNativePhase, checkDeadline, deadlineAfter, nativeNow, resultDigest } from '../../src/geometry/native-protocol.js';
import { writeDxf, circleEntity } from '../../src/export/dxf.js';
import { makePacket } from '../../src/export/core.js';

const previousSelf = globalThis.self;
globalThis.self = {};
await import('../../src/geometry/native-worker.js');
const workerHandler = self.onmessage;
globalThis.self = previousSelf;
const text = new TextDecoder().decode(writeDxf([circleEntity({ x: 100, y: 100 }, 50, 'Artwork')]));

// These adversarial transport fixtures use a manually controlled worker. Successful
// model/packet fixtures still come from the real producer and independent verifier.
// Separate critical tests exercise the real worker adapter without this control.
function fixture(t) {
  const epoch = 1800000000000, dateNow = Date.now, performanceDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'performance');
  const oldWorker = globalThis.Worker, oldDocument = globalThis.document, oldSelf = globalThis.self;
  let elapsed = 0, wall = 0, origin = 0, startDelay = 0;
  const workers = [], clock = {
    set(ms, wallMs = ms) { elapsed = ms; wall = wallMs; },
    workerOrigin(ms) { origin = ms; },
    delayConstruction(ms) { startDelay = ms; },
  };
  Object.defineProperty(globalThis, 'performance', { configurable: true, value: { get timeOrigin() { return epoch + origin; }, now: () => elapsed - origin } });
  Date.now = () => epoch + wall;
  globalThis.document = { baseURI: 'https://app.test/' };
  globalThis.Worker = class {
    terminated = false;
    constructor() { workers.push(this); elapsed += startDelay; wall += startDelay; }
    postMessage(data) { this.data = structuredClone(data); }
    emit(reply) { this.onmessage?.({ data: { id: this.data.id, digest: this.data.digest, ...reply } }); }
    phase(name, deadline = deadlineAfter(90000)) { this.emit({ phase: { name, deadline } }); }
    fail(message = 'Injected unfinished attempt') { this.emit({ error: { code: 'fixture_failure', message } }); }
    succeed(result) { this.emit({ result, content: resultDigest(this.data.type, result) }); }
    terminate() { this.terminated = true; }
  };
  t.after(() => {
    for (const worker of workers) if (!worker.terminated && worker.data) worker.fail('Fixture cleanup');
    globalThis.Worker = oldWorker;
    globalThis.document = oldDocument;
    globalThis.self = oldSelf;
    Object.defineProperty(globalThis, 'performance', performanceDescriptor);
    Date.now = dateNow;
  });
  return {
    epoch, clock, workers,
    open(type, project, options) {
      const count = workers.length, promise = runNativeTask(type, project, options);
      promise.catch(() => {});
      return { promise, worker: workers.length > count ? workers.at(-1) : null };
    },
  };
}

test('phase transition checks the expiring old phase before admitting a fresh service lease', t => {
  const { epoch, clock } = fixture(t), owner = deadlineAfter(240000), current = { name: 'source', index: 0, deadline: deadlineAfter(90000) };
  clock.set(90000);
  assert.throws(() => advanceNativePhase(current, 'backing', owner, {}, 'geometry', { mono: epoch + 180000, wall: epoch + 180000 }), { code: 'native_expired' });
});

test('all fixed phase transitions retain worker deadlines and remain below the 240 second owner', t => {
  const { epoch, clock } = fixture(t), owner = deadlineAfter(240000), leases = {};
  let current = { name: 'source', index: 0, deadline: deadlineAfter(90000) };
  for (const [name, at, expected] of [['glass-through', 60000, 150000], ['backing', 140000, 230000], ['vinyl', 200000, 240000], ['glass-shoulder', 210000, 240000], ['drainage', 220000, 240000], ['finish', 230000, 240000], ['delivery', 239000, 240000]]) {
    clock.set(at);
    const proposed = deadlineAfter(90000);
    clock.set(at + 100); // Transport delay cannot buy another 100 ms.
    current = advanceNativePhase(current, name, owner, leases, 'packet', proposed);
    leases[name] = current.deadline;
    assert.deepEqual(current.deadline, { mono: epoch + expected, wall: epoch + expected });
  }
  clock.set(240000);
  assert.throws(() => checkDeadline(current.deadline), { code: 'native_expired' });
});

for (const [first, next, type] of [['backing', 'backing', 'geometry'], ['backing', 'glass-through', 'geometry'], ['glass-through', 'unknown', 'geometry'], ['finish', 'delivery', 'geometry']]) {
  test(`host refuses ${first} → ${next} for ${type} and terminates the worker`, async t => {
    const { open } = fixture(t), project = createProject({ mode: 'box' }), attempt = open(type, project);
    attempt.worker.phase(first);
    attempt.worker.phase(next);
    await assert.rejects(attempt.promise, /phase.*repeated|out of order|purpose/i);
    assert.equal(attempt.worker.terminated, true);
  });
}

test('import work cannot impersonate a native service phase', async t => {
  const { open } = fixture(t), attempt = open('inspect-import', { text, options: { units: 'mm' } });
  attempt.worker.phase('finish');
  await assert.rejects(attempt.promise, /phase|purpose/i);
});

test('a late phase message cannot revive an expired host source lease before its timer callback', async t => {
  const { open, clock } = fixture(t), attempt = open('geometry', createProject({ mode: 'box' }));
  clock.set(90001, 0); // A wall-clock rollback must not hide elapsed monotonic time.
  attempt.worker.phase('glass-through');
  await assert.rejects(attempt.promise, { code: 'native_expired' });
  assert.equal(attempt.worker.terminated, true);
});

test('phase progression permits work beyond 90 seconds while each service and owner stay current', async t => {
  const project = createProject({ mode: 'box' }), geometry = await prepareGeometry(project), { open, clock } = fixture(t), attempt = open('geometry', project);
  for (const [name, at] of [['glass-through', 60000], ['backing', 140000], ['finish', 200000]]) { clock.set(at); attempt.worker.phase(name); }
  attempt.worker.succeed(geometry);
  assert.equal(await attempt.promise, geometry);
  assert.equal(isVerifiedGeometry(geometry, project), true);
});

test('the owner ceiling rejects verified packet publication even after fresh service phase messages', async t => {
  const project = createProject({ mode: 'box' }), geometry = await prepareGeometry(project), packet = makePacket(geometry, { project }), { open, clock } = fixture(t), attempt = open('packet', project);
  for (const [name, at] of [['glass-through', 80000], ['backing', 160000], ['finish', 230000], ['delivery', 239000]]) { clock.set(at); attempt.worker.phase(name); }
  clock.set(240000);
  attempt.worker.succeed(packet);
  await assert.rejects(attempt.promise, { code: 'native_expired' });
  assert.equal(isVerifiedGeometry(packet.geometry, project), false);
});

test('a successful preparation cannot restart its unchanged owner after 240 seconds', async t => {
  const project = createProject({ mode: 'box' }), geometry = await prepareGeometry(project), { open, clock, workers } = fixture(t), attempt = open('geometry', project);
  attempt.worker.phase('finish');
  attempt.worker.succeed(geometry);
  await attempt.promise;
  clock.set(240001);
  await assert.rejects(runNativeTask('geometry', project), { code: 'native_expired' });
  assert.equal(workers.length, 1);
  resetNativePreparation(project);
  const reset = open('geometry', project);
  assert.equal(reset.worker.data.owner.wall, Date.now() + 240000);
  reset.worker.fail();
  await assert.rejects(reset.promise, /unfinished/);
});

test('failed and cancelled retries keep every started source and service lease', async t => {
  const { epoch, open, clock } = fixture(t), project = createProject({ mode: 'box' }), first = open('geometry', project);
  clock.set(10000); first.worker.phase('glass-through');
  clock.set(20000); first.worker.phase('backing');
  clock.set(30000); first.worker.fail();
  await assert.rejects(first.promise, /unfinished/);
  clock.set(40000);
  const controller = new AbortController(), second = open('geometry', project, { signal: controller.signal });
  assert.deepEqual(second.worker.data.owner, first.worker.data.owner);
  assert.deepEqual(second.worker.data.deadline, first.worker.data.deadline);
  assert.deepEqual(second.worker.data.leases['glass-through'], { mono: epoch + 100000, wall: epoch + 100000 });
  assert.deepEqual(second.worker.data.leases.backing, { mono: epoch + 110000, wall: epoch + 110000 });
  clock.set(50000); second.worker.phase('glass-through');
  clock.set(60000); second.worker.phase('backing');
  clock.set(70000); controller.abort();
  await assert.rejects(second.promise, { name: 'AbortError' });
  clock.set(80000);
  const third = open('geometry', project);
  assert.deepEqual(third.worker.data.leases, second.worker.data.leases);
  third.worker.phase('glass-through');
  clock.set(100000); third.worker.phase('finish');
  await assert.rejects(third.promise, { code: 'native_expired' });
});

test('a completed sibling cannot renew a concurrently unfinished family after that sibling fails', async t => {
  const project = createProject({ mode: 'box' }), geometry = await prepareGeometry(project), { open, clock } = fixture(t), first = open('geometry', project), second = open('geometry', project);
  first.worker.phase('finish');
  first.worker.succeed(geometry);
  await first.promise;
  clock.set(30000); second.worker.fail();
  await assert.rejects(second.promise, /unfinished/);
  clock.set(80000);
  const third = open('geometry', project);
  assert.deepEqual(third.worker.data.deadline, first.worker.data.deadline);
  third.worker.fail();
  await assert.rejects(third.promise, /unfinished/);
});

test('host worker construction time is charged to the original source deadline', async t => {
  const { open, clock } = fixture(t);
  clock.delayConstruction(90001);
  const attempt = open('geometry', createProject({ mode: 'box' }));
  await assert.rejects(attempt.promise, { code: 'native_expired' });
  assert.equal(attempt.worker.data, undefined);
  assert.equal(attempt.worker.terminated, true);
});

test('a delayed worker with a new monotonic origin refuses expired import work before parsing', async t => {
  const { epoch, open, clock } = fixture(t), attempt = open('inspect-import', { text, options: { units: 'mm' } }), replies = [];
  clock.set(131073, 0);
  clock.workerOrigin(131072);
  assert.equal(performance.now(), 1);
  assert.equal(nativeNow(), epoch + 131073);
  globalThis.self = { postMessage: reply => replies.push(reply) };
  await workerHandler({ data: attempt.worker.data });
  assert.equal(replies.length, 1);
  assert.equal(replies[0].error.code, 'native_expired');
  attempt.worker.emit(replies[0]);
  await assert.rejects(attempt.promise, { code: 'native_expired' });
});

test('a valid import remains current across differing host and worker monotonic origins', async t => {
  const { epoch, open, clock } = fixture(t), attempt = open('inspect-import', { text, options: { units: 'mm' } }), replies = [];
  clock.set(60000);
  clock.workerOrigin(59000);
  assert.equal(performance.now(), 1000);
  assert.equal(nativeNow(), epoch + 60000);
  globalThis.self = { postMessage: reply => replies.push(reply) };
  await workerHandler({ data: attempt.worker.data });
  assert.equal(replies.length, 1);
  assert.equal(replies[0].error, undefined);
  clock.workerOrigin(0);
  attempt.worker.emit(replies[0]);
  assert.equal((await attempt.promise).units.unit, 'mm');
});

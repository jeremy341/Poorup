import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Mesh, MeshBasicMaterial, Raycaster, Vector3 } from '../../public/vendor/three-dice-r187/three.module.min.js';
import { makeDieGeometry } from '../../public/dice/die-geometry.js';
import { FACE_NORMALS, makeRoll, sampleDie, supportHeight } from '../../public/dice/motion.js';
import { FRESH_DICE_MAX_MS, SEAT_EDGES, contactTimeMs, createDiceSnapshotTracker, nativeSecondsAt } from '../../public/dice/identity.js';
import { DICE_ROLL_MS, ROLL_LEAD_MS } from '../../public/gamePresentationTiming.js';

const match = 16000, moment = 20000;
const turnOrder = ['alex', 'morgan', 'maria', 'jack', 'dana'];
function fixture(id = 0, { room = 'TEST82', gameMatch = match, recordMatch = gameMatch, start = moment, readyAt = start + 3100, now = moment,
  actorId = 'morgan', faces = [5, 3], hasCanonical = true, started = true, lastDice = [1, 1], order = turnOrder, sequence = id } = {}) {
  const presentation = id && hasCanonical ? { gameStartedAt: recordMatch, id, dice: faces, actorId, startedAt: start, readyAt } : null;
  return { room: { roomCode: room }, game: { started, startedAt: gameMatch, presentation, currentPlayerId: 'alex', lastDice, diceRollSequence: sequence, turnOrder: order }, serverTime: now };
}
function trackerAtBaseline() { const tracker = createDiceSnapshotTracker(); tracker.receive(fixture()); return tracker; }
const near = (a, b, tol = 1e-8) => assert.ok(Math.abs(a - b) <= tol, `${a} ≠ ${b}`);

test('canonical room + match + sequence uses record pair/seat, shared deterministic seed and no mutable snapshot refs', () => {
  const a = trackerAtBaseline(), b = trackerAtBaseline();
  const snapshot = fixture(1);
  const aEvent = a.receive(snapshot).event, bEvent = b.receive(JSON.parse(JSON.stringify(snapshot))).event;
  assert.deepEqual(aEvent, bEvent);
  assert.equal(aEvent.key, '["TEST82",16000,1]');
  assert.equal(aEvent.mode, 'animated');
  assert.equal(aEvent.edge, 'north', 'actor seat, not local or current (possibly already advanced) player');
  assert.deepEqual(aEvent.faces, [5, 3]);
  assert.equal(aEvent.total, 8);
  snapshot.game.presentation.dice[0] = 6;
  assert.deepEqual(aEvent.faces, [5, 3]);
  assert.equal(a.receive(snapshot).reason, 'seen');
});
test('initial join/reload, real reconnect baseline, rematch and old-match reorder do not replay', () => {
  const tracker = createDiceSnapshotTracker();
  assert.equal(tracker.receive(fixture(7)).reason, 'baseline');
  assert.equal(tracker.receive(fixture(6)).reason, 'seen');
  assert.equal(tracker.receive(fixture(8)).event.id, 8);
  tracker.reset();
  assert.equal(tracker.receive(fixture(9)).reason, 'baseline');
  assert.equal(tracker.receive(fixture(8)).reason, 'seen');
  assert.equal(tracker.receive(fixture(10)).event.id, 10);
  assert.equal(tracker.receive(fixture(0, { gameMatch: match + 30 })).reason, 'baseline');
  assert.equal(tracker.receive(fixture(11)).reason, 'old-match');
  assert.equal(tracker.receive(fixture(1, { gameMatch: match + 30 })).event.id, 1);
  assert.equal(tracker.receive(fixture(2, { room: 'OTHER' })).reason, 'baseline');
  assert.equal(tracker.receive(fixture(3, { room: 'OTHER' })).event.id, 3);
});
test('hidden snapshots are consumed without replay; late records switch to static; expired records do not show', () => {
  const tracker = trackerAtBaseline();
  assert.equal(tracker.receive(fixture(1), { canPresent: false }).reason, 'not-visible');
  assert.equal(tracker.receive(fixture(1)).reason, 'seen');
  assert.equal(tracker.receive(fixture(2, { now: moment + FRESH_DICE_MAX_MS })).event.mode, 'animated');
  const late = tracker.receive(fixture(3, { now: moment + FRESH_DICE_MAX_MS + 1 })).event;
  assert.equal(late.mode, 'instant');
  assert.equal(late.endMs, 1240);
  assert.equal(tracker.receive(fixture(4, { now: moment + ROLL_LEAD_MS })).reason, 'expired');
  assert.equal(tracker.receive(fixture(5)).event.mode, 'animated');
});
test('legacy sequence fallback never fabricates a timed toss or resurrects backlog', () => {
  const tracker = trackerAtBaseline();
  const e = tracker.receive(fixture(1, { hasCanonical: false, lastDice: [2, 6] })).event;
  assert.deepEqual(e.faces, [2, 6]);
  assert.equal(e.mode, 'instant');
  assert.equal(e.total, 8);
  assert.equal(tracker.receive(fixture(1, { hasCanonical: true })).reason, 'seen');
  assert.equal(tracker.receive(fixture(4, { hasCanonical: false })).reason, 'sequence-backlog');
  assert.equal(tracker.receive(fixture(5)).event.id, 5);
});
test('contradictory canonical identity, bad faces and invalid clocks must not render', () => {
  const tracker = trackerAtBaseline();
  assert.equal(tracker.receive(fixture(1, { recordMatch: match - 1 })).reason, 'invalid-roll');
  assert.equal(tracker.receive(fixture(2, { sequence: 3 })).reason, 'invalid-roll');
  assert.equal(tracker.receive(fixture(3)).reason, 'seen');
  assert.equal(tracker.receive(fixture(4, { faces: [1, 7] })).reason, 'invalid-roll');
  assert.equal(tracker.receive(fixture(5, { readyAt: moment + 790 })).reason, 'invalid-clock');
  assert.equal(tracker.receive(fixture(6, { now: moment - 91 })).reason, 'invalid-clock');
  assert.equal(tracker.receive(fixture(7, { started: false })).reason, 'not-playing');
  assert.equal(tracker.receive(fixture(8)).reason, 'baseline');
  assert.equal(tracker.receive(fixture(9)).event.id, 9);
});
test('seat edges are identical across viewers; seats beyond four offset their lane on the same edge', () => {
  for (const [i, id] of turnOrder.entries()) {
    const e = trackerAtBaseline().receive(fixture(1, { actorId: id })).event;
    assert.equal(e.edge, SEAT_EDGES[i % 4]);
    if (i > 3) assert.notEqual(e.lane, 0);
  }
});
test('all 36 server pairs × four edges × three seeds settle by 800ms; all contacts precede the 1240ms walk lead', () => {
  assert.equal(DICE_ROLL_MS, 800);
  assert.equal(ROLL_LEAD_MS, 1240);
  for (const edge of SEAT_EDGES) for (const seed of [0, 91, 'room/match/roll']) for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) {
    const roll = makeRoll([a, b], seed, edge, { landingZ: -2.54, lane: .55 });
    near(nativeSecondsAt(800, roll.settle), roll.settle);
    const end = roll.dice.map(die => sampleDie(die, nativeSecondsAt(800, roll.settle)));
    assert.deepEqual(end.map(item => item.top), [a, b]);
    for (const item of end) near(item.position.y, supportHeight(item.quaternion, item.size));
    const contacts = roll.contacts.map(contact => contactTimeMs(contact.time, roll.settle));
    assert.equal(contacts.length, 6);
    assert.ok(contacts.every((ms, index) => ms > 300 && ms < DICE_ROLL_MS && (!index || ms > contacts[index - 1])));
    assert.deepEqual(roll.dice.map(die => sampleDie(die, nativeSecondsAt(1240, roll.settle)).quaternion.toArray()), end.map(item => item.quaternion.toArray()));
  }
});
for (const style of ['chamfer', 'sprite', 'notch']) test(`${style} die: each mesh face has its pip count as physically recessed wells, not flat stickers`, () => {
  const g = makeDieGeometry(style), material = new MeshBasicMaterial({ vertexColors: true });
  const mesh = new Mesh(g, material); mesh.updateMatrixWorld();
  assert.ok(g.index.count / 3 < 1200, 'flat pixel facets stay cheap for small devices');
  for (let f = 1; f <= 6; f++) {
    const n = new Vector3(...FACE_NORMALS[f]), tangent = Math.abs(n.x) > .5 ? new Vector3(0, 0, 1) : new Vector3(1, 0, 0);
    const bitangent = new Vector3().crossVectors(n, tangent), ray = new Raycaster();
    let deep = 0;
    for (const x of [-.238, 0, .238]) for (const y of [-.238, 0, .238]) {
      ray.set(n.clone().addScaledVector(tangent, x).addScaledVector(bitangent, y), n.clone().negate());
      const hit = ray.intersectObject(mesh)[0];
      assert.ok(hit);
      if (hit.distance > .524) deep++;
    }
    assert.equal(deep, f);
  }
  g.dispose(); material.dispose();
});

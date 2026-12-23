import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers';
import { createPresentationQueue } from '../../public/clientPresentation.js';

let time = 0;
let nextTimer = 0;
type Timer = { fn: () => void; at: number };
type Segment = { path: number[]; pacing?: string };
const timers = new Map<number, Timer>();
const totals: number[] = [];
const walks: number[][] = [];
let motionReduced = false;
const queue = createPresentationQueue({
  now: () => time,
  setTimer(fn: () => void, ms: number) { const id = ++nextTimer; timers.set(id, { fn, at: time + ms }); return id; },
  clearTimer: (id: number) => timers.delete(id),
  announceTotal: (total: number) => totals.push(total),
  animateSegment: (segment: Segment) => {
    walks.push(segment.path);
    return motionReduced ? Promise.resolve({ motionSkipped: true }) : Promise.resolve();
  },
});
async function advance(to: number) {
  time = to;
  for (let n = 0; n < 8; n++) {
    for (const [id, timer] of timers) if (timer.at <= time) { timers.delete(id); timer.fn(); }
    await new Promise(resolve => setImmediate(resolve));
  }
}
queue.receive('ROOM', null);
const record = {
  id: 1, actorId: 'me', dice: [2, 2], startedAt: 0, readyAt: 2640,
  segments: [{ from: 0, to: 4, path: [1, 2, 3, 4], stepMs: 300, offsetMs: 1240, durationMs: 1200 }],
  cashEvents: [{ cause: 'landing', atMs: 2640, deltas: [{ playerId: 'me', amount: -50 }] }],
};
assert.equal(queue.receive('ROOM', record), true);
assert.equal(queue.busy, true);
assert.equal(queue.positionFor('me'), 0, 'claim the origin before a destination snapshot renders');
assert.equal(950 - queue.pendingCashFor('me'), 1000, 'an unrevealed debit is staged only in the displayed balance');
assert.equal(1050 - queue.pendingCashFor('me'), 1100, 'an unrelated mortgage credit remains visible during movement');
assert.equal(queue.receive('ROOM', record), false, 'duplicate snapshots never replay a roll');
await advance(799);
assert.deepEqual(totals, []);
await advance(800);
assert.deepEqual(totals, [4]);
await advance(1239);
assert.deepEqual(walks, []);
await advance(1240);
assert.deepEqual(walks, [[1, 2, 3, 4]]);
await advance(2440);
assert.equal(queue.pendingCashFor('me'), -50, 'arrival grace runs before the landing debit is revealed');
await advance(2640);
assert.equal(queue.pendingCashFor('me'), 0);
assert.equal(queue.busy, false);
assert.equal(queue.positionFor('me'), undefined);
queue.receive('ROOM', { ...record, id: 2, startedAt: 3000, readyAt: 5640 });
queue.receive('OTHER', null);
await advance(6000);
assert.deepEqual(totals, [4], 'room changes cancel stale total and landing callbacks');
queue.receive('MATCH', null, 1);
assert.equal(queue.receive('MATCH', { ...record, id: 5, startedAt: 6000, readyAt: 8640 }, 1), true);
queue.receive('MATCH', null, 2);
assert.equal(queue.receive('MATCH', { ...record, id: 1, startedAt: 6000, readyAt: 8640 }, 2), true,
  'a same-room rematch accepts its first roll even when the previous game had a higher sequence');
queue.reset();
time = 7000;
motionReduced = true;
queue.receive('ROOM', null);
assert.equal(queue.receive('ROOM', { ...record, id: 1, startedAt: 7000, readyAt: 9640 }), true);
await advance(8240);
assert.equal(queue.positionFor('me'), 4, 'reduced motion reconciles the pawn to the segment destination immediately');
assert.equal(queue.busy, true, 'the server presentation deadline still keeps gameplay actions locked');
await advance(9640);
assert.equal(queue.busy, false, 'the queue unlocks only when the authoritative presentation deadline is reached');
queue.reset();

let settleStaleMove: (result: { motionSkipped: boolean }) => void = () => { throw new Error("no stale move is pending"); };
const delayedMoves: Segment[] = [];
const generationQueue = createPresentationQueue({
  now: () => time,
  setTimer(fn: () => void, ms: number) { const id = ++nextTimer; timers.set(id, { fn, at: time + ms }); return id; },
  clearTimer: (id: number) => timers.delete(id),
  animateSegment: (segment: Segment) => {
    delayedMoves.push(segment);
    return new Promise<{ motionSkipped: boolean }>(resolve => { settleStaleMove = resolve; });
  },
});
generationQueue.receive('OLD', null);
assert.equal(generationQueue.receive('OLD', {
  ...record, startedAt: time, readyAt: time + 2640,
  segments: [null, { path: null }, { ...record.segments[0], pacing: 'accelerated' }],
  cashEvents: [null, { atMs: 2000, deltas: [null, { playerId: 'me', amount: -50 }] }],
}), true);
assert.equal(generationQueue.positionFor('me'), 0, 'only a valid movement establishes the origin');
assert.equal(generationQueue.pendingCashFor('me'), -50, 'only a valid delta stages a balance');
await advance(time + 800);
await advance(time + 440);
assert.equal(delayedMoves.length, 1);
assert.equal(delayedMoves[0]!.pacing, 'accelerated');
const abandonedQueue = generationQueue.whenIdle();
generationQueue.receive('NEW', null);
await abandonedQueue;
settleStaleMove({ motionSkipped: true });
await advance(time + 3000);
assert.equal(generationQueue.positionFor('me'), undefined, 'late completion cannot leak an old pawn position into a new room');
assert.equal(generationQueue.pendingCashFor('me'), 0);
assert.equal(generationQueue.busy, false);

console.log('client presentation event ordering and cash staging: passed');

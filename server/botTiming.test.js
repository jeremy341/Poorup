import assert from 'node:assert/strict';
import { botMovementSettleDelayMs, scheduleBotTimer } from './botTiming.js';

const delays = [];
const callback = () => {};
const fakeSetTimeout = (_callback, delay) => {
  delays.push(delay);
  return { delay };
};

scheduleBotTimer(fakeSetTimeout, callback, 'turn');
scheduleBotTimer(fakeSetTimeout, callback, 'auction');
scheduleBotTimer(fakeSetTimeout, callback);
scheduleBotTimer(fakeSetTimeout, callback, 'turn', 1_500);

assert.deepEqual(delays, [300, 450, 300, 1_500]);

const before = new Map([['bot-one', 0], ['bot-two', 10]]);
assert.equal(botMovementSettleDelayMs(before, {
  tiles: Array.from({ length: 40 }),
  players: [{ id: 'bot-one', position: 5 }, { id: 'bot-two', position: 20 }]
}), 3_480, 'the next bot waits for the longest pawn walk at the approved accelerated bot cadence (six full steps, four fast, the landing settle)');
assert.equal(botMovementSettleDelayMs(new Map([['bot-one', 38]]), {
  tiles: Array.from({ length: 40 }),
  players: [{ id: 'bot-one', position: 2 }]
}), 1_680, 'forward movement across the board edge still has a bounded walk delay (four full steps plus the landing settle)');
assert.equal(botMovementSettleDelayMs(new Map([['bot-one', 10]]), {
  tiles: Array.from({ length: 40 }),
  players: [{ id: 'bot-one', position: 10 }]
}), 0, 'stationary actions add no movement wait');
assert.equal(botMovementSettleDelayMs(new Map([['bot-one', 10]]), {
  tiles: Array.from({ length: 40 }),
  players: [{ id: 'bot-one', position: 30 }]
}), 0, 'teleport-like moves outside the animated forward path do not stall the bot scheduler');
const activePresentation = {
  tiles: Array.from({ length: 52 }),
  players: [{ id: 'bot-one', position: 11 }],
  presentation: { readyAt: 1_731 }
};
const beforeMetroWalk = new Map([['bot-one', 4]]);
assert.equal(botMovementSettleDelayMs(beforeMetroWalk, activePresentation, 1_500), 231, 'the shared presentation clock takes priority over positional movement');
assert.equal(botMovementSettleDelayMs(beforeMetroWalk, activePresentation, 2_000), 0, 'an expired shared presentation never restarts the positional wait');
assert.equal(botMovementSettleDelayMs(null, activePresentation, 1_700), 31, 'only the presentation clock is needed on the shared path');

const handle = { id: 'existing-timer-handle' };
assert.equal(scheduleBotTimer((scheduled, delay) => {
  assert.equal(scheduled, callback);
  assert.equal(delay, 750);
  return handle;
}, callback, 'auction', '750.8'), handle, 'the scheduler floors finite delays and returns the original timer handle');

console.log('bot timing: ordinary turns 300 ms, auctions 450 ms, movement pacing bounded and deterministic');

import assert from 'node:assert/strict';
import { appendPublicAction, summarizePublicActionProfile } from './publicActionHistory.js';

const history = [];
assert.equal(appendPublicAction(history, 'purchase', 1, 0), true);
for (const [kind, seat, round] of [
  ['not-public', 1, 0], ['purchase', -1, 0], ['purchase', 1, -1],
  ['purchase', 1.5, 0], ['purchase', 1, NaN], ['purchase', '1', 0]
]) assert.equal(appendPublicAction(history, kind, seat, round), false);
assert.equal(appendPublicAction(null, 'purchase', 1, 0), false);
for (let index = 0; index < 205; index += 1) appendPublicAction(history, 'build', 1, 10);
assert.equal(history.length, 200);
assert.deepEqual(history[0], { actionKind: 'build', seatIndex: 1, roundNumber: 10 });
assert.deepEqual(summarizePublicActionProfile(history.slice(0, 4), 1, 10), {
  status: 'unknown', effectiveSampleWeight: 4, confidence: 0, actionFrequencies: null
});
const known = summarizePublicActionProfile([...history.slice(0, 5), null, {seatIndex: 1, actionKind: 'nope', roundNumber: 10}], 1, 10);
assert.equal(known.status, 'known');
assert.equal(known.effectiveSampleWeight, 5);
assert.equal(known.actionFrequencies.build, 1);
assert.equal(summarizePublicActionProfile(history.slice(0, 5), 1, 11).status, 'unknown');
console.log('public action history typed compatibility and limits passed');

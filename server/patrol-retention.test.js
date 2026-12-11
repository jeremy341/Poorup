import assert from 'node:assert/strict';
import test from 'node:test';
import { createSocialApi } from './socketSocialApi.js';

test('patrol sweep expires only ended and paused runs past their retention boundary', ({ mock }) => {
  mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 600_000 });
  const api = createSocialApi({ io: {}, accountStore: {}, socialStore: {}, achievementStore: {} });
  const fired = [];
  const begin = (name, state) => {
    api.patrolRuns.set(name, { ...state, timer: setTimeout(() => fired.push(name), 20) });
  };
  begin('playing', { ended: false, pausedAt: null, pausedTotal: 120_000 });
  begin('initial-wait', { ended: false, pausedAt: 300_001, initialWaiting: true });
  begin('cumulative-pause', { ended: false, pausedAt: 420_001, initialWaiting: false, pausedTotal: 120_000 });
  begin('ended', { ended: true, endedAt: 300_001, pausedAt: null });
  begin('saving-finish', { ended: true, endedAt: 300_000, pausedAt: null, settlementPending: true });
  api.prunePatrolRuns();
  assert.deepEqual([...api.patrolRuns.keys()], ['playing', 'initial-wait', 'cumulative-pause', 'ended']);
  mock.timers.tick(1);
  api.prunePatrolRuns();
  assert.deepEqual([...api.patrolRuns.keys()], ['playing']);
  mock.timers.tick(20);
  assert.deepEqual(fired, ['playing'], 'only timers belonging to retained games stay armed');
});

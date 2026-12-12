import assert from 'node:assert/strict';
import test from 'node:test';
import { createRankingModel, normalizeRankingScope, rankingValueLabel } from '../../public/typed-client/desktop/rankingModel.js';

test('a later account replaces the request state without caching old leaderboard rows', () => {
  let state = { metric: 'wins', scope: 'all', requestId: 1, loading: false, rows: [] };
  const ranking = createRankingModel(() => state, false);
  const old = [{ accountId: 'prior-owner', value: 3 }];
  ranking.applyLeaderboardSnapshot({ success: true, metrics: { wins: old } });
  assert.equal(ranking.leaderboardCurrentRows(state.snapshots), old);
  ranking.applyLeaderboardSnapshot({ success: false, error: 'Unavailable' });
  assert.equal(state.stale, true);
  assert.equal(state.error, 'Unavailable');
  assert.equal(ranking.leaderboardCurrentRows(state.snapshots), old);
  state = { metric: 'wins', scope: 'friends', requestId: 2, rows: [], loading: true };
  assert.deepEqual(ranking.leaderboardCurrentRows({}), []);
  ranking.applyLeaderboardSnapshot({ success: true, metrics: { wins: [] }, scope: 'friends', generatedAt: '2026-12-03' });
  assert.equal(state.error, '');
  assert.equal(state.generatedAt, '2026-12-03');
  assert.deepEqual(ranking.leaderboardCurrentRows(state.snapshots), []);
});

test('metrics and scopes honor exact supported values and explicit units', () => {
  const normal = createRankingModel(() => ({}), false);
  const enabled = createRankingModel(() => ({}), true);
  assert.equal(normal.RANKING_ORDER.length, 14);
  assert.equal(normal.isRankingMetric('patrol'), false);
  assert.equal(enabled.RANKING_ORDER.at(-1), 'patrol');
  assert.equal(enabled.isRankingMetric('patrol'), true);
  assert.equal(normal.normalizeRankingMetric('__proto__'), 'wins');
  assert.equal(normal.normalizeRankingMetric('market '), 'wins');
  assert.equal(normal.normalizeRankingMetric('market'), 'market');
  assert.equal(normalizeRankingScope('month'), 'month');
  assert.equal(normalizeRankingScope('invalid'), 'all');
  assert.equal(rankingValueLabel('rate', 63), '63%');
  assert.equal(rankingValueLabel('market', -2700), '$' + (-2700).toLocaleString());
});

import assert from 'node:assert/strict';
import test from 'node:test';

const options = ['wins', 'rate', 'games', 'achievements', 'mythical', 'bankruptcies', 'events',
  'auctions', 'rent', 'casino', 'market', 'playerloans', 'equity', 'loans'];

test('the public Rankings entry uses the current leaderboard object and the original helper exports', async t => {
  const oldWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  globalThis.window = { matchMedia: () => ({ matches: false }), addEventListener() {} };
  t.after(() => oldWindow ? Object.defineProperty(globalThis, 'window', oldWindow) : delete globalThis.window);

  const runtime = await import('../../public/clientRankingModel.js');
  const model = await import('../../public/typed-client/desktop/rankingModel.js');
  const { state } = await import('../../public/clientState.js');
  const { rankingMetricNavigationHTML } = await import('../../public/clientRankingsView.js');
  for (const name of ['normalizeRankingScope', 'rankingDescription', 'rankingValueLabel', 'RANKING_PAGE_SIZE', 'rankingsPageSlice']) {
    assert.equal(runtime[name], model[name]);
  }
  assert.deepEqual(runtime.RANKING_ORDER, options);
  assert.deepEqual(Object.keys(runtime.RANKING_LABELS), options);
  assert.equal(runtime.isRankingMetric('patrol'), false);
  assert.equal(runtime.normalizeRankingMetric(' rent '), 'wins');
  const markup = rankingMetricNavigationHTML('rent');
  assert.deepEqual([...markup.matchAll(/<option value="([^"]+)"/g)].map(match => match[1]), options);
  assert.match(markup, /value="rent" selected>RENT COLLECTED<\/option>/);

  assert.doesNotMatch(markup, /data-ranking-step|ranking-position/);

  const start = { metric: 'rent', scope: 'all', page: 0, requestId: 1, loading: false, error: '', rows: [] };
  state.leaderboard = start;
  const oldRows = [{ accountId: 'old-viewer', value: 3 }];
  runtime.applyLeaderboardSnapshot({ success: true, metrics: { rent: oldRows } });
  assert.equal(start.rows, oldRows);
  state.leaderboard = { metric: 'wins', scope: 'friends', page: 0, requestId: 2, loading: true, error: '' };
  assert.deepEqual(runtime.leaderboardCurrentRows({}), []);
  const newRows = [{ accountId: 'new-viewer', value: 9 }];
  runtime.applyLeaderboardSnapshot({ success: true, metrics: { wins: newRows } });
  assert.equal(runtime.leaderboardCurrentRows(state.leaderboard.snapshots), newRows);
  assert.equal(start.rows, oldRows);
});

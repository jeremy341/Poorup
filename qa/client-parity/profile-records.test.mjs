import assert from 'node:assert/strict';
import test from 'node:test';
import { createProfileAchievements } from '../../public/typed-client/desktop/profileAchievements.js';
import { createProfileStatistics, formatStatDate, profileStatisticsModel, summarizeProfileStatistics } from '../../public/typed-client/desktop/profileStatistics.js';

const accountId = 'private-fixture-id';
const cash = value => '$' + value.toLocaleString();
const statsModel = account => profileStatisticsModel(summarizeProfileStatistics(account), false);

test('statistics shows a bounded oldest-to-newest result window, owner figures and known zeroes', () => {
  const ownRound = (n, fields) => ({
    playedAt: `2026-11-${String(n).padStart(2, '0')}T12:00:00`,
    endingCash: 750, properties: 2,
    participants: [
      { accountId: 'private-unrelated-rival', endingCash: 818181, propertyCount: 900, finalPlacement: 1 },
      { accountId, ...fields },
    ],
  });
  const account = {
    id: accountId, displayName: 'PRIVATE-FIXTURE-NAME',
    stats: { gamesPlayed: '19', wins: '8', bankruptcies: 2, casinoNet: -120, marketProfit: 0, auctionWins: 3, playerLoansGiven: null },
    matchHistory: [
      ownRound(14, { endingCash: '2000', propertyCount: 8, finalPlacement: 1 }),
      ownRound(13, { endingCash: 0, propertyCount: 'invalid', bankrupt: true }),
      ownRound(12, { endingCash: null, propertyCount: null, finalPlacement: 2 }),
      ...Array.from({ length: 11 }, (_, i) => ({ matchId: 'private-round-' + i, playedAt: `2026-11-${11 - i}T12:00:00` })),
    ],
    history: [{ endingCash: 981233 }],
  };
  const view = statsModel(account);
  // Games, wins, rate and bankruptcies live on the Overview card only.
  assert.equal(view.empty, null);
  assert.equal(view.headline, undefined);
  assert.equal(view.recent.length, 12);
  assert.deepEqual(view.recent.slice(-3).map(row => [row.outcome, row.tone]), [['PLACED #2', 'g100'], ['BANKRUPT', 'red'], ['WIN', 'green']]);
  assert.equal(view.recent[0].outcome, 'NOT RECORDED');
  assert.deepEqual(Object.fromEntries(view.records), {
    'AVG ENDING CASH': cash(917), 'BEST CASH STACK': cash(2000), 'MOST PROPERTIES': '8', 'DATA WINDOW': '14 ROUNDS',
  });
  assert.deepEqual(Object.fromEntries(view.economy), { 'CASINO NET': cash(-120), 'MARKET P/L': cash(0), 'BANK LOANS REPAID': 'NOT RECORDED' });
  assert.deepEqual(Object.fromEntries(view.activity), { 'EVENT SURVIVAL': 'NOT RECORDED', 'AUCTION WINS': '3', 'LOANS GIVEN': 'NOT RECORDED', 'EQUITY DEALS': 'NOT RECORDED' });
  assert.doesNotMatch(JSON.stringify(view), /private-|PRIVATE-|818181|981233/);
});

test('statistics empty states stay categorical and a shared renderer receives no session or raw history', () => {
  const guest = statsModel(null), owner = statsModel({ id: accountId, stats: { gamesPlayed: 0, wins: 9, bankruptcies: -4 } });
  assert.deepEqual(guest.empty, { note: 'Results are recorded for account players.', kept: [] });
  assert.deepEqual(owner.empty, { note: '', kept: [] });
  assert.equal(guest.emptyResults, 'ACCOUNT HISTORY UNAVAILABLE');
  assert.equal(owner.emptyResults, 'NO COMPLETED ROUNDS YET');
  assert.equal(Object.fromEntries(guest.records)['DATA WINDOW'], 'ACCOUNT ONLY');
  assert.equal(Object.fromEntries(owner.records)['DATA WINDOW'], 'NO ROUNDS');
  assert.equal(formatStatDate('bad-date'), 'NOT RECORDED');
  assert.equal(statsModel({ history: [{ result: 'WIN', endingCash: 0 }] }).recent[0].outcome, 'WIN');

  // Figures recorded without a finished game have no other home, so they stay.
  const unfinished = { stats: { gamesPlayed: 0, auctionWins: 2, casinoNet: -40, marketProfit: 0, patrolVerifiedBest: 125 } };
  assert.deepEqual(statsModel(unfinished).empty.kept, [['CASINO NET', cash(-40)], ['AUCTION WINS', '2']]);
  assert.deepEqual(profileStatisticsModel(summarizeProfileStatistics(unfinished), true).empty.kept,
    [['CASINO NET', cash(-40)], ['PATROL VERIFIED BEST', '125'], ['AUCTION WINS', '2']]);
  assert.equal(statsModel({ stats: { gamesPlayed: 1 } }).empty, null);

  const root = { innerHTML: 'unmodified' };
  let hydrated = 0;
  let renders = 0;
  const controller = createProfileStatistics({
    getDocument: () => ({ querySelector: () => root }),
    getAccount: () => ({ id: accountId, stats: {}, history: [{ matchId: 'private-history-id', result: 'WIN' }] }),
    patrolEnabled: false,
    hydrateSprites: target => { assert.equal(target, root); hydrated++; },
    renderClientSlot: (key, target, model) => {
      assert.equal(key, 'profileStatistics');
      assert.equal(target, root);
      assert.equal(model.revision, ++renders);
      assert.equal(model.recent[0].outcome, 'WIN');
      assert.doesNotMatch(JSON.stringify(model), /private-/);
      return true;
    },
  });
  controller.renderProfileStatistics();
  controller.renderProfileStatistics();
  assert.equal(root.innerHTML, 'unmodified');
  assert.equal(hydrated, 2);
});

const catalog = [
  { id: 'deed', category: 'visible', rarity: 'COMMON', title: 'FIRST DEED', short: 'A tile', detail: 'Buy a tile' },
  { id: 'council', category: 'global', rarity: 'UNCOMMON', title: 'COUNCIL', short: 'A vote', detail: 'Win a vote' },
  { id: 'secret', category: 'secret', rarity: 'MYTHICAL', title: 'A SECRET NAME', short: 'Secret short', clue: 'A CLUE', secret: true, detail: 'EXACT CONDITION' },
  { id: 'patrol', category: 'minigame', rarity: 'RARE', title: 'PATROL ACE', short: 'Patrol', detail: 'Clean up' },
  { id: 'other-patrol', category: 'minigame', rarity: 'RARE', title: 'PATROL OTHER', short: 'Patrol', detail: 'Clean up later' },
];

function achievementFixture() {
  const state = {
    account: { account: { id: accountId } }, profileSubject: null,
    unlockedAchievements: new Set(['deed', 'council', 'patrol', 'unknown']),
    achievementRecords: new Map([['deed', '2026-12-01T00:00:00Z'], ['council', '2026-11-15T00:00:00Z'], ['patrol', null]]),
    achievementFilter: 'all', achievementDateFilter: 'all', achievementRarityFilter: 'all',
  };
  const view = createProfileAchievements({
    state, catalog, patrolEnabled: false, now: () => Date.parse('2026-12-03T00:00:00Z'), iconHref: id => '#' + id,
    getDocument: () => ({ querySelector: () => null }),
  });
  return { state, view, grid: () => view.collectionModel().grid.cards.map(card => card.id) };
}

test('achievement filters intersect and both date sorts keep undated badges last', () => {
  const { state, view, grid } = achievementFixture();
  assert.deepEqual(grid(), ['deed', 'council', 'secret', 'patrol']);
  assert.equal(view.collectionModel().count, '3/4', 'already-earned Patrol remains while the flag is off; unknown IDs do not count');
  view.setAchievementDateFilter('recent');
  assert.deepEqual(grid(), ['deed']);
  view.setAchievementDateFilter('month');
  assert.deepEqual(grid(), ['deed', 'council']);
  view.setAchievementRarityFilter('uncommon');
  assert.deepEqual(grid(), ['council']);
  view.setAchievementFilter('secret');
  assert.deepEqual(grid(), []);
  assert.equal(view.collectionModel().grid.emptyMessage, 'NO ACHIEVEMENTS IN THIS FILTER.');
  view.setAchievementFilter('not-a-category');
  view.setAchievementRarityFilter('not-a-rarity');
  view.setAchievementDateFilter('not-a-date');
  assert.deepEqual([state.achievementFilter, state.achievementRarityFilter, state.achievementDateFilter], ['all', 'all', 'all']);
  view.setAchievementDateFilter('oldest');
  assert.deepEqual(grid(), ['council', 'deed', 'secret', 'patrol']);
  view.setAchievementDateFilter('newest');
  assert.deepEqual(grid(), ['deed', 'council', 'secret', 'patrol']);
});

test('the detail view passes only the clue before unlock and only a formatted date after', () => {
  const { state, view } = achievementFixture();
  const secret = catalog.find(entry => entry.id === 'secret');
  const locked = view.achievementDetailModel(secret, false);
  assert.equal(locked.title, 'SECRET ACHIEVEMENT');
  assert.equal(locked.copy, 'A CLUE');
  assert.equal(locked.status, 'HIDDEN');
  assert.equal(locked.note, 'UNLOCK CONDITION HIDDEN');
  assert.doesNotMatch(JSON.stringify(locked), /EXACT CONDITION|A SECRET NAME|Secret short|private-/);
  const date = '2026-11-11T12:34:56Z';
  state.achievementRecords.set('secret', date);
  const unlocked = view.achievementDetailModel(secret, true);
  assert.equal(unlocked.status, 'UNLOCKED');
  assert.equal(unlocked.title, 'A SECRET NAME');
  assert.equal(unlocked.copy, 'EXACT CONDITION');
  assert.equal(unlocked.note, 'RECORDED · ' + formatStatDate(date));
  assert.doesNotMatch(JSON.stringify(unlocked), /12:34:56|private-/);
});

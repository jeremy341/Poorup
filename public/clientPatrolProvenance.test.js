import { createHomeAmbient } from "./typed-client/desktop/ambient.js";
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';
import { sanitizeAccountSession } from './clientSanitize.js';
import { createProfileAchievements } from './typed-client/desktop/profileAchievements.js';
import { profileStatisticsModel, summarizeProfileStatistics } from './typed-client/desktop/profileStatistics.js';

function profileEconomy(enabled, stats) {
  return Object.fromEntries(profileStatisticsModel(summarizeProfileStatistics({ stats }), enabled).economy);
}

test('sanitization retains verified and legacy patrol statistics separately', () => {
  const session = sanitizeAccountSession({ account: { id: 'a', username: 'user', stats: { patrolBest: 900, patrolAceRuns: 3, patrolVerifiedBest: 125, patrolVerifiedAceRuns: 1 } } });
  assert.equal(session.account.stats.patrolBest, 900);
  assert.equal(session.account.stats.patrolAceRuns, 3);
  assert.equal(session.account.stats.patrolVerifiedBest, 125);
  assert.equal(session.account.stats.patrolVerifiedAceRuns, 1);
});

test('profile labels legacy and verified patrol values independently', () => {
  const values = profileEconomy(true, { patrolBest: 900, patrolAceRuns: 3, patrolVerifiedBest: 125, patrolVerifiedAceRuns: 1 });
  assert.equal(values['PATROL VERIFIED BEST'], '125');
  assert.equal(values['PATROL LEGACY BEST'], '900');
  assert.equal(values['PATROL VERIFIED ACE RUNS'], '1');
  assert.equal(values['PATROL LEGACY ACE RUNS'], '3');
  const empty = profileEconomy(true, { patrolBest: 0, patrolAceRuns: 0, patrolVerifiedBest: 125, patrolVerifiedAceRuns: 0 });
  assert.ok(!('PATROL LEGACY BEST' in empty));
  assert.ok(!('PATROL LEGACY ACE RUNS' in empty));
  assert.ok(Object.keys(profileEconomy(false, { patrolBest: 900, patrolVerifiedBest: 125 })).every(label => !label.startsWith('PATROL')));
});

test('unlocked patrol achievements disclose uncertain provenance and guest local origin', () => {
  const achievement = { id: 'clean-run', category: 'minigame', title: 'CLEAN RUN', short: 'No misses', detail: 'A clean wave', rarity: 'EPIC' };
  const state = {
    account: { account: {} }, unlockedAchievements: new Set(['clean-run']),
    achievementFilter: 'all', achievementDateFilter: 'all', achievementRarityFilter: 'all',
  };
  const view = createProfileAchievements({ state, catalog: [achievement], patrolEnabled: true, now: () => 0, iconHref: id => '#' + id });
  const card = () => view.collectionModel().grid.cards[0];
  assert.match(card().accessibleName, /MAY INCLUDE LEGACY OR LOCAL UNLOCKS/);
  assert.match(card().provenance, /MAY INCLUDE LEGACY OR LOCAL UNLOCKS/);
  assert.match(view.achievementDetailModel(achievement, true).note, /MAY INCLUDE LEGACY OR LOCAL UNLOCKS/);
  state.unlockedAchievements.clear();
  assert.equal(card().provenance, '');
  assert.doesNotMatch(card().accessibleName, /MAY INCLUDE LEGACY OR LOCAL UNLOCKS/);
  state.unlockedAchievements.add('clean-run');
  state.account = null;
  assert.equal(card().provenance, 'LOCAL UNLOCK');
});

test('ambient Home fly-by best is labeled as local for signed-in players', () => {
  const classes = { add() {}, remove() {}, toggle() {} };
  const target = { classList: classes, style: {}, setAttribute() {}, blur() {}, getBoundingClientRect() { return { left: 0, top: 0, width: 100, height: 50 }; } };
  const area = { getBoundingClientRect() { return { left: 0, top: 0 }; } };
  const score = { textContent: '' };
  const status = { textContent: '' };
  const elements = { '#home-helicopter': target, '.home-sky-atmosphere': area, '#home-patrol-score': score, '#home-patrol-status': status };
  const callbacks = new Map(), storage = new Map();
  let nextTimer = 0;
  const game = createHomeAmbient({
    getDocument: () => ({ querySelector: selector => elements[selector] || null }),
    getState: () => ({ phase: 'home', sound: false, account: { account: {} } }),
    getStorage: () => ({ getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) }),
    enabled: true,
    isReducedMotion: () => false,
    setTimeout(run) { callbacks.set(++nextTimer, run); return nextTimer; },
    clearTimeout(id) { callbacks.delete(id); },
  });
  game.scheduleHomeHelicopter();
  [...callbacks.values()][0]();
  game.hitHomeHelicopter();
  assert.equal(storage.get('poorup.parlor-patrol.best.v1'), '100');
  assert.match(status.textContent, /LOCAL BEST 100/);
});

test('verified scores above 100000 survive account sanitization and profile rendering', () => {
  const session = sanitizeAccountSession({ account: { id: 'a', username: 'user', stats: { patrolVerifiedBest: 1234567 } } });
  assert.equal(session.account.stats.patrolVerifiedBest, 1234567);
  assert.equal(profileEconomy(true, session.account.stats)['PATROL VERIFIED BEST'], '1234567');
});

test('clean-run copy describes a clean wave followed by game over', () => {
  const source = fs.readFileSync(new URL('./clientAchievements.js', import.meta.url), 'utf8')
    .replace(/^import .*;\r?\n/gm, '')
    .replace(/^export \{.*\};\r?\n/gm, '') + '\n;globalThis.items = ACHIEVEMENTS;';
  const context = { PARLOR_PATROL_ENABLED: true };
  vm.runInNewContext(source, context);
  const clean = context.items.find(entry => entry.id === 'clean-run');
  assert.match(clean.short, /clean wave/i);
  assert.match(clean.detail, /full wave without missing a target.*game over/i);
});

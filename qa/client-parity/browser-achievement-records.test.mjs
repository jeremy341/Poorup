import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

// Read from the original client at d4d9b865 before adding TypeScript types.
const badgeMarkup = 'ff6eae4a8597372bb55fad2d38fa69b20943bfaf2672c013e402e02c9a53d538';
const assetBytes = 'c10791dfcc04406ba332cb33edc71e7edd3e924f784c01cb3b8797576467708c';
const hash = data => createHash('sha256').update(data).digest('hex');
globalThis.window = { matchMedia: () => ({ matches: false }) };
const records = await import('../../public/clientAchievements.js');

test('all 52 badge definitions, icon markup and shared SVG art keep their original bytes', () => {
  const report = records.ACHIEVEMENTS.map(badge => [badge, records.achievementIconHref(badge.id), records.achievementIconHTML(badge.id)]);
  assert.equal(report.length, 52);
  assert.equal(hash(JSON.stringify(report)), badgeMarkup);
  assert.equal(hash(readFileSync(new URL('../../public/assets/achievements.svg', import.meta.url))), assetBytes);
  assert.match(readFileSync(new URL('../../public/clientAchievements.js', import.meta.url), 'utf8'), /^\/\/ Generated from client-entry\/clientAchievements\.ts\./);
  const view = readFileSync(new URL('../../public/clientProfileAchievements.js', import.meta.url), 'utf8');
  assert.match(view, /^\/\/ Generated from client-entry\/clientProfileAchievements\.ts\./);
  assert.match(view, /import \{ createProfileAchievements \} from "\.\/typed-client\/desktop\/profileAchievements\.js";/);
});

test('browser achievement loads preserve recognized IDs, exact strings, undated entries and read-only recovery', () => {
  const key = 'poorup.achievements.v1';
  const date = '2026-03-29T14:00:00.000Z';
  const cases = [
    [null, []], ['{}', []], ['null', []], ['[]', []], ['not json', []],
    [JSON.stringify(['full-street', 'unknown-badge', 'patrol-regular', true, 'full-street']), [['full-street', null], ['patrol-regular', null]]],
    [JSON.stringify({ 'no-floor': 'historical text', 'unknown-badge': 'unknown', 'treasure-map': 812, 'patrol-rookie': null }),
      [['no-floor', 'historical text'], ['treasure-map', null], ['patrol-rookie', null]]],
    [JSON.stringify({ version: 2, records: { 'bubble-survivor': date, 'moral-hazard': true, 'last-wallet-standing': null } }),
      [['bubble-survivor', date], ['moral-hazard', null], ['last-wallet-standing', null]]],
    ['{"records":["first-deed"]}', []], ['{"records":null,"first-deed":"legacy fallthrough"}', [['first-deed', 'legacy fallthrough']]],
    ['34', []], ['"ignored"', []],
  ];
  assert.equal(records.ACHIEVEMENT_STORAGE_KEY, key);
  for (const [raw, expected] of cases) {
    globalThis.localStorage = {
      getItem: requested => { assert.equal(requested, key); return raw; },
      setItem: () => assert.fail('reading badges must not rewrite persisted records'),
      removeItem: () => assert.fail('reading badges must not remove persisted records'),
    };
    assert.deepEqual([...records.loadAchievementRecords()], expected, raw);
  }
  globalThis.localStorage = { getItem() { throw new Error('Storage disabled'); } };
  assert.deepEqual([...records.loadAchievementRecords()], []);
  delete globalThis.localStorage;
});

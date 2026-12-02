// The React slot receives display-only fields, not the account, the subject,
// unlock conditions, exact earned dates, or internal private profile metadata.
import assert from 'node:assert/strict';
import test from 'node:test';

globalThis.window = { matchMedia: () => ({ matches: false }) };
globalThis.localStorage = { getItem: () => null, setItem() {} };
const root = { setAttribute() {} };
globalThis.document = { querySelector: s => s === '#achievements-grid' ? root : null, querySelectorAll: () => [] };
const { state } = await import('../../public/clientState.js');
const { renderAchievements } = await import('../../public/clientAccountIdentity.js');
const { installClientRenderers } = await import('../../public/clientRenderer.js');
let projection;
installClientRenderers({ achievements(node, model) { assert.equal(node, root); projection = model; } });

test('the grid receives a viewer-safe whitelist, including after switching to a computer or back to a guest', () => {
  state.account = { account: { id: 'PRIVATE-ACCOUNT-SENTINEL', username: 'PRIVATE-OWNER-SENTINEL' } };
  state.profileSubject = null;
  state.achievementDateFilter = state.achievementRarityFilter = state.achievementFilter = 'all';
  state.unlockedAchievements = new Set(['first-deed', '41st-tile', 'patrol-rookie']);
  state.achievementRecords = new Map([['41st-tile','2002-12-05T12:34:56.000Z']]);
  renderAchievements();
  const card = id => projection.cards.find(row => row.id === id);
  assert.deepEqual(Object.keys(projection).sort(), ['cards', 'emptyMessage']);
  const allowed = ['id','rarity','rarityClass','title','short','provenance','iconHref','category','cardClass','accessibleName'].sort();
  assert.ok(projection.cards.every(row => JSON.stringify(Object.keys(row).sort()) === JSON.stringify(allowed)));
  assert.equal(card('41st-tile').title, 'THE 41ST TILE');
  assert.equal(card('null-player').title, 'SECRET ACHIEVEMENT');
  assert.match(card('patrol-rookie').provenance, /LEGACY OR LOCAL/);
  assert.doesNotMatch(JSON.stringify(projection), /PRIVATE-|2002-12-05|movement sequence|Your wallet was empty/);

  state.profileSubject = { name: 'PRIVATE-SUBJECT-SENTINEL', unlockedIds: new Set(['null-player']) };
  renderAchievements();
  assert.equal(card('41st-tile').title, 'SECRET ACHIEVEMENT');
  assert.equal(card('null-player').title, 'THE NULL PLAYER');
  assert.equal(card('patrol-rookie'), undefined);
  assert.doesNotMatch(JSON.stringify(projection), /PRIVATE-|2002-12-05|movement sequence|Step outside the board/);
  state.profileSubject = state.account = null;
  state.unlockedAchievements = new Set(); state.achievementRecords = new Map();
  renderAchievements();
  assert.equal(projection.cards.filter(row => row.cardClass.includes('is-unlocked')).length, 0);
});

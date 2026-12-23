// Loading the client deletes what Parlor Patrol saved in the browser, and nothing else.
import assert from 'node:assert/strict';

function memoryStorage(entries) {
  const values = new Map(Object.entries(entries));
  return {
    values,
    get length() { return values.size; },
    key: index => [...values.keys()][index] ?? null,
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key),
  };
}

const date = '2026-09-10T10:00:00.000Z';
const local = memoryStorage({
  'poorup.parlor-patrol.best.v1': '300',
  'poorup.night-shift.best.v1': '500',
  'poorup.night-shift.pending.v1.acct.token': '{}',
  'poorup.achievements.v1': JSON.stringify({ version: 2, records: { 'first-deed': date, 'patrol-ace': date, 'clean-run': null } }),
  'poorup.guest-alias.v1': 'KEPT',
});
const session = memoryStorage({ 'poorup.night-shift.pending.v1.acct.token': '{}', 'poorup-client-id': 'client-1' });
globalThis.localStorage = local;
globalThis.sessionStorage = session;
globalThis.window = { matchMedia: () => ({ matches: false }) };

const { state } = await import('./clientState.js');

assert.deepEqual([...local.values.keys()].sort(), ['poorup.achievements.v1', 'poorup.guest-alias.v1']);
assert.deepEqual([...session.values.keys()], ['poorup-client-id']);
assert.deepEqual(JSON.parse(local.getItem('poorup.achievements.v1')), { version: 2, records: { 'first-deed': date } });
assert.deepEqual([...state.unlockedAchievements], ['first-deed']);
console.log('clientRetiredPatrolStorage tests passed');

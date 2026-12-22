import { testGlobals } from './support/globals.ts';
import assert from 'node:assert/strict';

const removedKeys: string[] = [];
testGlobals.localStorage = { getItem: () => null, setItem: () => {}, removeItem: (key: string) => removedKeys.push(key) };
testGlobals.window = { matchMedia: () => ({ matches: false }), location: { pathname: '/' } };
testGlobals.document = { querySelector: () => null, querySelectorAll: () => [] };
const { state } = await import('../../public/clientState.js');
const { configureGameSave, handleRestoreSessionResponse } = await import('../../public/clientGameSave.js');

const shown: string[] = [];
const statuses: Array<{ status: string; announce: boolean }> = [];
configureGameSave({
  showView: (view: string) => shown.push(view),
  setConnectionStatus: (status: string, announce: boolean) => statuses.push({ status, announce }),
  renderAll: () => {},
  emitServer: () => {}
});

state.phase = 'playing';
state.roomCode = 'STALE1';
handleRestoreSessionResponse({ success: false, error: 'No active session found.' }, false);

assert.equal(state.phase, 'home');
assert.equal(state.roomCode, '');
assert.deepEqual(shown, ['home']);
assert.deepEqual(statuses.at(-1), { status: 'online', announce: true });
assert.ok(removedKeys.includes('poorup.save.v1'));

// A failed restore on a tab that never held a room seat must leave local state
// alone; the first restore ack can arrive after the client has moved on.
state.phase = 'playing';
state.roomCode = '';
const shownBefore = shown.length;
const statusesBefore = statuses.length;
handleRestoreSessionResponse({ success: false, error: 'No active session found.' }, false);
assert.equal(state.phase, 'playing');
assert.equal(state.roomCode, '');
assert.equal(shown.length, shownBefore);
assert.equal(statuses.length, statusesBefore);

console.log('client game-save restore failure: stale game view cleared, room-less state preserved');

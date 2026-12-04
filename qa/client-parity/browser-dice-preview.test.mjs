import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';

// Use the actual emitted bridge with only its named five host dependencies
// replaced. The separate desktop fixture exercises the live implementations.
async function withBridge(exercise) {
  const temp = await mkdtemp(join(tmpdir(), 'poorup-dice-preview-'));
  const listeners = new Map(), receivers = new Set(), calls = [];
  const state = {
    gameStarted: true, serverGameStartedAt: 4312, roomCode: 'QA1234', dice: [4, 5], diceRollSequence: 6,
    sound: true, suppressRoomUpdates: false,
  };
  const expectedView = { hidden: false, dock: false };
  const viewport = {
    classList: { contains: word => word === 'is-hidden' && expectedView.hidden },
    hasAttribute: attribute => attribute === 'data-pr-dock' && expectedView.dock,
  };
  const board = {};
  const view = { show: true, host: true, selection: null, display: null, callback: null };
  let policy, last;
  const fixture = {
    state,
    socket: {
      connected: true,
      on(event, listener) { listeners.set(event, listener); },
      off(event, listener) { assert.equal(listeners.get(event), listener); listeners.delete(event); calls.push('disconnect unbound'); },
    },
    ingress: { observeApplied(receive) { receivers.add(receive); return () => { receivers.delete(receive); calls.push('receiver removed'); }; } },
    play(contact) { calls.push(['contact', contact]); return true; },
    register(callback) { policy = callback; return () => { policy = null; calls.push('audio released'); }; },
    mount(options) {
      view.selection = options;
      return {
        prepare() { calls.push('prepare'); return Promise.resolve('ready'); },
        receive(snapshot, settings) { calls.push(['receive', snapshot, settings]); },
        suspend(options) { calls.push(['suspend', options]); },
        dispose() { calls.push('overlay disposed'); },
        inspect() { return { last }; },
      };
    },
  };
  const globals = {
    __poorupDicePreviewFixture: fixture,
    location: { hostname: '127.3.2.1' },
    document: { querySelector(selector) { return selector === '#view-game' && view.show ? viewport : selector === '#board-frame' && view.host ? board : null; } },
    MutationObserver: class {
      constructor(callback) { view.callback = callback; }
      observe(node, options) { view.display = [node, options]; }
      disconnect() { view.callback = null; calls.push('observer disconnected'); }
    },
  };
  const original = Object.fromEntries(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  try {
    for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
    await mkdir(join(temp, 'dice'));
    await copyFile(new URL('../../public/dice/legacy-preview.js', import.meta.url), join(temp, 'dice/legacy-preview.js'));
    await Promise.all(Object.entries({
      'package.json': '{"type":"module"}',
      'clientSocketAdapter.js': 'export const socket = globalThis.__poorupDicePreviewFixture.socket;',
      'clientState.js': 'export const state = globalThis.__poorupDicePreviewFixture.state;',
      'clientRoomProjection.js': 'export const roomIngress = globalThis.__poorupDicePreviewFixture.ingress;',
      'clientSfx.js': 'export const { play: playDiceContact, register: registerDiceCompletionSoundPolicy } = globalThis.__poorupDicePreviewFixture;',
      'dice/entry.js': 'export const mountDicePresentation = globalThis.__poorupDicePreviewFixture.mount;',
    }).map(([file, source]) => writeFile(join(temp, file), source)));
    const bridge = await import(pathToFileURL(join(temp, 'dice/legacy-preview.js')).href);
    await exercise({
      bridge, globals, fixture, calls, state, listeners, receivers, view, expectedView, viewport, board,
      setLast(roll) { last = roll; },
      evaluatePolicy() { return policy?.(); },
    });
  } finally {
    for (const [key, descriptor] of Object.entries(original)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
    await rm(temp, { recursive: true, force: true });
  }
}

test('dice preview is loopback-only and requires the original mounted board', () => withBridge(({ bridge, globals, view, calls }) => {
  globals.location.hostname = 'tiles.invalid';
  assert.throws(() => bridge.mountLocalDicePreview(), /restricted to loopback/);
  globals.location.hostname = 'localhost';
  view.host = false;
  assert.throws(() => bridge.mountLocalDicePreview(), /Load the normal Poorup client/);
  assert.deepEqual(calls, []);
}));

test('dice preview stays passive, preserves placement and audio settings, and releases its original listeners', () => withBridge(({
  bridge, fixture, calls, state, listeners, receivers, view, expectedView, viewport, board, setLast, evaluatePolicy,
}) => {
  const mounted = bridge.mountLocalDicePreview();
  assert.ok(Object.isFrozen(mounted));
  assert.equal(bridge.mountLocalDicePreview({ replaceHud: true }), mounted);
  assert.equal(listeners.size, 1);
  assert.equal(receivers.size, 1);
  assert.equal(view.selection.mount, board);
  assert.equal(view.selection.legacyRoot, viewport);
  assert.equal(view.selection.enabled, true);
  assert.equal(view.selection.replaceHud, false);
  assert.deepEqual(view.display, [viewport, { attributes: true, attributeFilter: ['class'] }]);
  assert.deepEqual(calls, [['receive', { room: { roomCode: 'QA1234' }, game: {
    started: true, startedAt: 4312, diceRollSequence: 6, lastDice: [4, 5],
  } }, { canPresent: false }]]);

  const receive = [...receivers][0];
  const next = { room: { roomCode: 'QA1234' }, game: { diceRollSequence: 7 } };
  receive({ room: { roomCode: 'OTHER' } });
  state.suppressRoomUpdates = true;
  receive(next);
  assert.equal(view.selection.canPresent(), false);
  assert.equal(calls.length, 1);

  state.suppressRoomUpdates = false;
  receive(next);
  assert.deepEqual(calls.at(-1), ['receive', next, undefined]);
  assert.equal(view.selection.canPresent(), true);
  assert.equal(view.selection.placement(), 'upper');
  expectedView.dock = true;
  assert.equal(view.selection.placement(), 'center');
  fixture.socket.connected = false;
  assert.equal(view.selection.canPresent(), false);
  expectedView.hidden = true;
  view.callback();
  assert.deepEqual(calls.at(-1), ['suspend', { baseline: false }]);
  expectedView.hidden = false;
  view.callback();
  assert.equal(calls.at(-1), 'prepare');
  listeners.get('disconnect')();
  assert.deepEqual(calls.at(-1), ['suspend', undefined]);

  assert.equal(view.selection.soundEnabled(), true);
  const contact = { die: 0, contact: 1, gain: .93, atMs: 370 };
  assert.equal(view.selection.onContact(contact), true);
  assert.deepEqual(calls.at(-1), ['contact', contact]);
  setLast({ key: '["QA1234",4312,6]', contactSounds: 2 });
  assert.equal(evaluatePolicy(), true);
  setLast({ key: '["QA1234",4312,6]', contactSounds: 0 });
  assert.equal(evaluatePolicy(), false); // original thud; late contact is now suppressed
  assert.equal(view.selection.soundEnabled(), false);
  state.diceRollSequence++;
  assert.equal(view.selection.soundEnabled(), true);
  state.sound = false;
  assert.equal(view.selection.soundEnabled(), false);

  mounted.dispose();
  assert.deepEqual(calls.slice(-5), ['receiver removed', 'disconnect unbound', 'observer disconnected', 'audio released', 'overlay disposed']);
  assert.equal(listeners.size, 0);
  assert.equal(receivers.size, 0);
  assert.equal(evaluatePolicy(), undefined);
  const again = bridge.mountLocalDicePreview({ replaceHud: true });
  assert.notEqual(again, mounted);
  assert.equal(view.selection.replaceHud, true);
  again.dispose();
}));

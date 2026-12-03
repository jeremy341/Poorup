import assert from 'node:assert/strict';
import { test } from 'node:test';

// Exercise the emitted compatibility URL with the same browser factory
// contract. Nothing here opens a connection or reads a saved account.
const fake = {
  connected: true,
  sent: [],
  transitions: [],
  emit(...args) { this.sent.push(args); },
  disconnect() { this.transitions.push('disconnect'); this.connected = false; },
  connect() { this.transitions.push('connect'); this.connected = true; },
};
let factories = 0;
globalThis.window = {
  io() { assert.equal(this, globalThis.window); factories++; return fake; },
  matchMedia: () => ({ matches: false }),
  addEventListener() {},
};
globalThis.document = { querySelector: () => null, querySelectorAll: () => [], addEventListener() {} };
const adapter = await import('../../public/clientSocketAdapter.js');
const { state } = await import('../../public/clientState.js');
const { roomIngress } = await import('../../public/clientRoomProjection.js');
const { beginAccountAuthTransition, canApplyAccountSocialUpdate } = await import('../../public/clientAccountIdentity.js');
const coreCalls = [];
roomIngress.install(() => () => {}, (event, packet, ack, emit) => {
  coreCalls.push({ event, packet, ack });
  if (event !== 'purchase-property') return false;
  emit(event, packet, ack);
  return true;
});
adapter.configureSocketAdapter({ setConnectionStatus() { assert.fail('an installed socket is not absent'); } });

test('the compatibility URL calls the browser factory once and retains the actual transport', async () => {
  assert.deepEqual(Object.keys(adapter), [
    'configureSocketAdapter', 'emitServer', 'reconnectAccountSocket', 'retryPatrolAfterAuthReady', 'socket',
  ]);
  assert.equal(adapter.socket, fake);
  assert.equal((await import('../../public/clientSocketAdapter.js')).socket, fake);
  assert.equal(factories, 1);
});

test('without a client script the existing offline status precedes the failed acknowledgement', async () => {
  const factory = window.io;
  delete window.io;
  try {
    const noSocket = await import('../../public/clientSocketAdapter.js?client-script-absent');
    const calls = [];
    assert.equal(noSocket.socket, null);
    noSocket.configureSocketAdapter({ setConnectionStatus: (...args) => calls.push(args) });
    noSocket.emitServer('roll-dice', {}, reply => calls.push(reply));
    noSocket.emitServer('player-presence');
    assert.deepEqual(calls, [
      ['offline', true], { success: false, error: 'Live connection unavailable.' }, ['offline', true],
    ]);
    noSocket.reconnectAccountSocket();
  } finally { window.io = factory; }
});

test('core and fallback events use one wire send with the original packet and receipt conventions', () => {
  state.roomCode = 'DOCK17';
  state.serverGameStartedAt = 123456;
  const payload = Object.freeze({ tileIndex: 5, requestId: 'purchase-request' });
  const before = fake.sent.length;
  const results = [];
  const done = reply => results.push(reply);
  adapter.emitServer('purchase-property', payload, done);
  adapter.emitServer('start-game', { requestId: 'new-round' });
  adapter.emitServer('get-economy-snapshot');
  fake.connected = false;
  adapter.emitServer('end-turn', { actionId: 'queued-id' });
  fake.connected = true;
  const sent = fake.sent.slice(before);
  assert.equal(sent.length, 4);
  const [purchase, start, read, queued] = sent;
  assert.deepEqual(purchase, [
    'purchase-property',
    { ...payload, clientId: state.clientId, actionId: 'purchase-request', actionRoomCode: 'DOCK17', actionStartedAt: 123456 },
    done,
  ]);
  assert.equal(purchase[1], coreCalls.find(item => item.event === purchase[0]).packet);
  assert.deepEqual(start, ['start-game', {
    requestId: 'new-round', clientId: state.clientId, actionId: 'new-round', actionRoomCode: 'DOCK17',
  }, undefined]);
  assert.deepEqual(read, ['get-economy-snapshot', { clientId: state.clientId }, undefined]);
  assert.deepEqual(queued, ['end-turn', {
    actionId: 'queued-id', clientId: state.clientId, actionRoomCode: 'DOCK17', actionStartedAt: 123456,
  }, undefined]);
  const receipt = { success: true, detail: ['unchanged'] };
  purchase[2](receipt);
  assert.equal(results[0], receipt);
});

test('account receipt generation still protects only its own events and marks fresh social reads', () => {
  state.account = { account: { id: 'synthetic-only' } };
  try {
    const seen = [];
    const ack = value => seen.push(value);
    adapter.emitServer('get-social-data', {}, ack);
    const stale = fake.sent.at(-1)[2];
    assert.notEqual(stale, ack);
    adapter.emitServer('send-chat', { text: 'sample' }, ack);
    const table = fake.sent.at(-1)[2];
    assert.equal(table, ack);
    beginAccountAuthTransition();
    stale({ success: true, social: { friends: [] } });
    assert.deepEqual(seen, []);
    assert.equal(canApplyAccountSocialUpdate(), false);
    table({ success: true, text: 'sample' });
    assert.deepEqual(seen, [{ success: true, text: 'sample' }]);

    adapter.emitServer('search-players', {}, ack);
    fake.sent.at(-1)[2]({ success: true, social: {} });
    assert.equal(canApplyAccountSocialUpdate(), false);
    adapter.emitServer('get-social-data', {}, ack);
    fake.sent.at(-1)[2]({ success: false, social: {} });
    assert.equal(canApplyAccountSocialUpdate(), false);
    assert.deepEqual(seen.slice(1), [{ success: true, social: {} }, { success: false, social: {} }]);
    const receipt = { success: true, social: { friends: [] } };
    adapter.emitServer('get-social-data', {}, reply => {
      assert.equal(canApplyAccountSocialUpdate(), true, 'freshness is visible to the original receiver');
      assert.equal(reply, receipt);
    });
    fake.sent.at(-1)[2](receipt);
  } finally { state.account = null; }
});

test('explicit reconnect uses the same socket, disconnecting only when connected', () => {
  adapter.reconnectAccountSocket();
  assert.deepEqual(fake.transitions, ['disconnect', 'connect']);
  fake.connected = false;
  adapter.reconnectAccountSocket();
  assert.deepEqual(fake.transitions, ['disconnect', 'connect', 'connect']);
  assert.equal(adapter.socket, fake);
  assert.equal(factories, 1);
});

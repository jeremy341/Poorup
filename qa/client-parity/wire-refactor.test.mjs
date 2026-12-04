import assert from 'node:assert/strict';
import test from 'node:test';
import { sendCoreGameCommand } from '../../client-v2/wire/gameCommands.ts';
import { decodeDirectoryEntry, decodeRoomProjection } from '../../client-v2/wire/roomProjection.ts';
import { projectRoomAuthority } from '../../client-v2/wire/roomAuthority.ts';

const viewer = 'client-a';
function packet() {
  const seat = (id, extra) => ({ id, nickname: id, cash: 0, position: 0,
    disconnected: false, accountLinked: false, ...extra });
  const players = [seat('b'), seat('a', { clientId: viewer, accountId: 'account-a',
    inJail: true, jailTurns: 0, items: [] })];
  const tiles = [null, 'a', 'b', 'gone'].map((ownerId, index) => ({ index, name: String(index),
    type: 'property', ownerId, houseCount: index === 1 ? 2 : 0, mortgaged: index === 2 }));
  return { serverTime: 123, future: { keep: true },
    room: { roomName: 'Fixture', visibility: 'private', roomCode: 'QA1234', hostId: 'a', started: true, players },
    game: { started: true, startedAt: 1, currentPlayerId: 'b', boardVariant: 'standard-40',
      turnOrder: ['b', 'a'], hasRolled: true, diceRollSequence: 0, lastDice: [0, 0],
      presentation: null, players: structuredClone(players), tiles, pendingPurchaseOffer: { playerId: 'a', tileIndex: 0 } } };
}

test('all supported wire commands preserve packet fields, acknowledgement and fallback', () => {
  const ack = () => {};
  const calls = [];
  const send = (...args) => calls.push(args);
  const plain = ['start-game', 'pay-jail-fine', 'use-jail-free', 'declare-bankruptcy'];
  const typed = [['roll-dice', { requestId: '' }], ['end-turn', { requestId: 'end' }],
    ['purchase-property', { tileIndex: 0 }], ['decline-property', { tileIndex: -1 }],
    ['auction-bid', { amount: 0 }], ['auction-bid', { amount: NaN }],
    ...['mortgage', 'unmortgage', 'build-house', 'sell-house'].map(action => ['manage-property', { action, tileIndex: 0 }])];
  for (const event of plain) {
    const value = Object.freeze({ clientId: viewer, future: { keep: true } });
    assert.equal(sendCoreGameCommand(event, value, ack, send), true);
    assert.equal(calls.at(-1)[1], value);
    assert.deepEqual(calls.at(-1), [event, value, ack]);
  }
  for (const [event, fields] of typed) {
    const value = Object.freeze({ clientId: viewer, requestMetadata: 'keep', ...fields });
    assert.equal(sendCoreGameCommand(event, value, ack, send), true);
    assert.deepEqual(calls.at(-1), [event, value, ack]);
    assert.notEqual(calls.at(-1)[1], value);
  }
  const count = calls.length;
  for (const [event, fields] of [['roll-dice', { requestId: 1 }], ['end-turn', {}],
    ['purchase-property', { tileIndex: '0' }], ['decline-property', {}], ['auction-bid', { amount: '1' }],
    ['manage-property', { action: 'future', tileIndex: 0 }], ['manage-property', { action: 'mortgage', tileIndex: '0' }], ['future-command', {}]]) {
    assert.equal(sendCoreGameCommand(event, fields, undefined, send), false);
  }
  assert.equal(calls.length, count);
});

test('projection rejects the first invalid layer without stripping valid extensions', () => {
  const value = packet();
  assert.equal(decodeRoomProjection(value, viewer).value, value);
  assert.equal(decodeRoomProjection(value).value, value);
  const faults = [
    ['envelope', p => { p.serverTime = Infinity; }],
    ['room', p => { p.room.roomCode = null; }],
    ['game', p => { p.game.started = false; }],
    ['seats', p => { p.game.players[0].id = 'a'; }],
    ['viewer', p => { p.room.players[0].items = undefined; }],
    ['board', p => { p.game.tiles[0].index = 1; }],
    ['turn', p => { p.game.lastDice = [0, 6]; }],
    ['presentation', p => { p.game.presentation = { id: 1, actorId: 'a', startedAt: 2, readyAt: 1, dice: [1, 2] }; }],
  ];
  for (let i = 0; i < faults.length; i++) {
    const broken = packet();
    for (const [, corrupt] of faults.slice(i)) corrupt(broken);
    assert.deepEqual(decodeRoomProjection(broken, viewer), { ok: false, reason: faults[i][0] });
  }
});

test('private projection fields belong only to the same viewer in both seat lists', () => {
  const value = packet();
  for (const who of [null, 'other']) assert.deepEqual(decodeRoomProjection(value, who), { ok: false, reason: 'viewer' });
  for (const layer of ['room', 'game']) {
    for (const key of ['accountId', 'items', 'marketPositions', 'bankAccount', 'bankAccountTier', 'clientId']) {
      const broken = packet();
      broken[layer].players[0][key] = key === 'clientId' ? 'other' : 'private';
      assert.deepEqual(decodeRoomProjection(broken, viewer), { ok: false, reason: 'viewer' });
    }
  }
  const mismatch = packet();
  const guest = mismatch.game.players[1];
  delete guest.clientId; delete guest.accountId; delete guest.items;
  assert.deepEqual(decodeRoomProjection(mismatch, viewer), { ok: false, reason: 'viewer' });
  for (const layer of ['room', 'game']) {
    const own = value[layer].players[1];
    delete own.clientId; delete own.accountId; delete own.items;
  }
  assert.equal(decodeRoomProjection(value, null).value, value);
});

test('directory preserves opaque ids, public/private code rules and numeric boundaries', () => {
  const row = { roomId: 'future opaque id', code: null, name: '', visibility: 'public', seats: 0, cap: 0, extra: true };
  assert.equal(decodeDirectoryEntry(row).value, row);
  const privateRow = { ...row, visibility: 'private', code: 'QA1234' };
  assert.equal(decodeDirectoryEntry(privateRow).value, privateRow);
  for (const extra of [{ code: 'QA1234' }, { visibility: 'private' }, { roomId: '' }, { name: null },
    { seats: -1 }, { seats: 1.5 }, { cap: Infinity }, { cap: Number.MAX_SAFE_INTEGER + 1 }]) {
    assert.deepEqual(decodeDirectoryEntry({ ...row, ...extra }), { ok: false, reason: 'directory' });
  }
});

test('authority retains local seat order, detached ownership, pending purchase and turn semantics', () => {
  const value = packet();
  const view = projectRoomAuthority(value, viewer);
  assert.deepEqual(view.seats.map(s => s.clientViewId), ['p1', 'b']);
  assert.equal(view.turnIndex, 1);
  assert.equal(view.turnStage, 'end');
  assert.equal(view.pendingBuyTile, 0);
  assert.deepEqual(view.owners, { 1: 'p1', 2: 'b' });
  assert.deepEqual(view.houses, { 0: 0, 1: 2, 2: 0, 3: 0 });
  assert.deepEqual(view.mortgaged, { 2: true });
  assert.deepEqual(view.jail, { p1: 1 });
  for (const frozen of [view, view.seats, ...view.seats, view.owners, view.houses, view.mortgaged, view.jail]) {
    assert.ok(Object.isFrozen(frozen));
  }
  for (const offer of [null, {}, { playerId: 'b', tileIndex: 0 }, ...[-1, 1.5, '0', Infinity].map(tileIndex => ({ playerId: 'a', tileIndex }))]) {
    value.game.pendingPurchaseOffer = offer;
    assert.equal(projectRoomAuthority(value, viewer).pendingBuyTile, null);
  }
  value.game.extraRollPending = true;
  assert.equal(projectRoomAuthority(value, viewer).turnStage, 'roll');
  value.game.awaitingEndTurn = true;
  assert.equal(projectRoomAuthority(value, viewer).turnStage, 'end');
  assert.deepEqual(projectRoomAuthority(value, null).seats.map(s => s.clientViewId), ['b', 'a']);
  value.game.tiles[1].ownerId = null;
  assert.equal(view.owners[1], 'p1');
  assert.equal(projectRoomAuthority(value, viewer).owners[1], undefined);
});

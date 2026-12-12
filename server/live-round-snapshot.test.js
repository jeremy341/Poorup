import assert from 'node:assert/strict';
import { RoomManager } from './roomManager.js';
import { GameState } from './gameLogic.js';
import { applyLiveRound, liveRoundSnapshot, prepareLiveRound } from './liveRoundSnapshot.js';
import { createMemoryAuthoritativeStore } from './authoritativeStore.js';
import { createRoomPersistence } from './roomStore.js';
import { GAME_ACTION_CATALOG } from './serverSocketGame.js';
import { isDurableGameEvent, CLIENT_DURABLE_GAME_EVENTS } from '../public/gameActionIds.js';

const gameEvents = new Set(GAME_ACTION_CATALOG.map(entry => entry.event));
assert.deepEqual(CLIENT_DURABLE_GAME_EVENTS, new Set([...gameEvents, 'start-game'].filter(event => isDurableGameEvent(event, gameEvents))));
const sharedEvents = new Set(['roll-dice', 'get-bank-loan-offer', 'get-economy-snapshot', 'player-presence']);
assert.equal(isDurableGameEvent('start-game', sharedEvents), true, 'account-writing start is durable without a game catalog entry');
assert.equal(isDurableGameEvent('roll-dice', sharedEvents), true, 'accepted registered gameplay is durable');
assert.equal(isDurableGameEvent('purchase-property', sharedEvents), false, 'the server checks its handler catalog, not the browser list');
for (const readOnlyEvent of ['get-bank-loan-offer', 'get-economy-snapshot', 'player-presence']) {
  assert.equal(isDurableGameEvent(readOnlyEvent, sharedEvents), false, 'reads and presence are never journaled');
  assert.equal(CLIENT_DURABLE_GAME_EVENTS.has(readOnlyEvent), false, 'the browser does not attach action IDs to reads or presence');
}


const manager = new RoomManager();
const room = manager.createRoom({ clientId: 'encoded_host', socketId: 'socket-host', nickname: 'Host' });
room.addOrReconnectPlayer({ clientId: 'encoded_guest', socketId: 'socket-guest', nickname: 'Guest' });
assert.equal(room.startGame().success, true);
const host = room.getPlayerBySocket('socket-host');
host.fullGroups.add('Blue');
host.bankLoan = { remaining: 100, residualDebt: 100 };
room.game.openDebtSettlement({
  player: host, amount: host.cash + 90, message: 'bank debt',
  hooks: { kind: 'defaulted-bank-loan', loan: host.bankLoan, collateralCredit: true },
  turnOptions: { allowExtraRoll: false }
});
room.game.contractTransactions.set('receipt-1', { success: true, example: 'previous outcome' });
room.game.tradeTransactions.rememberTerminal('expired-1', Date.now() + 50_000);
room.game.itemTransactions.set('item-1', { success: true });

const snapshot = liveRoundSnapshot(room);
assert.equal(prepareLiveRound({ ...snapshot, schema: -1 }), null);
const restoredData = prepareLiveRound(JSON.parse(JSON.stringify(snapshot)));
const restoredManager = new RoomManager();
const restored = restoredManager.restoreLiveRound(snapshot);
const seat = restored.game.getPlayerById(host.id);
assert.equal(seat.disconnected, true);
assert.equal(seat.socketId, null);
assert.ok(seat.fullGroups instanceof Set);
assert.equal(seat.fullGroups.has('Blue'), true);
assert.equal(restored.game.pendingPaymentHooks.loan, seat.bankLoan, 'preserves shared graph references after decoding');
assert.deepEqual(restored.game.contractTransactions.get('receipt-1'), { success: true, example: 'previous outcome' });
assert.deepEqual(restored.game.tradeTransactions.get('expired-1'), { success: false, error: 'REQUEST_ID_EXPIRED' });
assert.deepEqual(restored.game.itemTransactions.get('item-1'), { success: true });
assert.equal(restoredManager.getRoomBySocket('socket-host'), null);
assert.equal(Object.getPrototypeOf(restored.game), GameState.prototype, 'rehydration reuses the public GameState prototype');
assert.equal(hasCoreAndMixins(restored.game), true);
assert.equal(Object.getPrototypeOf(restored.game.contractTransactions), Object.getPrototypeOf(room.game.contractTransactions),
  'the replay cache is restored into the same class, not a plain Map');
assert.equal(Object.getOwnPropertyDescriptor(GameState.prototype, 'resetTableState').enumerable, false);
assert.equal(Object.getOwnPropertyDescriptor(GameState.prototype, 'rollDice').enumerable, true);

function hasCoreAndMixins(game) {
  return ['resetForNewGame', 'rollDice', 'syncDebtFlags', 'processPlayerContracts', 'getGameSummary']
    .every(method => typeof game[method] === 'function');
}


const copy = anotherRoomWithSameEnvelope();
applyLiveRound(copy, restoredData, Date.now(), 1000);
assert.equal(copy.game.pendingPaymentHooks.loan, copy.game.getPlayerById(host.id).bankLoan);
const oldSeat = copy.game.getPlayerById(host.id);
const deadline = oldSeat.disconnectDeadline;
const secondSeat = copy.game.players.find(player => player !== oldSeat);
const previousDeck = copy.game.surpriseDeck;
copy.game.resetForNewGame();
assert.strictEqual(copy.game.getPlayerById(host.id), oldSeat, 'rematch resets the existing seat object');
assert.equal(oldSeat.disconnected, true, 'rematch retains reconnect grace');
assert.equal(oldSeat.disconnectDeadline, deadline);
assert.equal(oldSeat.cash, copy.game.settings.startingCash);
assert.deepEqual(oldSeat.properties, []);
assert.notStrictEqual(oldSeat.properties, secondSeat.properties);
assert.notStrictEqual(oldSeat.fullGroups, secondSeat.fullGroups);
assert.equal(oldSeat.fullGroups.size, 0);
assert.notStrictEqual(copy.game.surpriseDeck, previousDeck);
assert.equal(copy.game.pendingPayment, null);
assert.equal(copy.game.contractTransactions.get('receipt-1'), undefined);
assert.equal(copy.game.tradeTransactions.get('expired-1'), undefined);
assert.equal(copy.game.itemTransactions.get('item-1'), undefined);

function anotherRoomWithSameEnvelope() {
  return new RoomManager().restoreLobby(snapshot.lobby);
}

const store = createMemoryAuthoritativeStore();
const persistence = createRoomPersistence({ store, roomManager: manager, liveRounds: true });
persistence.commitRound(room);
assert.equal(store.readRoom(room.roomCode).snapshot.kind, 'live-round');
assert.equal(createRoomPersistence({ store, roomManager: new RoomManager() }).restore().restored, 0, 'disabled pilot ignores rather than erases valid live rows');
assert.equal(store.readRoom(room.roomCode).found, true);
room.destroyed = true;
persistence.commitRound(room);
assert.equal(store.readRoom(room.roomCode).found, false, 'destroyed room is removed synchronously');
console.log('live round checkpoint: identity, schema, debt state, replay cache, rollback guard and deletion verified');

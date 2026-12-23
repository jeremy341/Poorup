import assert from 'node:assert/strict';
import nodeCrypto from 'crypto';
import { RoomManager } from './gameLogic.js';

// The consecutive-doubles streak belongs to the seated roller. A turn ending on doubles without an extra roll (Go to Prison, Vacation,
// a jail card, a disconnect skip) must not hand its count to the next seat, which would jail that seat one roll early.

const original = nodeCrypto.randomInt;
const diceQueue = [];
nodeCrypto.randomInt = (min, max) => (min === 1 && max === 7 && diceQueue.length ? diceQueue.shift() : original(min, max));

function fixture(playerCount = 2) {
  const manager = new RoomManager();
  const room = manager.createRoom({ socketId: 'socket-a', clientId: 'client-a', nickname: 'A' });
  room.addOrReconnectPlayer({ socketId: 'socket-b', clientId: 'client-b', nickname: 'B' });
  if (playerCount > 2) room.addOrReconnectPlayer({ socketId: 'socket-c', clientId: 'client-c', nickname: 'C' });
  assert.equal(room.startGame().success, true);
  return room;
}

// B's landings are kept plain: Accra (6) is B's own deed and tile 10 is a jail visit.
function primeSuccessorDoubles(room, successor) {
  room.game.getTile(6).ownerId = successor.id;
  successor.position = 2;
}

let passed = 0;

// A doubles roll onto Go to Prison (tile 30) ends the turn. B must start at
// zero, so B's third doubles (not second) sends B to jail.
{
  const room = fixture();
  const game = room.game;
  const [a, b] = game.players;
  a.position = 24;
  diceQueue.push(3, 3); // 24 + 6 = 30 -> Go to Prison
  assert.equal(room.rollDice('socket-a').success, true);
  assert.equal(a.position, 10, 'Go to Prison parks the roller in jail');
  assert.equal(game.awaitingEndTurn, true);
  assert.equal(room.endTurn('socket-a').success, true);
  assert.equal(game.currentPlayerId, b.id);
  assert.equal(game.consecutiveDoubles, 0, 'the successor starts its own doubles streak');

  primeSuccessorDoubles(room, b);
  diceQueue.push(2, 2); // 2 + 4 = 6, B's own deed
  assert.equal(room.rollDice('socket-b').success, true);
  assert.equal(game.consecutiveDoubles, 1);
  assert.equal(game.extraRollPending, true);

  diceQueue.push(2, 2); // 6 + 4 = 10, jail visit with doubles pending
  assert.equal(room.rollDice('socket-b').success, true);
  assert.equal(b.inJail, false, 'second doubles of B must not jail B');
  assert.equal(game.consecutiveDoubles, 2);
  assert.equal(game.extraRollPending, true);

  diceQueue.push(3, 3); // third doubles of B
  assert.equal(room.rollDice('socket-b').success, true);
  assert.equal(b.inJail, true, 'third doubles of B jails B');
  assert.equal(game.consecutiveDoubles, 0);
  assert.equal(game.currentPlayerId, a.id);
  passed += 1;
}

// The same carry-over applies when a go-to-jail card ends the doubles turn: the card
// path resolves the turn without an extra roll.
{
  const room = fixture();
  const game = room.game;
  const [a, b] = game.players;
  a.position = 4;
  diceQueue.push(3, 3); // 4 + 6 = 10, jail visit with doubles pending
  assert.equal(room.rollDice('socket-a').success, true);
  assert.equal(game.consecutiveDoubles, 1, 'the roller keeps its own streak until the turn passes');
  game.applyCard(a, { action: 'goToJail', text: 'Go directly to Prison' }, {});
  assert.equal(a.inJail, true);
  assert.equal(room.endTurn('socket-a').success, true);
  assert.equal(game.currentPlayerId, b.id);
  assert.equal(game.consecutiveDoubles, 0);
  passed += 1;
}

// Control: doubles that keep the turn (extra roll), then a non-double
// on a plain tile, must leave the count at zero for the successor.
{
  const room = fixture();
  const game = room.game;
  const [a, b] = game.players;
  a.position = 4;
  diceQueue.push(3, 3); // 4 + 6 = 10, jail visit with doubles pending
  assert.equal(room.rollDice('socket-a').success, true);
  assert.equal(game.consecutiveDoubles, 1);
  assert.equal(game.extraRollPending, true);
  game.getTile(13).ownerId = a.id; // Chiang Mai, A's own deed -> plain landing
  diceQueue.push(1, 2); // 10 + 3 = 13
  assert.equal(room.rollDice('socket-a').success, true);
  assert.equal(game.consecutiveDoubles, 0);
  assert.equal(room.endTurn('socket-a').success, true);
  assert.equal(game.currentPlayerId, b.id);
  assert.equal(game.consecutiveDoubles, 0);
  passed += 1;
}

// Disconnect skip: the roller disconnects with an extra roll pending; the
// skip hands the turn on and the successor must start at zero.
{
  const room = fixture(3);
  const game = room.game;
  const [a, b] = game.players;
  a.position = 4;
  diceQueue.push(3, 3); // lands on Jail visit with doubles pending
  assert.equal(room.rollDice('socket-a').success, true);
  assert.equal(game.consecutiveDoubles, 1);
  a.disconnected = true;
  game.skipDisconnectedCurrentPlayer();
  assert.equal(game.currentPlayerId, b.id);
  assert.equal(game.consecutiveDoubles, 0, 'a disconnect skip does not carry the streak');

  primeSuccessorDoubles(room, b);
  diceQueue.push(2, 2);
  assert.equal(room.rollDice('socket-b').success, true);
  diceQueue.push(2, 2);
  assert.equal(room.rollDice('socket-b').success, true);
  assert.equal(b.inJail, false, 'B is not jailed on its second doubles after a skip');
  passed += 1;
}

nodeCrypto.randomInt = original;
console.log(`turn doubles carry: ${passed} passed, 0 failed`);

// From turn-off-roll-settle.test.js.
{
// A parked debt settles the roll only for the seat that landed on it. An off-turn debtor (a bank-loan default parked during round
// processing) or a seat that has not rolled yet must not mark the current player's roll as resolved: the current player could
// otherwise end a turn it never rolled.

const original = nodeCrypto.randomInt;
const diceQueue = [];
nodeCrypto.randomInt = (min, max) => (min === 1 && max === 7 && diceQueue.length ? diceQueue.shift() : original(min, max));

function trioRoom() {
  const manager = new RoomManager();
  const room = manager.createRoom({ socketId: 'socket-a', clientId: 'client-a', nickname: 'A' });
  room.addOrReconnectPlayer({ socketId: 'socket-b', clientId: 'client-b', nickname: 'B' });
  room.addOrReconnectPlayer({ socketId: 'socket-c', clientId: 'client-c', nickname: 'C' });
  assert.equal(room.startGame().success, true);
  return room;
}

let passed = 0;

// Off-turn bank default settles while A (current) has not rolled.
{
  const room = trioRoom();
  const game = room.game;
  const [a, , c] = game.players;
  assert.equal(game.currentPlayerId, a.id);
  assert.equal(game.hasRolled, false);
  c.cash = 0;
  game.openDebtSettlement({ player: c, creditor: null, amount: 100, message: 'The bank calls in a defaulted loan.', turnOptions: {}, hooks: {} });
  assert.equal(game.pendingPayment?.playerId, c.id);
  c.cash = 100;
  assert.equal(game.trySettlePendingPayment(), true);
  assert.equal(game.pendingPayment, null);
  assert.equal(game.awaitingEndTurn, false, 'an off-turn settlement must not resolve the current roll');
  assert.equal(game.rollTurnRejection(a), null, 'A can still roll');
  assert.deepEqual(room.endTurn('socket-a'), { success: false, error: 'Resolve your roll before ending the turn.' });
  assert.equal(game.currentPlayerId, a.id);
  passed += 1;
}

// Control: the roll owner's own debt settles after landing, and the turn
// resolves as before (awaiting an explicit end).
{
  const room = trioRoom();
  const game = room.game;
  const [a, b] = game.players;
  a.cash = 0;
  a.position = 0;
  diceQueue.push(1, 3); // 0 + 4 = Earnings Tax
  assert.equal(room.rollDice('socket-a').success, true);
  assert.equal(game.pendingPayment?.playerId, a.id, 'the tax parks a debt for the roller');
  assert.equal(game.awaitingEndTurn, false);
  a.cash = game.pendingPayment.amountRemaining + 50;
  assert.equal(game.trySettlePendingPayment(), true);
  assert.equal(game.awaitingEndTurn, true, 'the roll owner settling its own debt resolves the roll');
  assert.equal(room.endTurn('socket-a').success, true);
  assert.equal(game.currentPlayerId, b.id);
  passed += 1;
}

// The debtor is the current seat but has not rolled yet (a round-processing
// debt that matured before its owner's turn began). Settling it must not end the roll either.
{
  const room = trioRoom();
  const game = room.game;
  const [, b] = game.players;
  game.currentPlayerId = b.id;
  game.hasRolled = false;
  b.cash = 0;
  game.openDebtSettlement({ player: b, creditor: null, amount: 80, message: 'The bank calls in a defaulted loan.', turnOptions: {}, hooks: {} });
  b.cash = 80;
  assert.equal(game.trySettlePendingPayment(), true);
  assert.equal(game.awaitingEndTurn, false, 'a seat that has not rolled cannot end its turn after a debt settles');
  assert.equal(game.rollTurnRejection(b), null);
  assert.equal(room.endTurn('socket-b').success, false);
  assert.equal(game.currentPlayerId, b.id);
  passed += 1;
}

nodeCrypto.randomInt = original;
console.log(`turn off-roll settle: ${passed} passed, 0 failed`);
}

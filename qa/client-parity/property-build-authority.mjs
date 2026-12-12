// Normal Socket.IO match on an isolated loopback server. Only dice faces are fixed.
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { io } from 'socket.io-client';
import { serverFixture } from './fixture.mjs';

const server = await serverFixture({ dice: [
  4, 6, 2, 3, 4, 6, 2, 3, 5, 6, 2, 3, 2, 4, 2, 3, 1, 1
] });
const sockets = [];
async function connect() {
  const socket = io(server.url, { reconnection: false, transports: ['websocket'] });
  const session = { socket, state: null };
  sockets.push(socket);
  socket.on('update-state', state => { session.state = state; });
  await new Promise((resolve, reject) => {
    socket.once('connect', resolve);
    socket.once('connect_error', reject);
  });
  return session;
}

async function action(session, event, payload = {}) {
  const result = await session.socket.timeout(3500).emitWithAck(event, payload);
  assert.equal(result?.success, true, `${event}: ${JSON.stringify(result)}`);
  return result;
}

async function waitFor(session, predicate) {
  const deadline = Date.now() + 7000;
  while (Date.now() < deadline) {
    const game = session.state?.game;
    if (game && predicate(game)) return game;
    await sleep(20);
  }
  throw new Error('Expected game state was not received.');
}

try {
  const host = await connect();
  const guest = await connect();
  const { roomCode } = await action(host, 'create-room', {
    clientId: 'property-host', nickname: 'Alex', visibility: 'private', roomCode: 'BUILD1'
  });
  await action(guest, 'join-room', { clientId: 'property-guest', nickname: 'Morgan', roomCode });
  await action(host, 'set-setting', { key: 'auction', value: false });
  await action(host, 'start-game');
  const current = await waitFor(host, game => game.started);
  const hostId = current.currentPlayerId;
  const guestId = current.players.find(player => player.id !== hostId).id;
  let previousRoll = current.diceRollSequence;
  async function turn(session, playerId, position, propertyAction, end = true) {
    await action(session, 'roll-dice');
    const landed = await waitFor(session, game => game.diceRollSequence > previousRoll
      && game.players.find(player => player.id === playerId)?.position === position);
    previousRoll = landed.diceRollSequence;
    await sleep(Math.max(0, landed.presentation.readyAt - Date.now()) + 25);
    if (propertyAction) await action(session, propertyAction, { tileIndex: position });
    if (end) await action(session, 'end-turn');
  }
  // Acquire the ordinary two-deed dark-blue set without seeding ownership.
  await turn(host, hostId, 10);
  await turn(guest, guestId, 5, 'decline-property');
  await turn(host, hostId, 20);
  await turn(guest, guestId, 10);
  await turn(host, hostId, 31, 'decline-property');
  await turn(guest, guestId, 15, 'decline-property');
  await turn(host, hostId, 37, 'purchase-property');
  await turn(guest, guestId, 20);
  await turn(host, hostId, 39, 'purchase-property', false);
  const projectedCash = game => game.players.find(player => player.id === hostId).cash;
  const exactDeed = (game, index) => game.tiles.find(tile => tile.index === index);
  const before = await waitFor(host, game => exactDeed(game, 39)?.ownerId === hostId);
  assert.equal(exactDeed(before, 37).ownerId, hostId);
  const initialCash = projectedCash(before);
  const initialHouses = exactDeed(before, 37).houseCount;
  assert.equal(initialHouses, 0);
  await action(host, 'manage-property', { tileIndex: 37, action: 'build-house' });
  for (const seat of [host, guest]) {
    const built = await waitFor(seat, game => exactDeed(game, 37)?.houseCount === 1);
    assert.equal(projectedCash(built), initialCash - 200);
  }
  await action(host, 'manage-property', { tileIndex: 37, action: 'sell-house' });
  for (const seat of [host, guest]) {
    const sold = await waitFor(seat, game => exactDeed(game, 37)?.houseCount === 0);
    assert.equal(projectedCash(sold), initialCash - 100);
    assert.equal(exactDeed(sold, 37).ownerId, hostId);
  }
  console.log('Live property: two clients agreed on set ownership, $200 build, $100 resale, and final cash.');
} finally {
  for (const socket of sockets) socket.close();
  await server.close();
}

// Lobby readiness (room seat agreement to start). Unrelated to the /readyz deploy gate.
import assert from 'node:assert/strict';
import { RoomManager } from './rooms.js';
import { pendingReadyMessage, pendingReadySeats, seatReadiness } from './lobbyReadiness.js';

let passed = 0;
function check(name, run) {
  run();
  passed += 1;
  console.log(`PASS - ${name}`);
}

function table({ guests = [], bots = 0 } = {}) {
  const manager = new RoomManager();
  const room = manager.createRoom({ socketId: 'sock-host', clientId: 'client-host', nickname: 'Host', visibility: 'private', roomCode: 'RDY001' });
  guests.forEach(name => {
    const joined = room.addOrReconnectPlayer({ socketId: `sock-${name}`, clientId: `client-${name}`, nickname: name });
    assert.equal(joined.success, true, joined.error);
  });
  if (bots) room.setRoomSetting('bots', bots);
  room.ensureBots();
  return room;
}

const seat = (room, name) => room.game.players.find(player => player.nickname === name);

check('a solo host with a computer seat starts without any Ready press', () => {
  const room = table({ bots: 1 });
  assert.equal(room.game.players.length, 2);
  assert.deepEqual(pendingReadySeats(room.game), []);
  assert.equal(room.startGame({ requireReady: true }).success, true);
});

check('bots and the host always read as ready; a guest only after pressing Ready', () => {
  const room = table({ guests: ['Gus'], bots: 1 });
  assert.equal(seatReadiness(room.game, seat(room, 'Host')), true, 'host counts as ready');
  assert.equal(seatReadiness(room.game, room.game.players.find(player => player.isBot)), true, 'a computer seat is ready');
  assert.equal(seatReadiness(room.game, seat(room, 'Gus')), false);
  assert.equal(room.setPlayerReady('sock-Gus', true).ready, true);
  assert.equal(seatReadiness(room.game, seat(room, 'Gus')), true);
});

check('the authoritative start refuses until every connected guest is ready and names who is pending', () => {
  const room = table({ guests: ['Gus', 'Ivy'] });
  const refused = room.startGame({ requireReady: true });
  assert.deepEqual(refused, { success: false, code: 'players-not-ready', error: 'Waiting for Gus, Ivy to press Ready.' });
  assert.equal(room.game.started, false, 'a refused start changes nothing');
  room.setPlayerReady('sock-Gus', true);
  assert.equal(room.startGame({ requireReady: true }).error, 'Waiting for Ivy to press Ready.');
  room.setPlayerReady('sock-Ivy', true);
  assert.equal(room.startGame({ requireReady: true }).success, true);
});

check('a guest can un-ready, and the plain engine start is not gated', () => {
  const room = table({ guests: ['Gus'] });
  room.setPlayerReady('sock-Gus', true);
  assert.equal(room.setPlayerReady('sock-Gus', false).ready, false);
  assert.equal(room.startGame({ requireReady: true }).code, 'players-not-ready');
  assert.equal(room.startGame().success, true, 'engine and simulation callers keep the ungated start');
});

check('ready is a strict boolean toggle and only a seated non-host human may use it', () => {
  const room = table({ guests: ['Gus'] });
  assert.equal(room.setPlayerReady('sock-Gus', 'yes').ready, false, 'a truthy string is not a ready press');
  assert.deepEqual(room.setPlayerReady('sock-host', true), { success: false, error: 'The host starts the round.' });
  assert.equal(room.setPlayerReady('sock-stranger', true).success, false);
  room.setPlayerReady('sock-Gus', true);
  room.startGame();
  assert.deepEqual(room.setPlayerReady('sock-Gus', false), { success: false, error: 'The round has already started.' });
});

check('a changed rule clears guest readiness so nobody starts on rules they did not see', () => {
  const room = table({ guests: ['Gus'] });
  room.setPlayerReady('sock-Gus', true);
  assert.equal(room.setRoomSetting('startingCash', '2000').changed, true);
  assert.equal(seat(room, 'Gus').ready, false);
  room.setPlayerReady('sock-Gus', true);
  room.setRoomSetting('startingCash', '2000');
  assert.equal(seat(room, 'Gus').ready, true, 'repeating the same value keeps readiness');
});

check('a disconnected guest neither blocks the host nor counts as ready', () => {
  const room = table({ guests: ['Gus', 'Ivy'] });
  room.setPlayerReady('sock-Gus', true);
  room.setPlayerReady('sock-Ivy', true);
  const ivy = seat(room, 'Ivy');
  ivy.disconnected = true;
  assert.equal(seatReadiness(room.game, ivy), false, 'a dropped seat is not ready');
  assert.deepEqual(pendingReadySeats(room.game), [], 'and it cannot be waited on');
});

check('starting a round clears every ready flag so a new round never inherits one', () => {
  const room = table({ guests: ['Gus'] });
  room.setPlayerReady('sock-Gus', true);
  assert.equal(room.startGame({ requireReady: true }).success, true);
  assert.equal(seat(room, 'Gus').ready, false);
});

check('a rematch keeps the host-only Rematch flow: guests need no Ready press and flags stay clear', () => {
  const room = table({ guests: ['Gus'] });
  room.setPlayerReady('sock-Gus', true);
  room.startGame({ requireReady: true });
  room.game.endGame();
  assert.equal(room.matchFinished, true);
  assert.deepEqual(room.setPlayerReady('sock-Gus', true), { success: false, error: 'The host starts the rematch.' });
  assert.equal(room.startGame({ requireReady: true }).success, true, 'the host rematch is not gated');
  assert.equal(seat(room, 'Gus').ready, false);
  assert.equal(room.matchFinished, false);
});

check('room summaries publish the computed readiness for every seat', () => {
  const room = table({ guests: ['Gus'], bots: 1 });
  const readyBySeat = () => Object.fromEntries(room.getRoomSummary().players.map(player => [player.nickname, player.ready]));
  const bot = room.game.players.find(player => player.isBot).nickname;
  assert.deepEqual(readyBySeat(), { Host: true, Gus: false, [bot]: true });
  room.setPlayerReady('sock-Gus', true);
  assert.equal(readyBySeat().Gus, true);
});

check('pendingReadyMessage truncates long waits', () => {
  const seats = ['A', 'B', 'C', 'D', 'E'].map(nickname => ({ nickname }));
  assert.equal(pendingReadyMessage(seats), 'Waiting for A, B, C and 2 more to press Ready.');
});

console.log(`lobby readiness: ${passed} passed, 0 failed`);

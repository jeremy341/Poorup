import assert from 'node:assert/strict';
import { RoomManager } from './gameLogic.js';
import { ensureRoomHost } from './roomSeat.js';
import { registerAccountSocketHandlers } from './serverSocketAccount.js';
import { setOpsTelemetry } from './opsTelemetry.js';

const manager = new RoomManager();
const socket = {
  id: 'settings-host',
  data: {},
  rooms: new Set(),
  join() {},
  leave() {},
  emit() {}
};
const room = manager.createRoom({ socketId: socket.id, clientId: 'settings-host-client', nickname: 'Host', visibility: 'private', roomCode: 'SET001' });
room.addOrReconnectPlayer({ socketId: 'settings-guest-one', clientId: 'settings-guest-one', nickname: 'Guest One' });
room.addOrReconnectPlayer({ socketId: 'settings-guest-two', clientId: 'settings-guest-two', nickname: 'Guest Two' });
const callbacks = new Map();
const runtime = {
  accountStore: {},
  roomManager: manager,
  social: { accountForSocket() { return null; } },
  getRoomForSocket() { return room; },
  emitRoomState() {},
  scheduleRoomsUpdated() {},
  leaveAllGameRooms() {},
  detachSocketFromOtherRoom() {},
  clearDisconnectTimer() {},
  reassignHostIfNeeded() {},
  emitPendingInteractions() {},
  io: { in() { return { emit() {} }; } }
};
registerAccountSocketHandlers((event, handler) => callbacks.set(event, handler), socket, runtime);

function invoke(payload) {
  let result;
  callbacks.get('set-setting')(payload, response => { result = response; });
  return result;
}

assert.deepEqual(invoke({ key: 'not-a-setting', value: true }), { success: false, error: 'Unknown room setting.' });
assert.deepEqual(invoke({ key: 'startingCash', value: 'not-number' }), { success: false, error: 'Invalid value for startingCash.' });
assert.deepEqual(invoke({ key: 'maxPlayers', value: 2 }), { success: false, error: 'Room capacity cannot be lower than the number of active players.' });
assert.deepEqual(invoke({ key: 'startingCash', value: 1800 }), { success: true });
assert.equal(room.settings.startingCash, 1800);
assert.deepEqual(invoke({ key: 'botBrain', value: 'no-ai' }), { success: true });
runtime.botProviderStatus = () => ({ state: 'quota-exhausted', revision: 1, reason: 'credits-exhausted' });
assert.deepEqual(invoke({ key: 'botBrain', value: 'ai' }), { success: false, code: 'AI_CREDITS_EXHAUSTED', error: 'AI credits are exhausted. Choose NO-AI COMPUTER.' });
assert.equal(room.settings.botBrain, 'no-ai');
assert.deepEqual(invoke({ key: 'botBrain', value: { unexpected: true } }), { success: false, code: 'AI_CREDITS_EXHAUSTED', error: 'AI credits are exhausted. Choose NO-AI COMPUTER.' });

function makeSocket(id) {
  return {
    id,
    data: {},
    rooms: new Set([id]),
    emitted: [],
    join(roomCode) { this.rooms.add(roomCode); },
    leave(roomCode) { this.rooms.delete(roomCode); },
    emit(event, payload) { this.emitted.push({ event, payload }); }
  };
}

function registerRoomHarness(roomManager, testSocket, snapshots, delivered = []) {
  const handlers = new Map();
  const testRuntime = {
    accountStore: {},
    roomManager,
    social: { accountForSocket() { return null; } },
    getRoomForSocket() { return roomManager.getRoomBySocket(testSocket.id); },
    emitRoomState(roomState) { snapshots.push(roomState); },
    scheduleRoomsUpdated() {},
    leaveAllGameRooms() {},
    detachSocketFromOtherRoom() {},
    clearDisconnectTimer() {},
    reassignHostIfNeeded() {},
    emitPendingInteractions() {},
    destroyRoom(roomState) { roomManager.rooms.delete(roomState.roomCode); },
    io: { in(target) { return { emit(event, payload) { delivered.push({ target, event, payload }); } }; } }
  };
  registerAccountSocketHandlers((event, handler) => handlers.set(event, handler), testSocket, testRuntime);
  return handlers;
}

function accountRoomScenario(id, started = false, includeGuest = true) {
  const roomManager = new RoomManager();
  const host = makeSocket(`${id}-host`);
  const guest = makeSocket(`${id}-guest`);
  const room = roomManager.createRoom({ socketId: host.id, clientId: `${id}-host-client`, nickname: 'Host', visibility: 'private', roomCode: `${id.slice(0, 3)}001` });
  if (includeGuest) {
    room.addOrReconnectPlayer({ socketId: guest.id, clientId: `${id}-guest-client`, nickname: 'Guest' });
    roomManager.socketRoom.set(guest.id, room);
  }
  if (started) assert.equal(room.startGame().success, true);
  const snapshots = [];
  const delivered = [];
  const handlers = registerRoomHarness(roomManager, started ? host : guest, snapshots, delivered);
  return { roomManager, host, guest, room, snapshots, delivered, handlers };
}

const freshJoin = accountRoomScenario('JOIN', false, false);
const freshJoinAck = { value: null };
freshJoin.handlers.get('join-room')({ roomCode: freshJoin.room.roomCode, clientId: 'JOIN-guest-client', nickname: 'Guest' }, value => { freshJoinAck.value = value; });
assert.equal(freshJoinAck.value?.success, true);
assert.equal(freshJoin.room.game.feed.filter(entry => entry.text === 'Guest joined the room.').length, 1);
assert.equal(freshJoin.delivered.filter(entry => entry.event === 'system-message').length, 0, 'fresh join is represented once by the authoritative feed');

const reconnect = accountRoomScenario('RECONNECT');
const reconnectingPlayer = reconnect.room.game.getPlayerByClient('RECONNECT-guest-client');
reconnectingPlayer.socketId = null;
reconnectingPlayer.disconnected = true;
reconnect.guest.id = 'RECONNECT-guest-replacement';
reconnect.guest.rooms = new Set([reconnect.guest.id]);
reconnect.roomManager.socketRoom.set(reconnect.guest.id, reconnect.room);
const reconnectEvents = [];
const reconnectHandlers = registerRoomHarness(reconnect.roomManager, reconnect.guest, reconnect.snapshots, reconnectEvents);
reconnectHandlers.get('join-room')({ roomCode: reconnect.room.roomCode, clientId: 'RECONNECT-guest-client', nickname: 'Guest' }, () => {});
assert.equal(reconnectEvents.filter(entry => entry.event === 'system-message').length, 1, 'reconnect retains its explicit notice when no new-join feed entry is added');
console.log('PASS joinRoomRoutesFreshJoinThroughFeedAndReconnectOnce');

const startedLeave = accountRoomScenario('LEAVEGAME', true);
const startedLeaveHandlers = registerRoomHarness(startedLeave.roomManager, startedLeave.guest, startedLeave.snapshots, startedLeave.delivered);
startedLeaveHandlers.get('leave-room')({ clientId: 'LEAVEGAME-guest-client' }, response => assert.equal(response.success, true));
assert.ok(startedLeave.room.game.feed.some(entry => entry.text === 'Guest left the table.'));
assert.equal(startedLeave.delivered.filter(entry => entry.event === 'system-message').length, 0, 'started-game departure uses its feed entry');

const lobbyLeave = accountRoomScenario('LEAVELOBBY');
lobbyLeave.handlers.get('leave-room')({ clientId: 'LEAVELOBBY-guest-client' }, response => assert.equal(response.success, true));
assert.equal(lobbyLeave.room.game.feed.some(entry => entry.text === 'Guest left the table.'), false);
assert.equal(lobbyLeave.delivered.filter(entry => entry.event === 'system-message').length, 1, 'lobby departure keeps its only notice');
console.log('PASS leaveRoomUsesFeedOnceInStartedGameAndNoticeInLobby');

{
  const { roomManager, guest, room } = accountRoomScenario('LEAVEORDER');
  const handlerMap = new Map();
  const trace = [];
  const clientId = 'LEAVEORDER-guest-client';
  const player = room.game.getPlayerByClient(clientId);
  const refusal = { success: false, code: 'DEBT_OPEN', error: 'Resolve your debt first.' };
  const realLeave = roomManager.leaveRoomByClient.bind(roomManager);
  let exitDecision = refusal;
  roomManager.leaveRoomByClient = (id, socketId, targetRoom) => {
    assert.deepEqual([id, socketId, targetRoom], [clientId, guest.id, room]);
    trace.push('remove seat');
    return realLeave(id, socketId, targetRoom);
  };
  guest.leave = code => { assert.equal(code, room.roomCode); trace.push('leave socket room'); };
  registerAccountSocketHandlers((event, handler) => handlerMap.set(event, handler), guest, {
    accountStore: {},
    roomManager,
    social: {
      accountForSocket(sender, payload) {
        assert.equal(sender, guest);
        assert.equal(payload.clientId, clientId);
        trace.push('resolve account');
        return null;
      }
    },
    resolveSeatExitObligations(targetRoom, departing, reason) {
      assert.equal(targetRoom, room);
      assert.equal(departing, player);
      assert.equal(reason, 'leaving the table');
      trace.push('resolve obligations');
      return exitDecision;
    },
    clearDisconnectTimer(id, targetRoom) {
      assert.equal(id, clientId);
      assert.equal(targetRoom, room);
      trace.push('clear timer');
    },
    reassignHostIfNeeded(targetRoom, departedId) {
      assert.equal(targetRoom, room);
      assert.equal(departedId, player.id);
      trace.push('reassign host');
    },
    emitRoomState(targetRoom) { assert.equal(targetRoom, room); trace.push('emit room state'); },
    io: { in(code) {
      assert.equal(code, room.roomCode);
      return { emit(event, payload) { trace.push([event, payload]); } };
    } },
    scheduleRoomsUpdated() { trace.push('schedule list'); }
  });
  const leave = () => handlerMap.get('leave-room')({ clientId }, response => trace.push(['ack', response]));

  room.recoveringUntil = Date.now() + 1_000;
  leave();
  assert.deepEqual(trace.splice(0), ['resolve account', ['ack', {
    success: false, code: 'ROUND_RECOVERING', error: 'Wait for the table to finish reconnecting before leaving.'
  }]]);
  room.recoveringUntil = null;

  leave();
  assert.deepEqual(trace.splice(0), ['resolve account', 'resolve obligations', ['ack', refusal]]);
  assert.equal(room.game.getPlayerByClient(clientId), player, 'a refused departure keeps the seat');

  exitDecision = { success: true };
  leave();
  assert.deepEqual(trace, [
    'resolve account', 'resolve obligations', 'remove seat', 'clear timer', 'reassign host', 'leave socket room',
    'emit room state', ['system-message', { text: 'Guest left the room.' }], ['ack', { success: true }]
  ]);
}


const gameStart = accountRoomScenario('START');
const startHandlers = registerRoomHarness(gameStart.roomManager, gameStart.host, gameStart.snapshots, gameStart.delivered);
startHandlers.get('start-game')({}, response => {
  assert.equal(response.success, false, 'the host cannot start while a guest is not ready');
  assert.equal(response.code, 'players-not-ready');
});
assert.equal(gameStart.room.game.started, false);
const guestHandlers = registerRoomHarness(gameStart.roomManager, gameStart.guest, gameStart.snapshots, gameStart.delivered);
guestHandlers.get('set-ready')({ ready: true }, response => assert.deepEqual({ success: response.success, ready: response.ready }, { success: true, ready: true }));
startHandlers.get('start-game')({}, response => assert.equal(response.success, true));
assert.ok(gameStart.room.game.feed.some(entry => entry.text === 'The game begins. Players take turns clockwise.'));
assert.equal(gameStart.delivered.filter(entry => entry.event === 'system-message').length, 0, 'game start is represented once by the authoritative feed');
console.log('PASS gameStartAppearsOnceInFeed');

const replayManager = new RoomManager();
const snapshots = [];
const originSocket = makeSocket('lost-ack-origin');
const originHandlers = registerRoomHarness(replayManager, originSocket, snapshots);
const createPayload = {
  clientId: 'stable-create-client',
  requestId: 'create-request-lost-ack',
  nickname: 'Reliable Host',
  visibility: 'public',
  roomName: 'RELIABLE TABLE',
  boardVariant: 'metro-52',
};

// Fault injection: creation commits, but the caller discards the ack and the
// transport disconnects before it can know whether the side effect happened.
originHandlers.get('create-room')(createPayload, () => {});
const committedRoom = replayManager.getRoomByClient(createPayload.clientId);
assert.ok(committedRoom);
committedRoom.game.getPlayerByClient(createPayload.clientId).disconnected = true;
replayManager.disconnectPlayer(originSocket.id);

const replacementSocket = makeSocket('lost-ack-replacement');
const replacementHandlers = registerRoomHarness(replayManager, replacementSocket, snapshots);
let replayAck;
replacementHandlers.get('create-room')(createPayload, response => { replayAck = response; });

assert.equal(replayManager.rooms.size, 1, 'lost create ack must not create a duplicate room');
assert.equal(replayManager.getRoomBySocket(replacementSocket.id), committedRoom, 'retry must restore the replacement socket to the committed room');
assert.equal(snapshots.at(-1), committedRoom, 'retry must emit the authoritative room snapshot');
assert.deepEqual(replayAck, {
  success: true,
  roomCode: null,
  visibility: 'public',
  created: true,
  hostId: committedRoom.hostId,
  playerId: committedRoom.game.getPlayerByClient(createPayload.clientId).id,
  bots: 0,
  requestId: createPayload.requestId,
});
assert.equal(committedRoom.roomName, 'RELIABLE TABLE');
assert.equal(committedRoom.ruleset.boardVariant, 'metro-52');

let conflictAck;
replacementHandlers.get('create-room')({ ...createPayload, roomName: 'DIFFERENT TABLE' }, response => { conflictAck = response; });
assert.deepEqual(conflictAck, {
  success: false,
  error: 'That create-room request ID was already used with different details.'
});
assert.equal(replayManager.rooms.size, 1, 'request-id payload conflicts must not mutate rooms');


// A public room is listed even if its creator lost the create response. A
// guest can join while the creator's connection is still live, then become
// host when that connection drops before the create retry.
{
  const changingRoomManager = new RoomManager();
  const changingRoomSnapshots = [];
  const creator = makeSocket('create-host-change-origin');
  const creatorHandlers = registerRoomHarness(changingRoomManager, creator, changingRoomSnapshots);
  const payload = {
    ...createPayload,
    clientId: 'host-change-create-client',
    requestId: 'host-change-create-request',
  };
  creatorHandlers.get('create-room')(payload, () => {});
  const publicRoom = changingRoomManager.getRoomBySocket(creator.id);
  const creatorSeat = publicRoom.game.getPlayerBySocket(creator.id);

  const guest = makeSocket('create-host-change-guest');
  const guestHandlers = registerRoomHarness(changingRoomManager, guest, changingRoomSnapshots);
  guestHandlers.get('join-room')({ roomId: publicRoom.publicId, clientId: 'host-change-guest-client', nickname: 'Guest' }, response => {
    assert.equal(response.success, true);
  });
  const guestSeat = publicRoom.game.getPlayerBySocket(guest.id);
  changingRoomManager.disconnectPlayer(creator.id);
  creatorSeat.disconnected = true;
  ensureRoomHost(publicRoom, creatorSeat.id);
  assert.equal(publicRoom.hostId, guestSeat.id);

  const replacement = makeSocket('create-host-change-replacement');
  const retryHandlers = registerRoomHarness(changingRoomManager, replacement, changingRoomSnapshots);
  retryHandlers.get('create-room')(payload, response => {
    assert.equal(response.success, true);
    assert.equal(response.hostId, publicRoom.hostId, 'replay must not undo the current host delivered in the room snapshot');
    assert.equal(response.playerId, creatorSeat.id);
    assert.equal(response.requestId, payload.requestId);
  });
  assert.equal(changingRoomManager.rooms.size, 1);
}

{
  const logoutCalls = [];
  const logoutSocket = { id: 'logout-probe', data: {}, rooms: new Set(), join() {}, leave() {}, emit() {} };
  const handlers = new Map();
  const logoutRuntime = {
    accountStore: { logout(token) { logoutCalls.push(['legacy', token]); return { success: true }; } },
    sessionStore: { revokeLegacyTokenSessions(token) { logoutCalls.push(['lineage', token]); return 1; } },
    roomManager: new RoomManager(),
    social: { accountForSocket() { return null; } },
  };
  registerAccountSocketHandlers((event, handler) => handlers.set(event, handler), logoutSocket, logoutRuntime);
  let response;
  handlers.get('account-logout')({ sessionToken: 'captured-legacy-token' }, value => { response = value; });
  assert.deepEqual(response, { success: true });
  assert.deepEqual(logoutCalls, [['legacy', 'captured-legacy-token'], ['lineage', 'captured-legacy-token']], 'socket logout revokes only cookie sessions derived from the captured legacy token');
}

console.log('server socket account settings/replay: 20 scenarios passed, 0 failed');

// Admin Desk telemetry labels: the room, join and round counters are fed by the real handlers, with the reason each one reports.
{
  const seen = [];
  setOpsTelemetry({
    recordRoomCreated: room => seen.push(['created', room && typeof room]),
    recordJoinSuccess: () => seen.push(['joined']),
    recordJoinRejection: reason => seen.push(['rejected', reason]),
    recordRoundStarted: room => seen.push(['started', room && typeof room]),
  });
  try {
    const freshSocket = (id, roomFor = () => null) => {
      const handlers = new Map();
      const stub = { id, data: {}, rooms: new Set(), join() {}, leave() {}, emit() {} };
      const manager = new RoomManager();
      registerAccountSocketHandlers((event, handler) => handlers.set(event, handler), stub, {
        ...runtime, roomManager: manager, getRoomForSocket: roomFor,
      });
      return { handlers, manager };
    };
    const run = (handlers, event, payload) => {
      let answer;
      handlers.get(event)(payload, response => { answer = response; });
      return answer;
    };

    const maker = freshSocket('telemetry-maker');
    const created = run(maker.handlers, 'create-room', { nickname: 'Maker', clientId: 'telemetry-maker-client', visibility: 'private', roomCode: 'TELMK1' });
    assert.equal(created?.success, true, 'the room is created');
    assert.deepEqual(seen, [['created', 'object']], 'a created room is counted once, with the room object');

    const guest = freshSocket('telemetry-guest');
    const missing = run(guest.handlers, 'join-room', { roomCode: 'ZZZZZ1', nickname: 'Guest', clientId: 'telemetry-guest-client' });
    assert.equal(missing?.error, 'Room not found.');
    assert.deepEqual(seen.at(-1), ['rejected', 'not_found'], 'a refused join reports the closed reason, never the room code');

    guest.manager.createRoom({ socketId: 'telemetry-host', clientId: 'telemetry-host-client', nickname: 'Host', visibility: 'private', roomCode: 'TEL001' });
    assert.equal(run(guest.handlers, 'join-room', { roomCode: 'TEL001', nickname: 'Guest', clientId: 'telemetry-guest-client' })?.success, true);
    assert.deepEqual(seen.at(-1), ['joined'], 'a seated join is a success, not a rejection');

    const hostRoom = new RoomManager().createRoom({ socketId: 'telemetry-host', clientId: 'telemetry-host-client', nickname: 'Host', visibility: 'private', roomCode: 'TEL002' });
    hostRoom.addOrReconnectPlayer({ socketId: 'telemetry-other', clientId: 'telemetry-other-client', nickname: 'Other' });
    const other = freshSocket('telemetry-other', () => hostRoom);
    assert.equal(run(other.handlers, 'set-ready', { ready: true })?.success, true, 'the second player readies up');
    const starter = freshSocket('telemetry-host', () => hostRoom);
    const started = run(starter.handlers, 'start-game', null);
    assert.equal(started?.success, true, 'the host starts the round');
    assert.deepEqual(seen.at(-1), ['started', 'object'], 'the first round start is counted with the room');
  } finally {
    setOpsTelemetry(null);
  }
  console.log('PASS admin telemetry labels for create, join and round start');
}

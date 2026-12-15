import assert from 'node:assert/strict';
import test from 'node:test';
import { createRuntime } from './typed/socketRuntimeFactory.js';
import { createRoomPresenceRuntime } from './typed/roomPresenceRuntime.js';

function recoveryFixture() {
  const calls = [];
  const capture = (name, ...args) => { calls.push([name, ...args]); };
  const host = { id: 'old-host', isHost: false, isBot: false, bankrupt: false, disconnected: false };
  const peer = { id: 'second-seat', isHost: true, isBot: false, bankrupt: false, disconnected: true };
  const room = {
    roomCode: 'recovery',
    hostId: peer.id,
    recoveryHostId: host.id,
    recoveringUntil: 5_000,
    hasConnectedHumans: () => true,
    game: { players: [host, peer], getPlayerById: id => id === host.id ? host : peer },
  };
  const waiting = { ...room, roomCode: 'waiting' };
  const rooms = new Map([[room.roomCode, room], [waiting.roomCode, waiting]]);
  const roomManager = {
    rooms,
    getRoom: code => rooms.get(code),
    setRoomDestroyer: destroy => capture('destroyer', destroy),
  };
  let recoveryCallbacks;
  let domains;
  let getAdmins;
  let providerListener;
  const timeouts = [];
  const intervals = [];
  function timer(list, callback, delay) {
    const handle = { callback, delay, unref() { this.unreferenced = true; } };
    list.push(handle);
    return handle;
  }

  const runtime = createRuntime({
    io: { emit: (...args) => capture('io', ...args) },
    roomManager,
    now: () => 1_000,
    setTimeout: (callback, delay) => timer(timeouts, callback, delay),
    clearTimeout: handle => capture('clear-timeout', handle),
    setInterval: (callback, delay) => timer(intervals, callback, delay),
    clearInterval: handle => capture('clear-interval', handle),
    commitLiveRound: candidate => capture('commit', candidate.roomCode),
    botAdvisor: {
      subscribeProviderStatus: listener => {
        providerListener = listener;
        return () => capture('unsubscribe');
      },
    },
  }, {
    createLiveRoundActions(options) {
      capture('live-actions');
      recoveryCallbacks = options;
      return { afterCommit: () => capture('post-commit') };
    },
    installDomains(ctx) {
      capture('domains');
      domains = ctx;
      Object.assign(ctx, {
        emitRoomState: (candidate, options) => capture('publish', candidate.roomCode, options),
        destroyRoom: candidate => capture('destroy', candidate.roomCode),
        resumeRecoveredSeatTimers: candidate => capture('resume-seats', candidate.roomCode, candidate.hostId),
        scheduleAuctionFinish: candidate => capture('resume-auction', candidate.roomCode, candidate.hostId),
      });
    },
    createRoomPresenceRuntime,
    createRoomVoteKickRuntime() {
      capture('vote-runtime');
      return { startRoomVoteKick: () => capture('start-vote'), castRoomVoteKick: () => capture('cast-vote') };
    },
    createMaintenanceGate({ getAdminIds }) {
      capture('gate');
      getAdmins = getAdminIds;
      return {};
    },
    safeBotProviderStatus: ({ state }) => ({ state, revision: 1, reason: null }),
  });
  return { calls, runtime, peer, room, host, getAdmins, providerListener, timeouts, intervals, domains, recoveryCallbacks };
}

test('runtime stages domain hooks and reinstates the recovered host before resuming timers', () => {
  const { calls, runtime, peer, room, host, getAdmins, providerListener, timeouts, intervals, domains, recoveryCallbacks } = recoveryFixture();

  assert.deepEqual(calls.slice(0, 4), [['live-actions'], ['domains'], ['vote-runtime'], ['gate']]);
  assert.equal(getAdmins(), undefined);
  runtime.adminIds = ['operator-fixture'];
  assert.deepEqual(getAdmins(), ['operator-fixture']);
  providerListener({ state: 'healthy', internalDetail: 'fixture only' });
  assert.deepEqual(calls.at(-1), ['io', 'bot-provider-status', { state: 'healthy', revision: 1, reason: null }]);
  assert.ok(timeouts.every(handle => handle.delay === 4_000 && handle.unreferenced));
  assert.equal(intervals.length, 4);
  assert.ok(intervals.every(handle => handle.unreferenced));

  assert.equal(domains.recoverRoomIfReady(room), false, 'a visible but disconnected human seat still holds the countdown');
  peer.disconnected = false;
  assert.equal(domains.recoverRoomIfReady(room), true);
  assert.equal(room.hostId, host.id);
  assert.deepEqual([host.isHost, peer.isHost], [true, false]);
  assert.equal(Object.hasOwn(room, 'recoveringUntil'), false);
  assert.equal(Object.hasOwn(room, 'recoveryHostId'), false);
  assert.deepEqual(calls.slice(-3), [
    ['clear-timeout', timeouts[0]],
    ['resume-seats', room.roomCode, host.id],
    ['resume-auction', room.roomCode, host.id],
  ]);
  assert.equal(domains.recoverRoomIfReady(room), true, 'the completed recovery does not arm twice');
  recoveryCallbacks.beforeBroadcast(room);
  assert.deepEqual(calls.at(-1), ['publish', room.roomCode, { alreadyCommitted: true }]);

  runtime.unsubscribeBotProviderStatus();
  runtime.dispose();
  assert.deepEqual(calls.slice(-6), [
    ['unsubscribe'],
    ['clear-timeout', timeouts[1]],
    ...intervals.map(handle => ['clear-interval', handle]),
  ]);
});

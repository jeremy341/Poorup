import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createLobbyEntryController } from '../../public/typed-client/desktop/lobbyEntry.js';

const vacancy = roomId => ({ roomId, visibility: 'public', state: 'open', seats: 1, cap: 4 });
function roomSnapshot(roomCode, visibility, clientId = 'local', playerId = 'my-seat') {
  return {
    room: { roomCode, visibility, hostId: 'host-seat' },
    game: { players: [{ id: playerId, clientId }, { id: 'computer-seat', isBot: true }] },
  };
}

function fixture({ saved = false, guestAllowed = true, reactJoin = true } = {}) {
  const calls = [], packets = [], notices = [], settings = [], timers = new Map(), joins = [], starts = [], confirmations = [];
  const controls = new Map();
  const element = name => {
    const classes = new Set(['is-hidden']);
    const attrs = new Map();
    const item = {
      disabled: false, value: '', textContent: '', attrs, listener: null,
      classList: { contains: cls => classes.has(cls), add: cls => classes.add(cls), remove: cls => classes.delete(cls) },
      setAttribute: (key, value) => attrs.set(key, value),
      focus: () => calls.push(['focus', name]),
      addEventListener(event, callback) { assert.equal(event, 'click'); item.listener = callback; },
      querySelector: () => item,
    };
    return item;
  };
  const doc = { activeElement: element('the initiating control'), querySelector: selector => controls.get(selector) || null };
  for (const selector of [
    '#quick-table-btn', '#play-vs-computer-btn', '#rooms-modal', '#rooms-panel-join', '#join-form-error',
    '#join-room-submit', '#room-join', '#log-drawer', '#right-rail-lobby', '#right-rail-game',
  ]) controls.set(selector, element(selector));
  const modal = controls.get('#rooms-modal'), joinPanel = controls.get('#rooms-panel-join');
  const step = name => () => calls.push(name);
  const localStatus = element('the initiating control status');
  const host = {
    emitServer: (event, packet, ack) => packets.push({ event, packet, ack }),
    updateServerSetting: (key, value, ack) => { state.settings[key] = value; settings.push({ key, value, ack }); },
    startRound: ack => starts.push(ack),
    showView: view => calls.push(['show', view]),
    renderAll: step('render'), rebuildBoard: step('rebuild'), clearSave: step('clear save'),
    closeRoomsModal: step('close rooms'), openRoomsModal(panel) {
      calls.push(['open rooms', panel]);
      modal.classList.remove('is-hidden');
      joinPanel.classList.remove('is-hidden');
    },
    createRequestId: kind => `qa-${kind}`,
    captureActionStatusNode(source) {
      assert.equal(source, doc.activeElement);
      return localStatus;
    },
    announceActionStatus(text, source) { calls.push(['error', text, source]); },
    openConfirmModal: confirmation => confirmations.push(confirmation),
  };
  const state = {
    phase: 'home', roomCode: '', roomVisibility: 'private', alias: 'NOVA', clientId: 'local',
    settings: { bots: 0, vacationPool: true, trading: false, auction: false }, appearance: 0,
    pendingRoomMeta: null, pendingRoomSettings: null, suppressRoomUpdates: false,
    players: [{ name: 'previous seat' }], owners: { 5: 'previous seat' }, houses: { 5: 1 },
  };
  let timerId = 0;
  const controller = createLobbyEntryController({
    state, host: () => host, getDocument: () => doc,
    activeAppearance: () => state.appearance,
    getAppearanceMeta: () => ({ baseName: 'MARLOWE', color: '#ffc300' }),
    buildPlayers: (_appearance, alias) => [{ name: alias }, { bot: true }, { bot: true }],
    setBoardVariant: variant => calls.push(['variant', variant]),
    hasSavedActiveDesign: () => saved,
    saveActiveDesignId: choice => { saved = true; calls.push(['save design', choice]); },
    updateRoomJoinView: patch => { joins.push(patch); return reactJoin; },
    closeAllSurfaces: () => { modal.classList.add('is-hidden'); joinPanel.classList.add('is-hidden'); },
    stopAuctionTimer: step('stop auction'), placePieces: step('place pieces'), renderTopNav: step('paint nav'),
    renderSetup: step('paint setup'), renderLobbyRail: step('paint rules'),
    requireGuestAlias: () => guestAllowed,
    focusSurface: (...args) => calls.push(['focus surface', ...args]),
    parlorNotice: (...args) => notices.push(args),
    schedule: (callback, delay) => { timers.set(++timerId, { callback, delay }); return timerId; },
    cancel: id => timers.delete(id),
    nextFrame: callback => callback(),
    randomBytes: bytes => { bytes.set([0, 1, 2, 3, 4, 5]); return bytes; },
  });
  controller.bindTableEntryActions();
  function reply(expectedEvent, result) {
    const request = packets.filter(packet => packet.event === expectedEvent).at(-1);
    assert(request, `missing ${expectedEvent} request`);
    request.ack(result);
    return request;
  }
  function advance(delay) {
    const entry = [...timers].find(([, timer]) => timer.delay === delay);
    assert(entry, `missing timer for ${delay} ms`);
    timers.delete(entry[0]);
    entry[1].callback();
  }
  return {
    state, host, controller, calls, packets, notices, settings, timers, joins, starts, localStatus, controls, confirmations,
    click: selector => controls.get(selector).listener(), reply, advance,
    events: () => packets.map(packet => packet.event),
  };
}

test('quick table keeps one directory intent, prefers the fullest open room, and retries only twice', () => {
  const q = fixture();
  q.click('#quick-table-btn');
  q.click('#quick-table-btn');
  q.controller.enterParlor('OTHER1');
  q.click('#play-vs-computer-btn');
  assert.deepEqual(q.events(), ['list-rooms']);
  assert.deepEqual(q.state.settings, { bots: 0, vacationPool: false, trading: true, auction: true });
  for (const [i, error] of ['Room is full.', 'Room not found.', 'Game is already in progress.'].entries()) {
    q.reply('list-rooms', { success: true, rooms: [
      vacancy('empty'), { ...vacancy(`candidate${i}`), seats: '3' },
      { ...vacancy('private'), seats: 3, visibility: 'private' }, { ...vacancy('live'), seats: 3, state: 'live' },
    ] });
    assert.equal(q.packets.at(-1).packet.roomId, `candidate${i}`);
    assert.equal(q.packets.at(-1).packet.roomCode, undefined);
    assert.equal(q.packets.at(-1).packet.requestId, undefined);
    q.reply('join-room', { success: false, error });
  }
  assert.deepEqual(q.events(), ['list-rooms', 'join-room', 'list-rooms', 'join-room', 'list-rooms', 'join-room']);
  assert.equal(q.notices.filter(([, copy]) => copy.includes('Looking for another')).length, 2);
  assert.deepEqual(q.calls.findLast(([tag]) => tag === 'error'), ['error', 'Game is already in progress.', q.localStatus]);
  assert.equal(q.state.phase, 'home');
  assert.equal(q.state.roomEntryPending, false);
  assert.equal(q.state.quickJoin, false);
  assert.equal(q.timers.size, 0);
});

test('directory timeout creates exactly one public Standard table; entry retry preserves its packet and stable request ID', () => {
  const q = fixture({ saved: true });
  q.click('#quick-table-btn');
  q.advance(5000);
  assert.deepEqual(q.events(), ['list-rooms', 'create-room']);
  const create = q.packets.at(-1);
  assert.deepEqual(create.packet, {
    roomCode: undefined, roomId: undefined, nickname: 'NOVA', color: '#ffc300',
    avatarGrid: null, requestId: 'qa-create-room', roomName: 'QUICK TABLE', visibility: 'public', boardVariant: 'standard-40',
  });
  assert.equal(q.state.phase, 'lobby');
  assert.deepEqual(q.state.players, [{ name: 'NOVA' }]);
  assert.deepEqual(q.state.owners, {});
  assert.deepEqual(q.state.houses, {});
  q.advance(4000);
  assert.equal(q.packets.at(-1).packet, create.packet);
  assert.equal(q.controller.reconcileParlorEntrySnapshot(roomSnapshot(null, 'private')), false);
  assert.equal(q.controller.reconcileParlorEntrySnapshot(roomSnapshot(null, 'public')), true);
  create.ack({ success: false, error: 'late rejected ACK' });
  assert.deepEqual(q.events(), ['list-rooms', 'create-room', 'create-room', 'set-player-appearance']);
  assert.equal(q.state.roomEntryPending, false);
  assert.equal(q.state.roomPlayerId, 'my-seat');
  assert.equal(q.state.roomVisibility, 'public');
  assert.deepEqual(q.settings.map(({ key, value }) => [key, value]), [['vacationPool', false], ['trading', true], ['auction', true]]);
  assert.equal(q.timers.size, 0);
  q.reply('list-rooms', { success: true, rooms: [vacancy('late list')] });
  assert.equal(q.events().length, 4);
});

test('a private join rejects a stale or foreign snapshot and settles matching snapshot/ACK once', () => {
  const q = fixture();
  q.controller.enterParlor('  prvt22 ');
  assert.equal(q.packets[0].packet.roomCode, 'PRVT22');
  assert.deepEqual(q.joins[0], { pending: true, buttonText: 'CONNECTING…' });
  for (const snapshot of [roomSnapshot('OLD123', 'private'), roomSnapshot(null, 'public'), roomSnapshot('PRVT22', 'private', 'peer')]) {
    assert.equal(q.controller.reconcileParlorEntrySnapshot(snapshot), false);
  }
  q.state.suppressRoomUpdates = true;
  assert.equal(q.controller.reconcileParlorEntrySnapshot(roomSnapshot('PRVT22', 'private')), false);
  q.state.suppressRoomUpdates = false;
  assert(q.controller.reconcileParlorEntrySnapshot(roomSnapshot('PRVT22', 'private')));
  assert.equal(q.controller.reconcileParlorEntrySnapshot(roomSnapshot('PRVT22', 'private')), false);
  q.reply('join-room', { success: false, error: 'too late' });
  assert.deepEqual(q.events(), ['join-room', 'set-player-appearance']);
  assert.equal(q.state.hostId, 'host-seat');
  assert.equal(q.state.roomPlayerId, 'my-seat');
  assert.equal(q.state.phase, 'setup');
  assert.deepEqual(q.joins.at(-1), { pending: false, buttonText: 'JOIN ROOM' });
  assert.equal(q.timers.size, 0);
});

test('legacy join refusal restores the typed room code and inline reason without dropping the alias', () => {
  const q = fixture({ reactJoin: false });
  q.host.openRoomsModal('join');
  q.controller.enterParlor('MSSNG6');
  assert.equal(q.controls.get('#join-room-submit').disabled, true);
  q.controller.enterParlor('DOUBLE');
  q.reply('join-room', { success: false, error: 'Room not found.' });
  assert.deepEqual(q.events(), ['join-room']);
  assert.equal(q.state.alias, 'NOVA');
  assert.equal(q.state.phase, 'home');
  assert.equal(q.controls.get('#join-room-submit').disabled, false);
  assert.equal(q.controls.get('#room-join').value, 'MSSNG6');
  assert.equal(q.controls.get('#room-join').attrs.get('aria-invalid'), 'true');
  assert.equal(q.controls.get('#join-form-error').textContent, 'Room not found.');
  assert.deepEqual(q.calls.findLast(([tag]) => tag === 'error'), ['error', 'Room not found.', q.localStatus]);
  assert.equal(q.calls.filter(call => Array.isArray(call) && call.join(' ') === 'open rooms join').length, 2);
});

test('solo queues one private bot and waits for every setting ACK and appearance entry', () => {
  const q = fixture();
  q.click('#play-vs-computer-btn');
  const opening = q.reply('create-room', { success: true, created: true, roomCode: 'ABCDEF', visibility: 'private', playerId: 'solo-seat' });
  assert.equal(opening.packet.roomCode, 'ABCDEF');
  assert.equal(opening.packet.roomName, 'COMPUTER TABLE');
  assert.equal(q.state.roomPlayerId, 'solo-seat');
  assert.equal(q.state.phase, 'setup');
  assert.deepEqual(q.settings.map(({ key, value }) => [key, value]), [
    ['vacationPool', false], ['trading', true], ['auction', true], ['bots', 1],
  ]);
  const [first, ...others] = q.settings;
  for (const setting of others) setting.ack({ success: true });
  q.controller.enterLobby();
  assert.equal(q.state.phase, 'lobby');
  assert.equal(q.starts.length, 0);
  first.ack({ success: true });
  assert.equal(q.starts.length, 1);
  q.controller.enterLobby();
  assert.equal(q.starts.length, 1);
  q.starts[0]({ success: false, error: 'The other seat is not ready.' });
  assert.deepEqual(q.notices.at(-1), ['COMPUTER TABLE', 'The other seat is not ready. Press Start Round when you are ready.', 'warning']);
});

test('solo neither starts after a refused setting nor if another human arrives while setting up', () => {
  for (const refusal of [true, false]) {
    const q = fixture();
    q.click('#play-vs-computer-btn');
    q.reply('create-room', { success: true, roomCode: 'ABCDEF', visibility: 'private' });
    if (!refusal) q.state.players = [...q.state.players, { bot: false }];
    for (const setting of q.settings) setting.ack({ success: !refusal || setting.key !== 'bots' });
    q.controller.enterLobby();
    assert.equal(q.starts.length, 0);
    assert.equal(q.state.phase, 'lobby');
    if (refusal) assert.match(q.notices.at(-1)[1], /could not be staged/);
  }
});

test('home confirmation is phase-specific and clears the old table only on confirmation', () => {
  for (const phase of ['lobby', 'playing']) {
    const q = fixture();
    Object.assign(q.state, {
      phase, rolling: true, pendingAction: { requestId: 'old' }, roomPlayerId: 'my-seat', hostId: 'host-seat',
      pendingBuyTile: 5, auction: { tile: 5 }, messages: [{ text: 'old chat' }], log: ['old activity'],
    });
    q.controller.leaveRoomForHome();
    const modal = q.confirmations.at(-1);
    assert.equal(modal.confirmLabel, phase === 'playing' ? 'LEAVE ROUND' : 'LEAVE ROOM');
    assert.deepEqual(q.events(), []);
    assert.equal(q.state.phase, phase);
    assert.deepEqual(q.state.log, ['old activity']);
    modal.onConfirm();
    assert.deepEqual(q.events(), ['leave-room']);
    assert.equal(q.state.phase, 'home');
    assert.equal(q.state.suppressRoomUpdates, true);
    for (const key of ['pendingAction', 'roomPlayerId', 'hostId', 'pendingBuyTile', 'auction']) assert.equal(q.state[key], null, key);
    assert.deepEqual(q.state.messages, []);
    assert.deepEqual(q.state.log, []);
    q.controller.leaveRoomForHome();
    assert.deepEqual(q.events(), ['leave-room']);
  }
});

test('guest gates both shortcut paths and direct entry before state or transport is touched', () => {
  const q = fixture({ guestAllowed: false });
  q.click('#quick-table-btn');
  q.click('#play-vs-computer-btn');
  q.controller.enterParlor('PRVT22');
  assert.deepEqual(q.events(), []);
  assert.equal(q.state.phase, 'home');
  assert.equal(q.timers.size, 0);
});

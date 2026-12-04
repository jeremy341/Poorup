import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createTableRender } from '../../client-v2/src/gameplay/tableRender.ts';
import { createRoomPresenceLifecycle } from '../../client-v2/src/gameplay/roomPresence.ts';
import { createPlayerRailRenderer } from '../../public/typed-client/gameplay/playerRail.js';

const steps = [
  'renderTopNav', 'renderPlayers', 'syncRoomPresenceUi', 'renderChat', 'renderLogDrawer',
  'renderBoardFeed', 'renderBoardState', 'placePieces', 'renderGlobalEvent', 'renderHud',
  'renderInlineChoice', 'renderRightRail', 'renderWalletModalIfOpen', 'renderFlightDeskIfOpen',
  'renderMarketDeskIfOpen', 'renderCasinoDeskIfOpen', 'renderPanelMenu', 'renderSetup',
  'renderLobbyRail', 'renderDeedDetail', 'saveGame', 'syncSurfaceA11y',
];

test('table composition keeps its render order, conditional steps and isolated errors', () => {
  const state = { phase: 'lobby', deedDetail: null };
  const failed = new Error('test renderer rejected a snapshot');
  const calls = [];
  let logOpen = false;
  const hooks = Object.fromEntries(steps.map(name => [name, () => {
    calls.push(name);
    if (name === 'renderBoardFeed') throw failed;
  }]));
  const render = createTableRender(state, {
    ...hooks, isLogDrawerOpen: () => logOpen,
    reportError: (label, error) => calls.push([label, error]),
    playSound: () => assert.fail('an inactive auction should never emit a bid cue'),
  });
  render();
  const withError = steps.flatMap(name => name === 'renderBoardFeed' ? [name, ['Board feed', failed]] : [name]);
  assert.deepEqual(calls, withError.filter(name => !['renderLogDrawer', 'renderDeedDetail', 'saveGame'].includes(name)));
  state.phase = 'playing';
  state.deedDetail = 0;
  logOpen = true;
  calls.length = 0;
  render();
  assert.deepEqual(calls, withError);
});

test('an auction cue sounds only when the bid increases in the same live auction', () => {
  const state = { phase: 'playing', auction: { active: true, id: 'a', bid: 10 } };
  const noop = () => {};
  const sounds = [];
  const render = createTableRender(state, {
    ...Object.fromEntries(steps.map(name => [name, noop])), isLogDrawerOpen: () => false,
    reportError: assert.fail, playSound: sound => sounds.push(sound),
  });
  render(); render(); state.auction.bid = 8; render();
  assert.deepEqual(sounds, []);
  state.auction.bid = 12; render();
  state.auction = { active: true, id: 'b', bid: 50 }; render();
  state.auction = null; render();
  state.auction = { active: true, id: 'b', bid: 80 }; render();
  assert.deepEqual(sounds, ['bid']);
});

test('presence follows the occupied room, not render count, and tears down on exit', () => {
  const players = [{ id: 'p1', name: 'MARLOW' }];
  const vote = { voteId: 'v1' };
  const state = { phase: 'home', roomCode: null, roomPlayerId: null, serverTimeOffset: 150, voteKick: null, players };
  const calls = [];
  let local = 3000;
  const emit = () => {};
  const ui = createRoomPresenceLifecycle(state, {
    now: () => local, emit,
    monitor: ({ emit: wire }) => { assert.equal(wire, emit); calls.push('monitor'); return { destroy: () => calls.push('monitor gone') }; },
    inactivity: () => {
      calls.push('inactivity');
      return { update: (...params) => calls.push(['badge', ...params]), destroy: () => calls.push('badge gone') };
    },
    syncVoteKick: (...params) => calls.push(['vote', ...params]),
  });
  ui.syncRoomPresenceUi();
  assert.deepEqual(calls, []);
  assert.equal(ui.currentServerTime(), 3150);
  Object.assign(state, { phase: 'lobby', roomCode: 'QA', roomPlayerId: 'a' });
  ui.syncRoomPresenceUi();
  local = 3250;
  Object.assign(state, { phase: 'playing', voteKick: vote });
  ui.syncRoomPresenceUi();
  state.phase = 'home';
  ui.syncRoomPresenceUi();
  ui.syncRoomPresenceUi();
  assert.deepEqual(calls, ['monitor', 'inactivity', ['badge', [], 3150], ['vote', null, players, 3150],
    ['badge', players, 3400], ['vote', vote, players, 3400], 'monitor gone', 'badge gone', ['vote', null, [], 3250]]);
});

test('both roster modes draw the same seat roles, present cash and human deadline', () => {
  const human = { id: 'p1', serverId: 'a', name: 'A & A', online: true, cash: 100, visualCash: 120,
    presence: { state: 'inactive', inactiveUntil: 30_000 } };
  const computer = { id: 'p2', serverId: 'b', name: 'CPU', online: true, bot: true, isBot: true };
  const state = { phase: 'lobby', hostId: 'a', turnIndex: 0, players: [human, computer], settings: { maxPlayers: 3 } };
  const clock = () => 10_000;
  let useReact = true;
  let model, markup;
  const render = createPlayerRailRenderer(state, {
    getList: () => null, currentServerTime: clock, hasRenderer: () => useReact,
    marks: { arrow: [], crown: [], fill: '' },
    renderModel: (_node, data) => { model = data; }, setHtml: (_node, content) => { markup = content; },
    escape: value => String(value).replaceAll('&', '&amp;'), spriteHtml: () => '', avatarHtml: () => '', avatarView: () => 'face',
  });
  render();
  assert.deepEqual(model.players.map(({ role, timer }) => [role, timer]), [['host', null], ['computer', null]]);
  assert.equal(model.addSeat, true);
  useReact = false;
  render();
  assert.match(markup, /player-row-tag-host/);
  assert.match(markup, /data-add-computer/);
  state.phase = 'playing';
  render();
  assert.match(markup, /aria-label="Open player card for A &amp; A"/);
  assert.match(markup, /data-timer-player="a" data-urgent="true"/);
  assert.match(markup, /\$120/);
  assert.doesNotMatch(markup, /data-add-computer|player-row-tag-host/);
  useReact = true;
  render();
  assert.equal(model.now, clock);
  assert.equal(model.addSeat, false);
  assert.equal(model.players[0].active, true);
  assert.equal(model.players[0].cash, '120');
  assert.deepEqual(model.players[0].timer, { playerId: 'a', deadline: 30_000 });
  assert.equal(model.players[1].timer, null);
});

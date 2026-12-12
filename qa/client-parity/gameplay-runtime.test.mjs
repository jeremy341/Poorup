import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { createGameActions } from '../../public/typed-client/gameplay/turnController.js';
import { hudPrimaryState, reconcileTurnLock } from '../../public/typed-client/gameplay/turnState.js';
import { buildGamePacket } from '../../public/typed-client/gameplay/gamePacket.js';
import { createWalkTimeline } from '../../public/clientBoardMotion.js';

const makeState = extra => ({
  phase: 'playing', turnIndex: 0, turnStage: 'roll', players: [{}],
  pendingAction: null, pendingBuyTile: null, auction: null, sponsorship: null,
  busy: false, presentationBusy: false, rolling: false, ...extra,
});

function harness(extra) {
  const state = makeState(extra);
  const timers = new Map(), events = [], effects = [];
  let tick = 0, request = 0;
  const clock = {
    after: (task, duration) => {
      assert.equal(duration, 8_000);
      timers.set(++tick, task);
      return tick;
    },
    cancel: id => timers.delete(id),
  };
  const host = {
    emitServer: (event, packet, ack) => events.push({ event, packet, ack }),
    emitWithChatError: (event, packet, message) => events.push({ event, packet, message }),
    emitPurchase: (tileIndex, callbacks) => events.push({ event: 'purchase-property', tileIndex, ...callbacks }),
    createRequestId: kind => `${kind}:${++request}`,
    captureActionStatusNode: () => 'origin',
    announceActionStatus: (...args) => effects.push(['announce', ...args]),
    reportChatError: (...args) => effects.push(['report', ...args]),
    renderHud: () => effects.push(['hud']),
    renderAll: () => effects.push(['render']),
    playRollSound: () => effects.push(['rattle']),
    reopenAuction: () => effects.push(['auction']),
    showPurchase: index => effects.push(['purchase', index]),
    dismissPurchase: () => effects.push(['dismiss-purchase']),
    closePopup: () => effects.push(['dismiss-popup']),
  };
  return { actions: createGameActions(state, host, clock), state, timers, events, effects };
}

test('the plain client serves the deterministic strict TypeScript output', () => {
  const build = fileURLToPath(new URL('../../scripts/build-client-gameplay.mjs', import.meta.url));
  execFileSync(process.execPath, [build, '--check'], { stdio: 'pipe' });
});

test('one roll packet; an early state snapshot does not unlock it; an ACK does not interrupt presentation', () => {
  const { actions, state, timers, events, effects } = harness();
  actions.primaryTurnAction();
  actions.primaryTurnAction();
  assert.equal(events.length, 1);
  assert.equal(events[0].event, 'roll-dice');
  assert.deepEqual(events[0].packet, { requestId: 'roll:1' });
  assert.equal(timers.size, 1);
  assert.equal(state.rolling, true);
  assert.equal(state.busy, true);

  reconcileTurnLock(state);
  assert.equal(state.busy, true);
  assert.deepEqual(state.pendingAction, { kind: 'roll', requestId: 'roll:1' });

  state.presentationBusy = true;
  events[0].ack({ success: true });
  assert.equal(state.busy, false);
  assert.equal(state.pendingAction, null);
  assert.equal(state.rolling, true);
  assert.equal(timers.size, 0);
  assert.deepEqual(effects, [['rattle'], ['hud'], ['report', { success: true }, 'The roll could not be completed.', 'origin'], ['render']]);

  state.presentationBusy = false;
  reconcileTurnLock(state);
  assert.equal(state.rolling, false);
});

test('an end request preserves its action kind, routes timeout to its origin, and ignores a late ACK', () => {
  const { actions, state, timers, events, effects } = harness({ turnStage: 'end' });
  actions.primaryTurnAction();
  assert.equal(events.length, 1);
  assert.equal(events[0].event, 'end-turn');
  assert.deepEqual(events[0].packet, { requestId: 'end-turn:1' });
  const expire = [...timers.values()][0];
  expire();
  assert.equal(state.pendingAction, null);
  assert.equal(state.busy, false);
  actions.primaryTurnAction();
  events[0].ack({ success: true });
  expire();
  assert.deepEqual(state.pendingAction, { kind: 'end-turn', requestId: 'end-turn:2' });
  assert.equal(state.busy, true);
  assert.deepEqual(effects, [
    ['hud'], ['announce', 'The turn could not be confirmed. Try again.', 'origin'], ['render'], ['hud'],
  ]);
});

test('a replaced request or seat keeps its new lock when an older ACK finally arrives', async () => {
  const { actions, state, events } = harness();
  await actions.runTurn(0);
  actions.createTurnRequest('end-turn');
  events[0].ack({ success: false });
  assert.deepEqual(state.pendingAction, { kind: 'end-turn', requestId: 'end-turn:2' });
  assert.equal(state.rolling, true);
  assert.equal(state.busy, true);
});

test('the HUD and intents preserve purchase, auction, waiting, and blocked-seat behavior', () => {
  const { actions, state, events, effects } = harness();
  const hud = waiting => hudPrimaryState(state, waiting);
  assert.deepEqual(hud(false), { label: 'Roll Dice', disabled: false });
  assert.equal(hud(true).label, 'Join First');
  Object.assign(state, { pendingBuyTile: 5, turnStage: 'end' });
  actions.primaryTurnAction();
  assert.deepEqual(hud(false), { label: 'Resolve Purchase', disabled: false });
  assert.deepEqual(effects, [['purchase', 5]]);

  Object.assign(state, { pendingBuyTile: null, turnIndex: 1 });
  assert.deepEqual(hud(false), { label: 'Waiting…', disabled: true });
  state.auction = { active: true };
  actions.primaryTurnAction();
  assert.deepEqual(hud(false), { label: 'Resolve Auction', disabled: false });
  assert.deepEqual(effects, [['purchase', 5], ['auction']]);
  state.players[0].spectating = true;
  assert.equal(hud(false).disabled, true);
  actions.primaryTurnAction();
  assert.equal(events.length, 0);
  assert.equal(effects.length, 2);
});

test('no UI takes ownership from a refused purchase; success dismisses the surfaces', () => {
  const { actions, state, events, effects } = harness({ pendingBuyTile: 5, turnStage: 'end' });
  actions.buyTile({});
  assert.equal(events.length, 0);
  actions.buyTile({ i: 5 }, 'the-card');
  assert.equal(events[0].tileIndex, 5);
  events[0].onResponse({ success: false });
  assert.equal(state.pendingBuyTile, 5);
  assert.deepEqual(effects, [['report', { success: false }, 'That deed is no longer available.', 'the-card']]);
  actions.buyTile({ i: 5 });
  events[1].onResponse({ success: true });
  assert.equal(state.pendingBuyTile, null);
  assert.deepEqual(effects.slice(-2), [['dismiss-purchase'], ['dismiss-popup']]);
});

test('scope and stable retry metadata leave the same transport and do not mutate inputs', () => {
  const session = { clientId: 'local', roomCode: 'QA2WEB', serverGameStartedAt: 123, account: { sessionToken: 'test-token' } };
  const durable = event => ['roll-dice', 'start-game'].includes(event);
  const packet = (event, payload) => buildGamePacket(event, payload, session, durable, () => 'fresh');
  const roll = Object.freeze({ requestId: 'requested', clientId: 'caller' });
  assert.deepEqual(packet('roll-dice', roll), {
    requestId: 'requested', clientId: 'local', actionId: 'requested', actionRoomCode: 'QA2WEB',
    actionStartedAt: 123, sessionToken: 'test-token',
  });
  assert.deepEqual(packet('start-game', { actionId: 'existing' }), {
    actionId: 'existing', clientId: 'local', actionRoomCode: 'QA2WEB', sessionToken: 'test-token',
  });
  assert.deepEqual(packet('player-presence', {}), { clientId: 'local', sessionToken: 'test-token' });
  assert.equal(packet('roll-dice', {}).actionId, 'fresh');
  assert.deepEqual(roll, { requestId: 'requested', clientId: 'caller' });
});

test('board motion uses the shared accelerated timing and copies its input path', () => {
  const path = [1, 2, 3, 4, 5, 6, 7, 8];
  const walk = createWalkTimeline({ path, startedAt: 70, pacing: 'accelerated', now: () => 70 });
  path[0] = 9000;
  assert.equal(walk.path[0], 1);
  assert.equal(walk.duration, 2260); // 6 * 300 + 190 + (190 + 80)
  assert.equal(walk.stepDurationMs(7), 270);
  assert.equal(walk.nextBoundaryMs(1799), 1800);
  assert.equal(walk.nextBoundaryMs(1800), 1990);
  assert.deepEqual(walk.snapshot(2060), { index: 6, beforeFirst: false, done: false, elapsed: 1990 });
  assert.equal(walk.snapshot(2330).done, true);
});

test('primary HUD status priority stays independent of which cards can be opened', () => {
  const cases = [
    [{ phase:'home', rolling:true },true,'Join First',true],
    [{ rolling:true, pendingBuyTile:0, busy:true },false,'Rolling…',false],
    [{ rolling:true, presentationBusy:true, pendingBuyTile:0 },false,'Rolling…',true],
    [{ pendingBuyTile:0, sponsorship:{}, auction:{}, turnIndex:1 },false,'Resolve Purchase',false],
    [{ sponsorship:{}, auction:{}, turnIndex:1 },false,'Resolve Sponsorship',false],
    [{ sponsorship:{}, turnIndex:0 },false,'Resolve Sponsorship',true],
    [{ auction:{}, turnIndex:1, busy:true },false,'Resolve Auction',false],
    [{ auction:{}, players:[{bankrupt:true}] },false,'Resolve Auction',true],
    [{ auction:{}, presentationBusy:true },false,'Resolve Auction',true],
    [{ turnStage:'end' },false,'End Turn',false],
    [{ turnStage:'end', presentationBusy:true },false,'Waiting…',true],
  ];
  for (const [overrides, waiting, label, disabled] of cases) {
    assert.deepEqual(hudPrimaryState(makeState(overrides),waiting),{label,disabled});
  }
});

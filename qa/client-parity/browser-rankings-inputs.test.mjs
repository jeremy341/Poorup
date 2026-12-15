import assert from 'node:assert/strict';
import test from 'node:test';
import { createRankingsControls } from '../../public/typed-client/desktop/rankingsControls.js';

const screen = '#rankings-page-content';
const modal = '#rankings-card';

async function openFixture(run) {
  const calls = [], timers = new Map(), pending = [], frames = [];
  const picker = { focus() { calls.push(['focus-picker']); } }, body = {};
  let active = body, nextTimer = 0;
  let pageMarkup = '', modalMarkup = '';
  const page = {
    id: screen.slice(1),
    get innerHTML() { return pageMarkup; },
    set innerHTML(value) { pageMarkup = value; calls.push(['render', screen]); },
    querySelector(selector) { return selector === '[data-ranking-metric]' ? picker : null; },
  };
  const room = {
    id: modal.slice(1),
    get innerHTML() { return modalMarkup; },
    set innerHTML(value) { modalMarkup = value; calls.push(['render', modal]); },
    querySelector() { return null; },
  };
  const stage = {
    closest(selector) { return selector === '.view:not(.is-hidden)' ? page : null; },
    focus(options) { calls.push(['focus-stage', options]); },
  };
  const document = {
    body,
    get activeElement() { return active; },
    querySelector(selector) {
      if (selector === screen) return page;
      if (selector === modal) return room;
      if (selector === `${screen} [data-ranking-stage]`) return stage;
      return null;
    },
  };
  const globals = {
    document, window: { matchMedia: () => ({ matches: false }), addEventListener() {} },
    localStorage: { getItem: () => null, setItem() {} },
    sessionStorage: { getItem: () => null },
    requestAnimationFrame(fn) { frames.push(fn); return frames.length; },
    setTimeout(fn, ms) { const id = ++nextTimer; timers.set(id, fn); calls.push(['arm', id, ms]); return id; },
    clearTimeout(id) { timers.delete(id); calls.push(['clear', id]); },
  };
  const saved = new Map(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  Object.assign(globalThis, globals);
  try {
    const { state } = await import('../../public/clientState.js');
    const { requestLeaderboardSnapshot } = await import('../../public/clientSocialData.js');
    const { configureSocialSurfaces, getLeaderboardRequestTimer, setLeaderboardRequestTimer } = await import('../../public/clientSocialRuntime.js');
    state.leaderboard = { metric: 'wins', scope: 'all', page: 0, requestId: 0, loading: false, error: '', snapshots: {}, rows: [] };
    state.rankingSearchQuery = '';
    setLeaderboardRequestTimer(null);
    configureSocialSurfaces({
      emitServer(event, payload, ack) { pending.push(ack); calls.push(['emit', event, payload]); },
    });
    await run({
      calls, timers, pending, page, room, state, requestLeaderboardSnapshot, getLeaderboardRequestTimer,
      setActive: value => { active = value === 'picker' ? picker : body; },
      runFrames: () => { for (const fn of frames.splice(0)) fn(); },
    });
  } finally {
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
}

const fresh = { accountId: 'fresh-qa', username: 'qa_fresh', displayName: 'FRESH QA RECEIPT', value: 3 };
const stale = { accountId: 'stale-qa', username: 'qa_stale', displayName: 'STALE QA RECEIPT', value: 9 };
function expectCalls(calls, expected) {
  assert.deepEqual(calls.splice(0), expected);
}

const wire = (metric, scope) => ['emit', 'get-leaderboard-snapshot', { scope, metric }];

function ignoreExpiredRequest({ pending, getLeaderboardRequestTimer, state, calls }, oldTimeout) {
  oldTimeout();
  pending[0]({ success: true, scope: 'friends', metrics: { rent: [stale] } });
  assert.equal(getLeaderboardRequestTimer(), 2);
  assert.equal(state.leaderboard.loading, true);
  assert.equal(state.leaderboard.scope, 'month');
  expectCalls(calls, []);
}

function requestNewerMetric(fixture) {
  const { state, calls, timers, page, requestLeaderboardSnapshot, getLeaderboardRequestTimer, setActive } = fixture;
  requestLeaderboardSnapshot(screen);
  expectCalls(calls, [['clear', null], ['render', screen], ['arm', 1, 8000], wire('wins', 'all')]);
  assert.match(page.innerHTML, /SYNCING VERIFIED RECORDS/);
  const oldTimeout = timers.get(1);
  state.leaderboard.metric = 'rent';
  state.leaderboard.scope = 'month';
  setActive('picker');
  requestLeaderboardSnapshot(screen);
  assert.ok(!timers.has(1));
  expectCalls(calls, [['clear', 1], ['render', screen], ['focus-picker'], ['arm', 2, 8000], wire('rent', 'month')]);
  assert.equal(getLeaderboardRequestTimer(), 2);
  ignoreExpiredRequest(fixture, oldTimeout);
}

function assertFreshRows({ state, page, getLeaderboardRequestTimer }) {
  assert.deepEqual(state.leaderboard.rows, [fresh]);
  assert.equal(state.leaderboard.loading, false);
  assert.equal(state.leaderboard.stale, false);
  assert.equal(getLeaderboardRequestTimer(), null);
  assert.match(page.innerHTML, /FRESH QA RECEIPT/);
}

test('verified ranking requests render before wiring, and only the latest can clear its timer or replace rows', async () => {
  await openFixture(fixture => {
    const { calls, pending, page, runFrames } = fixture;
    requestNewerMetric(fixture);
    pending[1]({ success: true, scope: 'month', metrics: { rent: [fresh] } });
    expectCalls(calls, [['clear', 2], ['render', screen], ['focus-picker']]);
    runFrames();
    expectCalls(calls, []);
    assertFreshRows(fixture);
    pending[0]({ success: false, error: 'superseded failure' });
    expectCalls(calls, []);
    assert.doesNotMatch(page.innerHTML, /STALE QA RECEIPT|superseded failure/);
  });
});

function timeOutWithCachedRows(fixture) {
  const { state, calls, timers, page, requestLeaderboardSnapshot, setActive, runFrames } = fixture;
  state.leaderboard.snapshots = { wins: [fresh] };
  setActive('body');
  requestLeaderboardSnapshot(screen);
  assert.equal(state.leaderboard.stale, true);
  timers.get(1)();
  runFrames();
  assert.match(page.innerHTML, /Rankings sync timed out\. Try again\. LAST VERIFIED SNAPSHOT SHOWN\./);
  assert.match(page.innerHTML, /FRESH QA RECEIPT/);
  assert.equal(state.leaderboard.loading, false);
  assert.equal(state.leaderboard.stale, true);
  assert.ok(calls.some(([kind]) => kind === 'focus-stage'));
  calls.length = 0;
}

test('the current timeout retains verified rows, and a table ACK never steals page focus', async () => {
  await openFixture(fixture => {
    const { calls, pending, room, requestLeaderboardSnapshot, runFrames } = fixture;
    timeOutWithCachedRows(fixture);
    requestLeaderboardSnapshot(modal);
    pending[1]({ success: true, scope: 'all', metrics: { wins: [fresh] } });
    runFrames();
    assert.match(room.innerHTML, /FRESH QA RECEIPT/);
    assert.ok(!calls.some(([kind]) => kind === 'focus-stage'));
  });
});

function keyboardFixture(t) {
  class RankingElement {
    constructor({ id = '', metric = false, onStage = false } = {}) {
      this.id = id;
      this.metric = metric;
      this.onStage = onStage;
    }
    addEventListener(name, listener) { this[name] = listener; }
    matches(selector) { return selector === '[data-ranking-metric]' && this.metric; }
    closest(selector) { return selector === '[data-ranking-stage]' && this.onStage ? this : null; }
  }
  for (const global of ['Element', 'HTMLElement']) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, global);
    globalThis[global] = RankingElement;
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, global, previous);
      else delete globalThis[global];
    });
  }
  const page = new RankingElement({ id: screen.slice(1) });
  const room = new RankingElement({ id: modal.slice(1) });
  const stage = new RankingElement({ onStage: true });
  const native = new RankingElement({ metric: true, onStage: true });
  const calls = [];
  const frames = [];
  const order = ['wins', 'games', 'rent'];
  const state = { phase: 'playing', leaderboard: { metric: 'wins', scope: 'friends', page: 2 } };
  const controls = createRankingsControls({
    state, rankingOrder: order,
    getDocument: () => ({ querySelector(selector) {
      if (selector === screen) return page;
      if (selector === modal) return room;
      return { focus(opts) { calls.push(['focus', selector, opts]); } };
    } }),
    onNextFrame(fn) { frames.push(fn); calls.push(['queue-focus']); },
    renderRankingsSurface(surface) { calls.push(['render', surface, state.leaderboard.metric]); },
    requestLeaderboardSnapshot(surface) { calls.push(['request', surface, state.leaderboard.metric]); },
    openRankingsSurface(metric, scope) { calls.push(['open', metric, scope]); },
  });
  controls.bindRankingsListeners();
  const press = (surface, key, target = stage) => surface.keydown({
    currentTarget: surface, target, key, preventDefault() { calls.push(['prevent']); },
  });
  const nextFrame = () => frames.shift()?.();
  const focus = surface => ['focus', surface + ' [data-ranking-metric]', { preventScroll: true }];

  return { page, room, native, state, calls, press, nextFrame, focus, order, RankingElement };
}

function verifyHomeNavigation({ state, order, calls, press, page, room, nextFrame, focus }) {
  state.phase = 'home';
  press(room, 'End');
  nextFrame();
  expectCalls(calls, [['prevent'], ['open', 'rent', 'friends'], ['queue-focus'], focus(modal)]);
  order.length = 0;
  press(page, 'Home');
  expectCalls(calls, []);
  press(page, 'ArrowRight');
  nextFrame();
  expectCalls(calls, [['prevent'], ['open', 'wins', 'friends'], ['queue-focus'], focus(screen)]);
}

test('keyboard metrics keep stage-only wrap, native select and explicit page/modal order', t => {
  const { page, room, native, state, calls, press, nextFrame, focus, order, RankingElement } = keyboardFixture(t);
  press(room, 'ArrowLeft');
  assert.equal(state.leaderboard.metric, 'rent');
  assert.equal(state.leaderboard.page, 2, 'keyboard navigation does not apply the native picker page reset');
  expectCalls(calls, [['prevent'], ['render', modal, 'rent'], ['request', modal, 'rent'], ['queue-focus']]);
  nextFrame();
  expectCalls(calls, [focus(modal)]);

  press(page, 'Home');
  nextFrame();
  expectCalls(calls, [['prevent'], ['open', 'wins', 'friends'], ['queue-focus'], focus(screen)]);
  press(page, 'ArrowRight', native);
  press(page, 'End', new RankingElement());
  press(page, 'Enter');
  expectCalls(calls, []);
  assert.equal(state.leaderboard.metric, 'wins');

  verifyHomeNavigation({ state, order, calls, press, page, room, nextFrame, focus });
});

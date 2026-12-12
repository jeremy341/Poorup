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
const wire = (metric, scope) => ['emit', 'get-leaderboard-snapshot', { scope, metric }];

test('verified ranking requests render before wiring, and only the latest can clear its timer or replace rows', async () => {
  await openFixture(({ state, calls, pending, timers, page, requestLeaderboardSnapshot, getLeaderboardRequestTimer, setActive, runFrames }) => {
    requestLeaderboardSnapshot(screen);
    assert.deepEqual(calls.splice(0), [['clear', null], ['render', screen], ['arm', 1, 8000], wire('wins', 'all')]);
    assert.match(page.innerHTML, /SYNCING VERIFIED RECORDS/);
    const oldTimeout = timers.get(1);
    state.leaderboard.metric = 'rent';
    state.leaderboard.scope = 'month';
    setActive('picker');
    requestLeaderboardSnapshot(screen);
    assert.ok(!timers.has(1));
    assert.deepEqual(calls.splice(0), [['clear', 1], ['render', screen], ['focus-picker'], ['arm', 2, 8000], wire('rent', 'month')]);
    assert.equal(getLeaderboardRequestTimer(), 2);

    oldTimeout();
    pending[0]({ success: true, scope: 'friends', metrics: { rent: [stale] } });
    assert.equal(getLeaderboardRequestTimer(), 2);
    assert.equal(state.leaderboard.loading, true);
    assert.equal(state.leaderboard.scope, 'month');
    assert.deepEqual(calls.splice(0), []);

    pending[1]({ success: true, scope: 'month', metrics: { rent: [fresh] } });
    assert.deepEqual(calls.splice(0), [['clear', 2], ['render', screen], ['focus-picker']]);
    runFrames();
    assert.deepEqual(calls.splice(0), []);
    assert.deepEqual(state.leaderboard.rows, [fresh]);
    assert.equal(state.leaderboard.loading, false);
    assert.equal(state.leaderboard.stale, false);
    assert.equal(getLeaderboardRequestTimer(), null);
    assert.match(page.innerHTML, /FRESH QA RECEIPT/);
    pending[0]({ success: false, error: 'superseded failure' });
    assert.deepEqual(calls.splice(0), []);
    assert.doesNotMatch(page.innerHTML, /STALE QA RECEIPT|superseded failure/);
  });
});

test('the current timeout retains verified rows, and a table ACK never steals page focus', async () => {
  await openFixture(({ state, calls, pending, timers, page, room, requestLeaderboardSnapshot, setActive, runFrames }) => {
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

    requestLeaderboardSnapshot(modal);
    pending[1]({ success: true, scope: 'all', metrics: { wins: [fresh] } });
    runFrames();
    assert.match(room.innerHTML, /FRESH QA RECEIPT/);
    assert.ok(!calls.some(([kind]) => kind === 'focus-stage'));
  });
});

test('keyboard metrics keep stage-only wrap, native select and explicit page/modal order', t => {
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

  press(room, 'ArrowLeft');
  assert.equal(state.leaderboard.metric, 'rent');
  assert.equal(state.leaderboard.page, 2, 'keyboard navigation does not apply the native picker page reset');
  assert.deepEqual(calls.splice(0), [['prevent'], ['render', modal, 'rent'], ['request', modal, 'rent'], ['queue-focus']]);
  nextFrame();
  assert.deepEqual(calls.splice(0), [focus(modal)]);

  press(page, 'Home');
  nextFrame();
  assert.deepEqual(calls.splice(0), [['prevent'], ['open', 'wins', 'friends'], ['queue-focus'], focus(screen)]);
  press(page, 'ArrowRight', native);
  press(page, 'End', new RankingElement());
  press(page, 'Enter');
  assert.deepEqual(calls.splice(0), []);
  assert.equal(state.leaderboard.metric, 'wins');

  state.phase = 'home';
  press(room, 'End');
  nextFrame();
  assert.deepEqual(calls.splice(0), [['prevent'], ['open', 'rent', 'friends'], ['queue-focus'], focus(modal)]);
  order.length = 0;
  press(page, 'Home');
  assert.deepEqual(calls.splice(0), []);
  press(page, 'ArrowRight');
  nextFrame();
  assert.deepEqual(calls.splice(0), [['prevent'], ['open', 'wins', 'friends'], ['queue-focus'], focus(screen)]);
});

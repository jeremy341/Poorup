import assert from 'node:assert/strict';
import test from 'node:test';
import { createHomeNavigationBinding } from '../../public/typed-client/desktop/homeNavigationBinding.js';
import { createRoomShare } from '../../public/typed-client/desktop/roomShare.js';

test('closed and absent room codes do not reach any clipboard', async () => {
  const state = { roomCode: 'QA1234', roomVisibility: 'public' };
  const never = () => assert.fail('public and missing codes must not be copied');
  const copy = createRoomShare({ state, getClipboard: never, getDocument: never, getBadge: never, announceSystemLine: never, schedule: never });
  await copy();
  state.roomVisibility = 'private';
  state.roomCode = '  ';
  await copy();
});

test('clipboard failure uses the existing selected textarea and always removes it', async () => {
  const calls = [];
  const announce = [];
  const timers = [];
  const classes = new Set();
  const textarea = {
    style: {}, value: '', setAttribute: (...args) => calls.push(['attribute', ...args]),
    select: () => calls.push(['selected', textarea.value]),
    remove: () => calls.push(['removed']),
  };
  let fail = false;
  const copy = createRoomShare({
    state: { roomCode: ' qa1234 ', roomVisibility: 'private' },
    getClipboard: () => ({ writeText: async value => { calls.push(['modern', value]); throw new Error('ordinary fixture refusal'); } }),
    getDocument: () => ({
      createElement: name => { calls.push(['create', name]); return textarea; },
      body: { appendChild: element => { assert.equal(element, textarea); calls.push(['append']); } },
      execCommand: command => { calls.push(['legacy', command]); if (fail) throw new Error('unavailable'); return true; },
    }),
    getBadge: () => ({ classList: { add: token => classes.add(token), remove: token => classes.delete(token) } }),
    announceSystemLine: text => announce.push(text),
    schedule: (run, delay) => timers.push([run, delay]),
  });
  await copy();
  assert.deepEqual(calls, [
    ['modern', 'QA1234'], ['create', 'textarea'], ['attribute', 'readonly', ''], ['append'],
    ['selected', 'QA1234'], ['legacy', 'copy'], ['removed'],
  ]);
  assert.deepEqual(textarea.style, { position: 'fixed', opacity: '0' });
  assert.deepEqual(announce, ['ROOM CODE QA1234 COPIED']);
  assert(classes.has('is-copied'));
  assert.equal(timers[0][1], 1000);
  timers[0][0]();
  assert(!classes.has('is-copied'));
  fail = true;
  await copy();
  assert.deepEqual(calls.at(-1), ['removed']);
  assert.equal(announce.at(-1), 'ROOM CODE COULD NOT BE COPIED');
  assert.equal(timers.length, 1);
});

test('Home binding uses the first route hooks, restores paths and keeps Rules focus deferred', () => {
  let reads = 0, target = 'pf_first';
  const state = { rulesIndexExpanded: false };
  const navigation = { pathname: '/admin/analytics' };
  const calls = [];
  const queued = [];
  const rules = { addEventListener: (event, listener) => { calls.push(['rules listeners', event]); rules.click = listener; } };
  const toggle = { focus: options => calls.push(['focus', options]) };
  const no = () => assert.fail('unrelated route reached');
  const binding = createHomeNavigationBinding(() => {
    reads++;
    return {
      state, navigation,
      document: {
        addEventListener: event => calls.push(['home listeners', event]),
        querySelector: selector => selector === '#rules-page-content' ? rules : toggle,
      },
      getHistory: () => ({ replaceState: (...args) => calls.push(['replace', ...args]) }),
      nextFrame: run => queued.push(run),
      openProfileEditor: (...args) => calls.push(['profile', ...args]),
      leaveRoomForHome: () => calls.push(['leave']),
      openInGameSocialSurface: surface => { calls.push(['in game', surface]); return surface === 'social'; },
      openRankingsSurface: no, openSocialSurface: no, openRulesSurface: chapter => calls.push(['rules', chapter]),
      renderRulesSurface: selector => calls.push(['render', selector]),
      openRoomsModal: no, renderHome: no, requestRoomsDirectory: no, setHomeTab: no,
    };
  });
  binding.configureHomeNavigation({ showView: view => calls.push(['view', view]), homeProfileEditTarget: () => target });
  binding.configureHomeNavigation({ showView: no, homeProfileEditTarget: no });
  assert.equal(reads, 1);
  binding.bindHomeNavigation();
  binding.bindHomeNavigation();
  binding.bindRulesPage();
  binding.bindRulesPage();
  binding.onTopBackClick({ dataset: {} });
  binding.onTopBackClick({ dataset: { topBack: 'profile' } });
  target = 'pf_current';
  binding.onHomeTabClick({ dataset: { homeTab: 'profile' } });
  binding.onTopSurfaceClick({ dataset: { topSurface: 'social' } });

  const previous = globalThis.Element;
  class FixtureElement {
    constructor(kind) { this.kind = kind; }
    closest(selector) {
      if (this.kind === 'toggle' && selector === '[data-rules-chapters-toggle]') return toggle;
      if (this.kind === 'chapter' && selector === '[data-rules-section]') return { dataset: { rulesSection: 'cards' } };
      return null;
    }
  }
  globalThis.Element = FixtureElement;
  try {
    rules.click({ target: new FixtureElement('toggle') });
    assert.equal(state.rulesIndexExpanded, true);
    assert.deepEqual(calls.at(-1), ['render', '#rules-page-content']);
    assert.equal(queued.length, 1);
    queued[0]();
    rules.click({ target: new FixtureElement('chapter') });
    assert.equal(state.rulesIndexExpanded, false);
  } finally {
    if (previous === undefined) delete globalThis.Element;
    else globalThis.Element = previous;
  }
  assert.deepEqual(calls, [
    ['home listeners', 'click'], ['rules listeners', 'click'], ['replace', null, '', '/'], ['leave'],
    ['view', 'profile'], ['profile', 'home', 'pf_current'], ['in game', 'social'],
    ['render', '#rules-page-content'], ['focus', { preventScroll: true }], ['rules', 'cards'],
  ]);
});

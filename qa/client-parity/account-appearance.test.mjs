import assert from 'node:assert/strict';
import test from 'node:test';
import { createAccountAppearance } from '../../public/typed-client/desktop/accountAppearance.js';
import { createProfileBindings } from '../../public/typed-client/desktop/profileBindings.js';

function setup() {
  const calls = [];
  const state = { appearance: 0, tableAppearanceOverride: 1, profiles: [], phase: 'home', alias: 'ME', players: ['prior'] };
  let send;
  const helpers = createAccountAppearance({
    state, presets: [0, 1, 2, 3],
    getAppearanceMeta: choice => state.profiles.find(row => row.id === choice) ?? { color: '#365e79' },
    faceGridFromPreset: (choice, color) => [[choice, color]],
    upsertProfile: record => {
      calls.push(['upsert', record]);
      if (state.profiles.length >= 4) return 'limit';
      state.profiles.push(record);
      return record;
    },
    saveActiveDesignId: id => calls.push(['active', id]),
    syncLocalAppearance: () => calls.push(['sync']),
    buildPlayers: (choice, alias) => { calls.push(['build', choice, alias]); return ['rebuilt']; },
    saveAccountSession: record => calls.push(['session', record]),
    getFetch: () => send,
  });
  return { state, calls, ...helpers, fetchWith: callback => { send = callback; } };
}

test('account faces reuse an exact local design and keep the existing preview update boundary', () => {
  const a = setup();
  const face = [['#102030']];
  a.state.profiles.push({ id: 'existing', color: '#abc123', avatarGrid: face });
  assert.equal(a.adoptAccountAppearance({ color: '#ABC123', avatarGrid: face }), true);
  assert.equal(a.state.appearance, 'existing');
  assert.equal(a.state.tableAppearanceOverride, null);
  assert.deepEqual(a.state.players, ['rebuilt']);
  assert.deepEqual(a.calls, [['active', 'existing'], ['sync'], ['build', 'existing', 'ME']]);
  assert.equal(a.adoptAccountAppearance({ color: '#abc123', avatarGrid: face }), false);
  assert.deepEqual(a.accountAppearancePayload('existing'), { color: '#abc123', avatarGrid: face });
  assert.deepEqual(a.accountAppearancePayload(2), { color: '#365e79', avatarGrid: [[2, '#365e79']] });
  assert.deepEqual(a.accountAppearancePayload(19), { color: '#365e79', avatarGrid: [[0, '#365e79']] });

  a.state.phase = 'playing';
  assert.equal(a.adoptAccountAppearance({ color: '#120020', avatarGrid: [[1]] }), true);
  assert.equal(a.state.appearance, 'pf_account');
  assert.deepEqual(a.calls.slice(3).map(([event]) => event), ['upsert', 'active', 'sync']);
});

test('a full library declines server face adoption without replacing any profile or saved appearance', () => {
  const a = setup();
  a.state.profiles = Array.from({ length: 4 }, (_, index) => ({ id: 'existing' + index, color: '#001122', avatarGrid: [[index]] }));
  const previous = structuredClone(a.state);
  assert.equal(a.adoptAccountAppearance({ color: '#cca522', avatarGrid: [[1]] }), false);
  assert.deepEqual(a.state, previous);
  assert.deepEqual(a.calls.map(([event]) => event), ['upsert']);
});

test('face saves are skipped for guests and continue to send only the same face and session headers', async () => {
  const a = setup();
  const face = { color: '#abc123', avatarGrid: [['#102030']], ignoredFixtureField: true };
  const expected = { color: face.color, avatarGrid: face.avatarGrid };
  a.fetchWith(() => assert.fail('guest should never send a face request'));
  assert.deepEqual(await a.saveFaceToAccount(face), { success: false, skipped: true });

  a.state.account = { sessionToken: 'fictional-proof' };
  const account = { username: 'fake_appearance', ...expected };
  a.fetchWith(async (path, request) => {
    assert.equal(path, '/account/profile');
    assert.equal(request.method, 'POST');
    assert.equal(request.credentials, 'include');
    assert.deepEqual(request.headers, { 'content-type': 'application/json', 'x-poorup-session-token': 'fictional-proof' });
    assert.deepEqual(JSON.parse(request.body), expected);
    return new Response(JSON.stringify({ success: true, account }));
  });
  assert.deepEqual(await a.saveFaceToAccount(face), { success: true });
  assert.deepEqual(a.calls, [['session', { sessionToken: 'fictional-proof', account }]]);
  a.fetchWith(async () => new Response(JSON.stringify({ success: false, error: 'Ordinary rejected save' }), { status: 409 }));
  assert.deepEqual(await a.saveFaceToAccount(face), { success: false, error: 'Ordinary rejected save' });
  assert.equal(a.calls.length, 1);
  a.fetchWith(async () => { throw new Error('offline'); });
  assert.deepEqual(await a.saveFaceToAccount(face), { success: false, error: 'Could not reach the server to save your face.' });
});

test('profile bindings are lazy and keep the latest hooks when an editor already exists', () => {
  let reads = 0;
  const recorded = [];
  const noop = () => {};
  const empty = { querySelector: () => null, querySelectorAll: () => [] };
  const state = { profileSubject: null, profileDraft: null, profileTab: 'overview' };
  const binder = createProfileBindings(() => {
    reads++;
    return {
      state, maxProfiles: 4, getDocument: () => empty, getWindow: () => ({ addEventListener: noop }),
      onNextFrame: noop, closeRoomsModal: noop,
      faceGridFromPreset: () => [[1]], getProfileById: () => null,
      renderProfileEditor: noop, renderAccountPanel: noop, renderProfileLibrary: noop, renderProfileSummary: noop,
      bindProfileStatisticsControls: () => recorded.push('stats'),
      bindProfileHistoryControls: () => recorded.push('history'),
      bindProfileAchievementsControls: () => recorded.push('achievements'),
    };
  });
  binder.configureProfileBindings({ showView: view => recorded.push('old ' + view) });
  assert.equal(reads, 0);
  binder.bindProfileUi();
  binder.openProfileEditor('home');
  binder.configureProfileBindings({ showView: view => recorded.push('new ' + view) });
  binder.openProfileEditor('setup');
  assert.equal(reads, 1);
  assert.equal(state.homeReturnView, 'setup-return');
  assert.deepEqual(recorded, ['stats', 'history', 'achievements', 'old profile', 'new profile']);
});

import assert from 'node:assert/strict';
import test from 'node:test';

// The original public modules share this browser state even when imported in Node.
globalThis.window = { location: { pathname: '/' }, matchMedia: () => ({ matches: false }) };
globalThis.document = { querySelector: () => null };
globalThis.localStorage = { getItem: () => null };
const client = file => import(new URL(`../../public/${file}.js`, import.meta.url));

const socialOwners = {
  clientSocialRuntime: ['SOCIAL_REQUEST_TIMEOUT_MS', 'configureSocialSurfaces', 'beginFriendRequestAction', 'finishFriendRequestAction'],
  clientSocialToast: ['announceSocialNotification', 'parlorNotice'],
  clientSocialControllers: ['openSocialSurface', 'openInGameSocialSurface', 'openRankingsSurface', 'openRulesSurface', 'openPlayerSurface'],
  clientSocialData: ['requestSocialData', 'requestLeaderboardSnapshot'],
  clientSocialView: ['socialGuestGateHTML', 'renderSocialSurface'],
  clientRankingModel: ['RANKING_LABELS', 'RANKING_ORDER', 'RANKING_PAGE_SIZE', 'rankingsPageSlice'],
  clientRankingsView: ['rankingMetricNavigationHTML', 'renderRankingsSurface'],
  clientRulesView: ['renderRulesSurface'],
  clientPlayerView: ['playerHistoryHTML', 'renderPlayerSurface'],
};

test('Social compatibility entry re-exports every original name without wrapping the shared owners', async () => {
  const publicSurface = await client('clientSocialSurfaces');
  assert.deepEqual(Object.keys(publicSurface), Object.values(socialOwners).flat().sort());
  for (const [file, names] of Object.entries(socialOwners)) {
    const owner = await client(file);
    for (const name of names) assert.equal(publicSurface[name], owner[name], `${file}: ${name}`);
  }
  const { socialHost } = await client('clientSocialRuntime');
  const was = socialHost();
  const effects = [];
  try {
    publicSurface.configureSocialSurfaces({ showView: target => effects.push(target) });
    socialHost().showView('social');
    assert.deepEqual(effects, ['social']);
    assert.equal(socialHost().emitServer, was.emitServer);
  } finally {
    publicSurface.configureSocialSurfaces(was);
  }
});

test('the provider adapter reads the current session on each call and keeps cookie-only reads valid', async () => {
  const { state } = await client('clientState');
  const adapter = await client('clientAdminAiProvider');
  const owner = await client('typed-client/desktop/adminProviderModel');
  assert.equal(adapter.providerBadge, owner.providerBadge);
  assert.equal(adapter.mergeProviderHealth, owner.mergeProviderHealth);
  assert.deepEqual(Object.keys(adapter), ['adminRequest', 'initAdminAiProvider', 'mergeProviderHealth', 'providerBadge', 'sessionHeaders']);
  const previous = state.account;
  const priorWindowPath = window.location.pathname;
  const before = globalThis.__poorupAdminAiProvider;
  const signal = new AbortController().signal;
  const seen = [];
  const fetcher = async (path, init) => {
    assert.equal(path, '/admin/ai/providers');
    assert.equal(init.method, 'GET');
    assert.equal(init.signal, signal);
    assert.equal(init.credentials, 'include');
    assert.equal(init.cache, 'no-store');
    assert.equal(init.body, undefined);
    seen.push(init.headers);
    return { ok: true, status: 200, json: async () => ({ success: true }) };
  };
  try {
    for (const account of [null, { sessionToken: 'LOCAL-FIXTURE-ONLY' }, { sessionToken: '' }, null]) {
      state.account = account;
      expectHeaders(adapter.sessionHeaders(true), account?.sessionToken);
      assert.deepEqual(await adapter.adminRequest('/admin/ai/providers', { fetcher, signal }),
        { ok: true, status: 200, payload: { success: true } });
    }
    assert.deepEqual(seen, [{}, { 'x-poorup-session-token': 'LOCAL-FIXTURE-ONLY' }, {}, {}]);
    const unexpectedConfirm = () => assert.fail('A route without the provider form cannot open a confirmation');
    assert.equal(adapter.initAdminAiProvider({ confirm: unexpectedConfirm }), false);
    window.location.pathname = '/admin/analytics';
    assert.equal(adapter.initAdminAiProvider({ confirm: unexpectedConfirm }), false);
    assert.equal(globalThis.__poorupAdminAiProvider, before);
  } finally {
    state.account = previous;
    window.location.pathname = priorWindowPath;
  }
});

function expectHeaders(headers, token) {
  assert.deepEqual(headers, { ...(token ? { 'x-poorup-session-token': token } : {}), 'content-type': 'application/json' });
}

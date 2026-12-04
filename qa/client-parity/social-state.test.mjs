import assert from 'node:assert/strict';
import test from 'node:test';
import { createSocialIdentity, createSocialPage, createSocialSnapshot, SOCIAL_CARD, SOCIAL_PAGE } from '../../public/typed-client/desktop/socialState.js';

test('request locks survive a same-account refresh but stale owners cannot release a newer lock', () => {
  const state = { account: { account: { id: 'guest-alpha' } } };
  let generation = 1;
  const social = createSocialIdentity(state, () => generation);
  const old = social.beginFriendRequestAction('request-A');
  assert(old);
  state.account = { account: { id: 'guest-alpha' } };
  assert.equal(social.beginFriendRequestAction('request-A'), null);
  generation++;
  state.account = { account: { id: 'guest-bravo' } };
  assert.equal(social.friendRequestPending('request-A'), false);
  const current = social.beginFriendRequestAction('request-A');
  assert(current);
  assert.equal(social.finishFriendRequestAction('request-A', old), false);
  assert.equal(social.friendRequestPending('request-A'), true);
  assert.equal(social.finishFriendRequestAction('request-A', current), true);
  assert.equal(social.friendRequestPending('request-A'), false);
});

test('Social snapshot ignores earlier and signed-out replies, keeps stale rows on timeouts, and preserves focus on explicit refresh', () => {
  const state = { account: null, social: { friends: [] }, socialError: 'old', socialLoading: true, socialStale: false };
  let generation = 1, sequence = 0;
  const identity = createSocialIdentity(state, () => generation);
  const pending = new Map(), commands = [], renders = [];
  let focus = 0;
  const { requestSocialData } = createSocialSnapshot({
    state, ...identity, renderSocialSurface: target => renders.push(target), focusSocialPage: () => { focus++; },
    socialSnapshotHasRows: () => Boolean(state.social.friends?.length),
    setTimeout: (callback, ms) => { assert.equal(ms, 8000); pending.set(++sequence, callback); return sequence; },
    clearTimeout: handle => pending.delete(handle),
    emitServer: (operation, payload, reply) => commands.push({ operation, payload, reply }),
  });
  requestSocialData(SOCIAL_PAGE);
  assert.deepEqual(renders, [SOCIAL_PAGE]);
  assert.equal(state.socialLoading, false);
  assert.equal(commands.length, 0);
  state.account = { account: { id: 'test-account' } };
  state.social = { friends: [{ id: 'last-good' }] };
  requestSocialData(SOCIAL_CARD);
  requestSocialData(SOCIAL_PAGE, { preserveFocus: true });
  assert.equal(state.socialStale, true);
  assert.equal(state.socialRequestId, 2);
  assert.equal(pending.size, 1);
  assert.deepEqual(commands.map(({ operation, payload }) => [operation, payload]), [['get-social-data', {}], ['get-social-data', {}]]);
  commands[0].reply({ success: true, social: { friends: [{ id: 'out-of-order' }] } });
  assert.equal(state.social.friends[0].id, 'last-good');
  [...pending.values()][0]();
  assert.equal(state.socialError, 'Social sync timed out. Try again.');
  assert.equal(state.social.friends[0].id, 'last-good');
  assert.equal(state.socialStale, true);
  commands[1].reply({ success: true, social: { friends: [{ id: 'fresh' }] } });
  assert.equal(state.social.friends[0].id, 'fresh');
  assert.equal(state.socialStale, false);
  assert.equal(focus, 0);
  requestSocialData(SOCIAL_PAGE);
  generation++;
  state.account = null;
  commands[2].reply({ success: true, social: { friends: [{ id: 'old-owner' }] } });
  assert.equal(state.social.friends[0].id, 'fresh');
  requestSocialData(SOCIAL_PAGE);
  assert.equal(state.socialLoading, false);
});

test('opening Social chooses an existing tab and keeps normal home page render/focus/fetch order', () => {
  const calls = [], state = { socialTab: 'invites' };
  const page = createSocialPage({
    state, showView: view => calls.push(['view', view]), renderSocialSurface: target => calls.push(['render', target]),
    focusSocialPage: () => calls.push(['focus']), requestSocialData: target => calls.push(['fetch', target]),
  });
  page('notifications');
  assert.equal(state.socialTab, 'notifications');
  assert.deepEqual(calls, [['view', 'social'], ['render', SOCIAL_PAGE], ['focus'], ['fetch', SOCIAL_PAGE]]);
  page('unknown');
  assert.equal(state.socialTab, 'friends');
});

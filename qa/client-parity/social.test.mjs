import assert from 'node:assert/strict';
import test from 'node:test';

globalThis.window = { matchMedia: () => ({ matches: false }), addEventListener() {} };
globalThis.document = { querySelector: () => null };
globalThis.localStorage = { getItem: () => null, setItem() {} };
globalThis.requestAnimationFrame = () => 0;

const { socialFriendRowView, socialPlayerRowHTML } = await import('../../public/clientSharedSurfaceBits.js');
const { installClientRenderers } = await import('../../public/clientRenderer.js');
const { state } = await import('../../public/clientState.js');
const { renderSocialSurface } = await import('../../public/clientSocialView.js');

const friend = {
  id: 'public-friend-2', username: 'night_player', displayName: 'NIGHT & CO',
  mutualFriends: 2, avatarGrid: [['#d74438', null], [null, '#01070a']],
  cash: 1410, loans: ['private fake loan'], history: ['private fake history'],
  sessionToken: 'not-for-a-view',
};

test('a React friend gets only text, public action ID and existing sprite geometry', () => {
  const row = socialFriendRowView(friend);
  assert.deepEqual(row, {
    id: 'public-friend-2', name: 'NIGHT & CO', line: '@night_player · 2 MUTUAL',
    face: { grid: friend.avatarGrid, size: 3 },
  });
  assert.notStrictEqual(row.face.grid, friend.avatarGrid);
  assert.notStrictEqual(row.face.grid[0], friend.avatarGrid[0]);
  const legacy = socialPlayerRowHTML(friend);
  assert.match(legacy, /NIGHT &amp; CO/);
  assert.match(legacy, /@night_player · 2 MUTUAL/);
  assert.match(legacy, /<svg width="6" height="6" viewBox="0 0 2 2" shape-rendering="crispEdges" aria-hidden="true">/);
  assert.match(legacy, /data-social-player="public-friend-2"/);
  assert.doesNotMatch(legacy, /1410|private fake|sessionToken/);
});

test('legacy fallback keeps names, IDs, avatar and requested action semantics', () => {
  const fallback = socialFriendRowView({ accountId: 12, name: "D'Angelo", color: '#286ea1' });
  assert.equal(fallback.id, '12');
  assert.equal(fallback.name, "D'Angelo");
  assert.equal(fallback.line, '@guest');
  assert.equal(fallback.face.grid.length, 8);
  assert.match(socialPlayerRowHTML({ accountId: 12, name: "D'Angelo" }, 'REVISIT'), /D&#39;Angelo[\s\S]*data-social-player="12"[\s\S]*REVISIT/);
  assert.match(socialPlayerRowHTML({ computer: true, difficulty: 'easy & steady' }, 'BOT'), /COMPUTER · EASY &amp; STEADY[\s\S]*BOT/);
  assert.equal(socialPlayerRowHTML(null), '');
});

test('only signed-in Friends mounts a leaf; replacement releases it while connected', () => {
  let feed, guestContent, html;
  const calls = [];
  const card = {
    id: 'social-page-content',
    contains() { return false; },
    querySelector(selector) {
      if (selector === '.social-surface-body') return feed;
      if (selector === '[data-social-guest-content]') return guestContent;
      return null;
    },
    set innerHTML(markup) {
      if (feed) feed.isConnected = false;
      feed = { isConnected: true };
      guestContent = {};
      html = markup;
    },
  };
  document.querySelector = selector => selector === '#social-page-content' ? card : null;
  installClientRenderers({ socialFriends(node, model) {
    assert.equal(node.isConnected, true);
    calls.push({ node, model });
  } });
  state.account = { account: { id: 'synthetic-owner' } };
  state.phase = 'home';
  state.social = { friends: [friend], requests: [{ id: 'request-3', from: { id: 'public-3', displayName: 'REQUESTER' } }] };
  state.socialTab = 'friends';
  renderSocialSurface('#social-page-content');
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].model, { emptyMessage: null, rows: [socialFriendRowView(friend)] });
  assert.equal(guestContent.inert, false);
  assert.doesNotMatch(html, /NIGHT &amp; CO/);

  state.social.friends = [];
  renderSocialSurface('#social-page-content');
  assert.equal(calls.length, 3);
  assert.equal(calls[1].node, calls[0].node);
  assert.equal(calls[1].model, null);
  assert.notEqual(calls[2].node, calls[0].node);
  assert.match(calls[2].model.emptyMessage, /^NO FRIENDS YET\./);

  state.socialTab = 'requests';
  renderSocialSurface('#social-page-content');
  assert.equal(calls.length, 4);
  assert.equal(calls[3].node, calls[2].node);
  assert.equal(calls[3].model, null);
  assert.match(html, /data-social-request="accept" data-friendship-id="request-3"/);

  state.account = null;
  state.socialTab = 'friends';
  renderSocialSurface('#social-page-content');
  assert.equal(calls.length, 4);
  assert.equal(guestContent.inert, true);
  assert.match(html, /YOU DO NOT HAVE AN ACCOUNT/);
  assert.doesNotMatch(html, /public-3|REQUESTER/);
});

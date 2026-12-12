import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const current = fileURLToPath(new URL('../..', import.meta.url));
const baseline = process.env.POORUP_CHAT_TILE_BASELINE;
const load = (checkout, name) => import(pathToFileURL(resolve(checkout, 'public', name)));
const row = text => ({ text, who: 'LOCAL QA', color: '#459e80' });

async function observeFeed(checkout) {
  const view = await load(checkout, 'clientChatView.js');
  const model = await load(checkout, 'typed-client/gameplay/tableCommunication.js');
  const { installClientRenderers } = await load(checkout, 'clientRenderer.js');
  for (const helper of ['createChatFeedProjection', 'getChatRenderPlan', 'hasUnrenderedMessages']) {
    assert.equal(view[helper], model[helper]);
  }
  const mainMount = {}, otherMount = {}, rendered = [];
  const unreadable = { get length() { throw Error('A fallback must not project the feed'); },
    map() { throw Error('A fallback must not project the feed'); } };
  assert.equal(view.renderChatFeed(mainMount, unreadable, -1), false);
  assert.equal(view.renderChatFeed(null, unreadable, 0), false);
  installClientRenderers({ chatFeed(node, snapshot) { rendered.push({ node, snapshot }); return false; } });
  assert.equal(view.renderChatFeed(undefined, unreadable, 0), false);
  assert.equal(rendered.length, 0);
  assert.equal(view.renderChatFeed(mainMount, [row('Same text')], -1), true);
  assert.equal(view.renderChatFeed(otherMount, [row('Same text')], -1), true);
  assert.equal(view.renderChatFeed(mainMount, [row('Same text'), row('Same text')], 0), true);
  assert.equal(view.renderChatFeed(mainMount, [{ text: 'New room', system: true }], -1), true);
  assert.equal(view.renderChatFeed(otherMount, [], -1), true);
  assert.deepEqual(rendered.map(({ node }) => node), [mainMount, otherMount, mainMount, mainMount, otherMount]);
  const rows = rendered.map(({ snapshot }) => snapshot.rows);
  assert.deepEqual(rows.map(list => list.map(({ key }) => key)), [[0], [0], [0,1], [2], []]);
  assert.equal(rows[0][0], rows[2][0]);
  assert.notEqual(rows[1][0], rows[2][0]);
  assert.deepEqual(rows[3][0], { key: 2, kind: 'system', text: 'New room' });
  return rows;
}

test('the public chat feed preserves late slot installation, lazy mount-local keys, append identity and clear', async () => {
  const next = await observeFeed(current);
  if (baseline) assert.deepEqual(next, await observeFeed(baseline));
});

async function observeTiles(checkout) {
  const { tileSupportsInspection: allows } = await load(checkout, 'clientTileInteraction.js');
  const { STANDARD_TILES, METRO_TILES } = await load(checkout, 'clientBoardData.js');
  let kindReads = 0;
  let coercions = 0;
  const custom = { get kind() {
    kindReads++;
    return { toString() { coercions++; return 'corner-test'; } };
  } };
  const boundaries = [null, undefined, {}, { kind: false }, { kind: '' }, { kind: 7 }, { kind: Symbol('corner-start') },
    { kind: 'Corner-start' }, { kind: 'pre-corner-start' }, { kind: 'corner' }, { kind: 'corner-' }, { kind: 'corner-unknown' }, custom].map(allows);
  assert.deepEqual(boundaries, [true, true, true, true, true, true, true, true, true, true, false, false, false]);
  assert.equal(kindReads, 1);
  assert.equal(coercions, 1);
  const corners = [STANDARD_TILES, METRO_TILES].map(list => list.filter(tile => !allows(tile)).map(({ i }) => i));
  assert.deepEqual(corners, [[0, 10, 20, 30], [0, 13, 26, 39]]);
  return { boundaries, corners, tiles: [STANDARD_TILES, METRO_TILES].map(list => list.map(allows)) };
}

test('the public tile rule keeps all eight corners inert and all other tiles inspectable', async () => {
  const next = await observeTiles(current);
  if (baseline) assert.deepEqual(next, await observeTiles(baseline));
});

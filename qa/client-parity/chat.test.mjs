import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createChatFeedProjection, renderChatFeed } from '../../public/clientChatView.js';
import { installClientRenderers } from '../../public/clientRenderer.js';

const player = text => ({ text, who: 'Quiet & Co.', color: '#b8ccaa' });

test('copies exact literal text and distinct system/player row presentation', () => {
  const project = createChatFeedProjection();
  const model = project([{ system: true, text: 'Ready > waiting' }, player('<mark> & "text"')], -1);
  assert.deepEqual(model.rows, [
    { key: 0, kind: 'system', text: 'Ready > waiting' },
    { key: 1, kind: 'player', text: '<mark> & "text"', who: 'Quiet & Co.', color: '#b8ccaa' },
  ]);
});

test('bounded append removes only expired rows and retains stable keys and references even for identical text', () => {
  const project = createChatFeedProjection();
  const source = Array.from({ length: 60 }, (_, i) => player(String(i)));
  const first = project(source, -1).rows;
  const second = project([...source.slice(2), player('repeat'), player('repeat')], 57).rows;
  assert.equal(second.length, 60);
  assert.ok(first.slice(2).every((row, i) => row === second[i]));
  assert.deepEqual(second.slice(-2).map(row => row.text), ['repeat', 'repeat']);
  assert.equal(new Set(second.map(row => row.key)).size, 60);
  const trimmed = project(source.slice(-10), 9).rows;
  assert.deepEqual(trimmed, second.slice(-10), 'follow the original append-then-trim rule when no new row follows the tail');
});

test('missing tail or new room replaces every key and an empty log clears cleanly', () => {
  const project = createChatFeedProjection();
  const messages = [player('A'), player('B')];
  const old = project(messages, -1).rows;
  const newRoom = project(messages, -1).rows;
  assert.ok(newRoom.every((row, i) => row !== old[i] && row.key !== old[i].key));
  assert.deepEqual(project([], -1), { rows: [] });
});

test('no registered slot uses legacy; installed slot projects each log independently', () => {
  const a = {}, b = {}, observations = [];
  assert.equal(renderChatFeed(a, [player('default')], -1), false);
  installClientRenderers({ chatFeed: (node, model) => observations.push({ node, model }) });
  assert.equal(renderChatFeed(a, [player('a')], -1), true);
  assert.equal(renderChatFeed(b, [player('b')], -1), true);
  assert.equal(renderChatFeed(a, [player('a'), player('a2')], 0), true);
  assert.deepEqual(observations.map(x => x.model.rows.map(row => row.text)), [['a'], ['b'], ['a', 'a2']]);
  assert.equal(observations[0].model.rows[0], observations[2].model.rows[0]);
  assert.notEqual(observations[0].model.rows[0], observations[1].model.rows[0]);
});

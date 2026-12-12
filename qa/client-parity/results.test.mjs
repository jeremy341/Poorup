import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { transform } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { rankGameOverPlayers, resultStandingRows, gameOverHighlights } from '../../public/clientGameResults.js';
import { RoomManager } from '../../server/gameLogic.js';
import { ROUND_LIMIT } from '../../server/gameData.js';

const source = await readFile(new URL('../../client-v2/src/RoundResults.tsx', import.meta.url), 'utf8');
const { code } = await transform(source, { loader: 'tsx', jsx: 'automatic', format: 'esm' });
const imports = code.replace(/"(react(?:\/jsx-runtime)?)"/g, (_, specifier) => JSON.stringify(import.meta.resolve(specifier)));
const { RoundResults } = await import('data:text/javascript;base64,' + Buffer.from(imports).toString('base64'));

test('a real round limit crowns the lower-cash seat on net worth, not by cash', () => {
  const room = new RoomManager().createRoom({ socketId: 'owner-s', clientId: 'owner-c', nickname: 'Cash leader' });
  room.addOrReconnectPlayer({ socketId: 'guest-s', clientId: 'guest-c', nickname: 'Deed holder' });
  assert.equal(room.startGame().success, true);
  const game = room.game, [cash, deeds] = game.players;
  cash.cash = 1500; deeds.cash = 1000;
  for (const i of [37, 39]) {
    game.tiles[i].ownerId = deeds.id;
    deeds.properties.push(i);
    game.tiles[i].houseCount = 4;
  }
  game.roundNumber = ROUND_LIMIT + 1;
  assert.equal(game.endForRoundLimit(), true);
  const summary = game.getGameSummary(cash.id);
  assert.equal(summary.lastWinner.id, deeds.id);
  const players = summary.players.map(p => ({ ...p, name: p.nickname, serverId: p.id }));
  const rows = resultStandingRows(rankGameOverPlayers(players, summary.finalPlacements, summary.lastWinner.id), summary.lastEndReason);
  assert.equal(rows[0].id, deeds.id);
  const golden = summary.players.find(p => p.id === deeds.id);
  assert.equal(rows[0].score, '$' + golden.finalNetWorth.toLocaleString());
  assert.notEqual(rows[0].score, '$' + golden.cash.toLocaleString());
  const base = { title: 'Result', verdict: '', endReason: 'Round limit reached.', scoreMetric: 'FINAL NET WORTH',
    rows, highlights: [], canRematch: true, onRematch() {}, onLeave() {} };
  const plain = renderToStaticMarkup(createElement(RoundResults, base));
  assert.ok(plain.includes('<summary>Final scores</summary>') && plain.includes('FINAL NET WORTH'));
  assert.ok(plain.indexOf('<details') < plain.indexOf(rows[0].score));
});

test('missing recorded net worth is N/A (not cash), zero stays $0, names remain literal and recap includes earned highlights only', () => {
  const players = [
    { id: 'a', name: 'Sage & Co.', finalNetWorth: 0, cash: 4000, textColor: '#fff', isWinner: true, itemCount: 2 },
    { id: 'b', name: '<JR>', cash: 210, bestTradeNet: 35, matchRebate: 0 },
  ];
  const rows = resultStandingRows(players, 'round-limit');
  assert.deepEqual(rows.map(r => [r.place, r.score]), [['01', '$0'], ['02', 'N/A']]);
  assert.deepEqual(resultStandingRows(players, null).map(r => r.score), ['$' + (4000).toLocaleString(), '$210']);
  const highlights = gameOverHighlights(players);
  assert.deepEqual(highlights, [{ label: 'MOST ITEMS', detail: 'Sage & Co. · 2 HELD' }, { label: 'BEST TRADE', detail: '<JR> · +$35' }]);
  const html = renderToStaticMarkup(createElement(RoundResults, { title: 'Sage & Co.', verdict: '',
    endReason: 'Round limit reached.', scoreMetric: 'FINAL NET WORTH', rows, highlights, canRematch: false, onRematch() {}, onLeave() {} }));
  assert.ok(html.includes('N/A') && html.includes('Sage &amp; Co.') && html.includes('&lt;JR&gt; · +$35') && !html.includes('<JR>'));
  assert.ok(/id="go-rematch" disabled="" aria-describedby="go-rematch-note"/.test(html));
});

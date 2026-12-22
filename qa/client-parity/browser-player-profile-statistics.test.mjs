import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import ts from 'typescript-legacy';

let playerCard, statisticsRoot;
const writes = [];
globalThis.window = { matchMedia: () => ({ matches: false }) };
globalThis.document = {
  querySelector: selector => selector === '#player-card' ? playerCard : selector === '#profile-statistics-content' ? statisticsRoot : null,
  querySelectorAll: () => [],
};
globalThis.localStorage = { getItem: () => null, setItem: (...entry) => writes.push(entry) };
globalThis.sessionStorage = { getItem: () => null };

const player = await import('../../public/clientPlayerView.js');
const statistics = await import('../../public/clientProfileStatistics.js');
const typedStats = await import('../../public/typed-client/desktop/profileStatistics.js');
const { state } = await import('../../public/clientState.js');

const entries = {
  clientPlayerView: [
    './clientDom.js', './clientSprites.js', './clientState.js', './clientHistoryFormat.js',
    './clientCloseButton.js', './typed-client/desktop/playerView.js',
  ],
  clientProfileStatistics: [
    './clientParlorPatrolFlag.js', './clientState.js', './clientSprites.js', './clientRenderer.js',
    './typed-client/desktop/profileStatistics.js', './typed-client/desktop/profileStatistics.js',
  ],
};

// Canonicalize only the equivalent object shorthand from the checked sprite
// binding; all other source structure, strings, bindings and order must match.
function canonicalModule(file, contents) {
  const tree = ts.createSourceFile(file, contents, ts.ScriptTarget.Latest, true);
  assert.deepEqual(tree.parseDiagnostics, []);
  const result = ts.transform(tree, [context => {
    const { factory } = context;
    const visit = node => ts.isShorthandPropertyAssignment(node) && node.name.text === 'avatarHTML'
      ? factory.createPropertyAssignment(node.name, node.name) : ts.visitEachChild(node, visit, context);
    return source => ts.visitNode(source, visit);
  }]);
  try { return ts.createPrinter({ removeComments: true }).printFile(result.transformed[0]); }
  finally { result.dispose(); }
}

test('Player Card and Statistics keep dependency order, static URLs and export identities', () => {
  for (const [name, expected] of Object.entries(entries)) {
    const file = `${name}.js`;
    const runtime = readFileSync(new URL(`../../public/${file}`, import.meta.url), 'utf8');
    assert(runtime.startsWith(`// Generated from client-entry/${name}.ts.`));
    const tree = ts.createSourceFile(file, runtime, ts.ScriptTarget.Latest, true);
    assert.deepEqual(tree.statements.flatMap(node =>
      ts.isImportDeclaration(node) || ts.isExportDeclaration(node) ? [node.moduleSpecifier.text] : []), expected);
    const baseline = process.env.POORUP_PLAYER_STATS_BASELINE;
    if (baseline) {
      const original = readFileSync(join(baseline, 'public', file), 'utf8');
      assert.equal(canonicalModule(file, runtime), canonicalModule(file, original));
    }
  }
  assert.deepEqual(Object.keys(player), ['playerHistoryHTML', 'publicPlayerAck', 'renderPlayerSurface']);
  assert.deepEqual(Object.keys(statistics), ['bindProfileStatisticsControls', 'formatStatDate', 'profileStatisticsHTML', 'renderProfileStatistics']);
  assert.equal(statistics.formatStatDate, typedStats.formatStatDate);
});

test('the existing Player Card uses the projected reply and retains the local seat and action state', () => {
  state.phase = 'lobby';
  state.players = [{ id: 'p1', serverId: 'local-player' }, { id: 'p2', serverId: 'seat-wire' }];
  state.selectedPlayer = { id: 'p2', serverId: 'seat-wire', name: 'OTHER PLAYER', color: '#286ea1', cash: 774421 };
  state.selectedPlayerView = 'profile';
  state.selectedPlayerRelationship = 'none';
  state.social = { friends: [] };
  const holder = {
    innerHTML: '', extra: '',
    insertAdjacentHTML(where, html) { assert.equal(where, 'beforeend'); this.extra = html; },
  };
  playerCard = holder;
  const seat = state.selectedPlayer;
  player.publicPlayerAck({ success: false, player: { id: 'denied', displayName: 'DO NOT APPLY' } });
  assert.equal(state.selectedPlayer, seat);
  assert.equal(holder.innerHTML, '');
  player.publicPlayerAck({ success: true, relationship: 'requested', player: {
    id: 'public-alias', displayName: 'ALDER & <ASH>', historyPrivate: true, achievementsPrivate: true,
    stats: { gamesPlayed: 7, wins: 3 }, recentMatches: [],
  } });
  assert.deepEqual([state.selectedPlayer.id, state.selectedPlayer.serverId, state.selectedPlayer.accountId], ['p2', 'seat-wire', 'public-alias']);
  assert.match(holder.innerHTML, /ALDER &amp; &lt;ASH&gt;/);
  assert.match(holder.innerHTML, /data-player-action="friend" disabled[^>]*>[^<]*<span[^>]*>REQUEST SENT/);
  assert.match(holder.innerHTML, /data-player-action="history" disabled/);
  assert.match(holder.innerHTML, /data-player-action="vote-kick" disabled aria-describedby="player-votekick-help"/);
  assert.match(holder.innerHTML, /ACHIEVEMENTS<\/span><strong[^>]*>PRIVATE/);
  assert.doesNotMatch(holder.innerHTML, /774421|DO NOT APPLY|seat-wire|public-alias/);
  assert.match(holder.extra, /NO PUBLIC MATCHES YET/);
});

test('Statistics resolves the current signed-in owner for each render without using the selected card', () => {
  const listeners = new Map();
  statisticsRoot = {
    dataset: {}, innerHTML: '', querySelectorAll: () => [],
    addEventListener(type, handle) { listeners.set(type, handle); },
  };
  state.account = null;
  state.selectedPlayer = { id: 'unrelated-record', stats: { wins: 99 }, recentMatches: [{ endingCash: 909090 }] };
  state.profileSubject = { id: 'unrelated-computer', name: 'OTHER PROFILE', gamesPlayed: 14 };
  statistics.bindProfileStatisticsControls();
  assert.deepEqual([...listeners.keys()], ['click', 'keydown']);
  statistics.renderProfileStatistics();
  assert.match(statisticsRoot.innerHTML, /No finished games yet/);
  assert.match(statisticsRoot.innerHTML, /data-play-now/);
  assert.doesNotMatch(statisticsRoot.innerHTML, /unrelated-|OTHER PROFILE|909090|PATROL VERIFIED/);

  const account = { id: 'signed-in-owner', stats: { gamesPlayed: 1, wins: 1 }, matchHistory: [{
    participants: [
      { accountId: 'signed-in-owner', endingCash: 1300, propertyCount: 1, finalPlacement: 1 },
      { accountId: 'unrelated-record', endingCash: 909090, propertyCount: 99, finalPlacement: 2 },
    ],
  }] };
  state.account = { account };
  statistics.renderProfileStatistics();
  assert.doesNotMatch(statisticsRoot.innerHTML, /No finished games yet|909090|signed-in-owner|unrelated-record/);
  assert(statisticsRoot.innerHTML.includes('$' + (1300).toLocaleString()));
  assert.match(statisticsRoot.innerHTML, /1 ROUNDS/);
  assert.equal(statisticsRoot.innerHTML, statistics.profileStatisticsHTML(typedStats.summarizeProfileStatistics(account)));
  assert.deepEqual(writes, [], 'render and bind did not rewrite saved player data');
});

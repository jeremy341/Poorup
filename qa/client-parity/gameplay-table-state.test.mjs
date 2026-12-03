import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  planTableWalks, projectDeedLayers, projectJail, projectPendingPurchase, projectSeat, projectSeatOrder, projectTurnStage,
} from '../../public/typed-client/gameplay/tableState.js';

const ownSeat = {
  id: 'alice', clientId: 'local', nickname: 'alice', cash: 0, position: 0, inJail: true, jailTurns: 0,
  presence: { state: 'inactive', inactiveSince: 10, inactiveUntil: 20 },
  color: '#AABBCC', textColor: 'bad', avatarGrid: [['#cc0000',null],['#ABCDEF','no-color']],
};
const guestSeat = { id: 'bob', nickname: 'bob', cash: 5, position: 7, isBot: true, disconnected: true };
const board = [
  { index: 0, ownerId: 'alice', houseCount: 0 },
  { index: 1, ownerId: 'bob', houseCount: 4, mortgaged: true },
  { index: 2, ownerId: 'departed', houseCount: 2, mortgaged: false },
];

test('projected seats keep their exact connection, cash, presence and avatar display policies', () => {
  const view = projectSeat(ownSeat, 'local');
  assert.equal(view.id, 'p1');
  assert.equal(view.name, 'ALICE');
  assert.equal(view.cash, 0);
  assert.equal(view.pos, 0);
  assert.equal(view.color, '#aabbcc');
  assert.equal(view.textColor, '#e8d3ab');
  assert.deepEqual(view.avatarGrid, [['#cc0000',null],['#abcdef',null]]);
  assert.notEqual(view.avatarGrid, ownSeat.avatarGrid);
  assert.deepEqual(view.presence, { state:'inactive', inactiveSince:10, inactiveUntil:20 });
  assert.equal(projectSeat(guestSeat, 'local').presence, null);
  assert.equal(projectSeat(guestSeat, 'local').online, false);
});

test('legacy room fallback and validated core retain the same order, ownership, and jail', () => {
  const remote = [guestSeat, ownSeat];
  const game = { playerId: 'bob', currentPlayerId: 'bob', turnOrder: ['bob','alice'] };
  const old = projectSeatOrder(game, { players: remote }, 'local');
  const current = projectSeatOrder({ ...game, players:remote }, {}, 'local', {
    seats:[
      { serverId:'alice', clientViewId:'p1', cash:0, position:0 },
      { serverId:'bob', clientViewId:'bob', cash:5, position:7 },
    ],
    turnIndex:1,
  });
  assert.deepEqual(current, old);
  assert.deepEqual(old.players.map(player => player.id), ['p1', 'bob']);
  assert.deepEqual(projectDeedLayers(board, current.players), {
    houses: { 0:0, 1:4, 2:2 }, mortgaged: { 1:true }, owners: { 0:'p1', 1:'bob' },
  });
  assert.deepEqual(projectJail(remote, 'local'), { p1:1 });
  assert.deepEqual(projectSeatOrder(game, { players: remote }, 'observer').players.map(player => player.id), ['bob', 'alice']);
});

test('roll/end stage and purchase retain extra roll, index zero, and viewer gating', () => {
  assert.equal(projectTurnStage({ hasRolled:true, extraRollPending:true }), 'roll');
  assert.equal(projectTurnStage({ awaitingEndTurn:true, extraRollPending:true }), 'end');
  assert.equal(projectTurnStage({ hasRolled:true }), 'end');
  const game = { pendingPurchaseOffer: { playerId:'alice', tileIndex:0 } };
  assert.equal(projectPendingPurchase(game, 'alice'), 0);
  assert.equal(projectPendingPurchase(game, 'bob'), null);
  assert.equal(projectPendingPurchase({}, 'alice'), null);
});

test('only nearby token movement animates; wrapping walks but flights and replacement seats snap', () => {
  const players = [
    { id:'p1', serverId:'alice', pos:4 }, { id:'bob', serverId:'bob', pos:12 },
    { id:'new', serverId:'charlie', pos:8 }, { id:'dave', serverId:'dave', pos:19 },
  ];
  const plans = planTableWalks(players, new Map([['p1',39],['bob',5],['dave',0]]), {playerId:'bob',from:5,to:12}, 40);
  assert.deepEqual(plans,[{player:players[0],from:39,to:4}]);
  assert.deepEqual(planTableWalks([players[0]], new Map([['p1',4]]), null, 40), []);
});

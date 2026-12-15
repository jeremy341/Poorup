import assert from 'node:assert/strict';
import { test } from 'node:test';
import { METRO_TILES, STANDARD_TILES, GROUP_COLOR, MAX_HOUSES, HOTEL_LEVEL } from '../../public/clientBoardData.js';
import { tileAriaLabel } from '../../public/clientTileLabel.js';
import { tileSupportsInspection } from '../../public/clientTileInteraction.js';
import { createBoardTileView, nextBoardTile, specialPlateName } from '../../public/typed-client/gameplay/boardTileView.js';

test('same keyboard grid travel on both board sizes', () => {
  for (const tiles of [STANDARD_TILES, METRO_TILES]) {
    const rightEdge = tiles.find(tile => tile.col > 1 && tile.row === 2);
    const leftEdge = tiles.find(tile => tile.col === 1 && tile.row === 2);
    assert.equal(nextBoardTile(tiles,0,'ArrowRight'),1);
    assert.equal(nextBoardTile(tiles,1,'ArrowLeft'),0);
    assert.equal(nextBoardTile(tiles,leftEdge.i,'ArrowRight'),rightEdge.i, 'skip the interior');
    assert.equal(nextBoardTile(tiles,leftEdge.i,'ArrowLeft'),null);
    assert.equal(nextBoardTile(tiles,leftEdge.i,'Home'),0);
    assert.equal(nextBoardTile(tiles,leftEdge.i,'End'),tiles.length - 1);
    assert.equal(nextBoardTile(tiles,leftEdge.i,'Enter'),null);
  }
});

const AIRPORT_ART = '<img class="airport-mark" src="/assets/airport-plane.svg" alt="Airport">';
const artwork = tile => tile.kind === 'railroad' ? AIRPORT_ART : '';

test('one board view retains original art and refreshes the accessible deed as state changes', () => {
  const avatarGrid = [['#010203']];
  const seat = { id:'p1',color:'#010203',name:'ALICE',avatarGrid };
  const state = {players:[seat],owners:{1:'p1'},houses:{1:2},mortgaged:{},highlight:null};
  const tile = STANDARD_TILES[1];
  const view = createBoardTileView(state, {
    groupColors:GROUP_COLOR, houseLimit:MAX_HOUSES,hotelLevel:HOTEL_LEVEL, house:'house',hotel:'hotel',
    avatar:(player,size,index)=>[player.avatarGrid,size,index], inspectable:tileSupportsInspection, label:tileAriaLabel, artwork,
  });
  const first = view(tile);
  assert.equal(first.group, 'brown');
  assert.equal(first.className, 'tile side-top has-strip');
  assert.equal(first.label, 'SALVADOR, price $60, owned by ALICE, 2 houses');
  assert.deepEqual(first.owner, {id:'p1',color:'#010203',avatar:[avatarGrid,1,0]});
  assert.deepEqual(first.building, {count:2,face:'house'});
  assert.equal(view(tile),first,'identical visual models do not repaint a React tile');

  state.houses[1] = 5;
  state.mortgaged[1] = true;
  state.highlight = 1;
  const changed = view(tile);
  assert.notEqual(changed,first);
  assert.equal(changed.label, 'SALVADOR, price $60, owned by ALICE, hotel, mortgaged');
  assert.deepEqual(changed.building, {count:1,face:'hotel'});
  assert.equal(changed.highlighted,true);
  assert.deepEqual(view(STANDARD_TILES[0]).owner,null,'GO never becomes an ownable property');
  assert.equal(view(STANDARD_TILES[0]).inspectable,false);
  assert.equal(specialPlateName(METRO_TILES.find(tile=>tile.name==='POWER GRID')), 'board-power');
  assert.equal(specialPlateName(METRO_TILES.find(tile=>tile.name==='WATERWORKS')), 'board-water');
  assert.equal(specialPlateName(STANDARD_TILES[5]), 'board-airport');
});

function trackedTileView(state) {
  const calls = [];
  const view = createBoardTileView(state, {
    groupColors: GROUP_COLOR, houseLimit: MAX_HOUSES, hotelLevel: HOTEL_LEVEL, house: 'house', hotel: 'hotel',
    inspectable(tile) { calls.push(['inspect', tile.i]); return tileSupportsInspection(tile); },
    label(tile, status) { calls.push(['label', tile.i, status.ownerName]); return tileAriaLabel(tile, status); },
    avatar(player, size, index) { calls.push(['avatar', player.id, size, index]); return { index, color: player.avatarGrid[0][0] }; },
    artwork,
  });
  return { calls, view };
}

test('board view invalidates only the affected cached tile and uses the current owner seat for its avatar', () => {
  const alice = { id: 'p1', color: '#112233', name: 'ALICE', avatarGrid: [['#112233']] };
  const bob = { id: 'p2', color: '#445566', name: 'BOB' };
  const state = { players: [alice, bob], owners: { 0: 'p1', 1: 'p1', 5: 'departed' }, houses: { 0: 5, 1: 4, 5: 5 }, mortgaged: {}, highlight: 1 };
  const { calls, view } = trackedTileView(state);
  const [go, deed] = STANDARD_TILES;
  const airport = STANDARD_TILES[5];
  const goView = view(go);
  const first = view(deed);
  const airportView = view(airport);
  assert.deepEqual(calls.splice(0), [
    ['inspect', 0], ['label', 0, 'ALICE'],
    ['inspect', 1], ['label', 1, 'ALICE'], ['avatar', 'p1', 1, 0],
    ['inspect', 5], ['label', 5, undefined],
  ]);
  assert.equal(goView.owner, null);
  assert.equal(goView.building, null);
  assert.equal(airportView.owner, null);
  assert.equal(airportView.level, 0);
  assert.equal(airportView.plate, 'board-airport');
  assert.equal(airportView.artwork, AIRPORT_ART, 'the restored artwork reaches the shared tile model');
  assert.equal(first.highlighted, true);
  assert.deepEqual(first.building, { count: 4, face: 'house' });

  state.players = [{ ...alice, avatarGrid: [['#112233']] }, bob];
  assert.equal(view(deed), first, 'equivalent seat and avatar data retains the cached view');
  assert.deepEqual(calls, []);

  const activeAlice = state.players[0];
  state.players = [bob, activeAlice];
  const reordered = view(deed);
  assert.notEqual(reordered, first);
  assert.deepEqual(reordered.owner.avatar, { index: 1, color: '#112233' });
  assert.equal(view(airport), airportView, 'a different owner seat does not affect the unowned airport');
  assert.deepEqual(calls.splice(0), [['inspect', 1], ['label', 1, 'ALICE'], ['avatar', 'p1', 1, 1]]);

  activeAlice.avatarGrid[0][0] = '#f0f0f0';
  assert.deepEqual(view(deed).owner.avatar, { index: 1, color: '#f0f0f0' });
  assert.equal(view({ ...deed }) === view(deed), false, 'tile identity is the cache boundary');
});

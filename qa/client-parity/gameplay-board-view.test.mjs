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

test('one board view retains original art and refreshes the accessible deed as state changes', () => {
  const avatarGrid = [['#010203']];
  const seat = { id:'p1',color:'#010203',name:'ALICE',avatarGrid };
  const state = {players:[seat],owners:{1:'p1'},houses:{1:2},mortgaged:{},highlight:null};
  const tile = STANDARD_TILES[1];
  const view = createBoardTileView(state, {
    groupColors:GROUP_COLOR, houseLimit:MAX_HOUSES,hotelLevel:HOTEL_LEVEL, house:'house',hotel:'hotel',
    avatar:(player,size,index)=>[player.avatarGrid,size,index], inspectable:tileSupportsInspection, label:tileAriaLabel,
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

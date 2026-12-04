import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { tileAriaLabel } from '../../public/clientTileLabel.js';

test('the setup adapter keeps the existing browser module imports and exports', async () => {
  const appearance = await readFile(new URL('../../public/clientLobbyAppearance.js', import.meta.url), 'utf8');
  assert.match(appearance, /^\/\/ Generated from client-entry\/clientLobbyAppearance\.ts/);
  assert.deepEqual([...appearance.matchAll(/^import .+ from "([^"]+)";/gm)].map(([,path]) => path), [
    './clientDom.js', './clientState.js', './clientSanitize.js', './clientSprites.js',
    './clientRenderer.js', './typed-client/desktop/lobbySetup.js',
  ]);
  assert.match(appearance, /export const \{ configureSetupRenderer, renderSetup, bindSetupControls \} = createLobbySetup\(/);
});

test('the tile’s accessible text preserves price and ownership, and a hotel takes priority over houses', () => {
  assert.equal(tileAriaLabel(null), 'Tile');
  assert.equal(tileAriaLabel({ name:'VACATION', price:0 }, { ownerName:'   ', houses:0, hotel:false }), 'VACATION');
  const tile = { name:'RIO', price:60 };
  assert.equal(tileAriaLabel(tile), 'RIO, price $60');
  assert.equal(tileAriaLabel(tile, { ownerName:'  WREN  ' }), 'RIO, price $60, owned by WREN');
  assert.equal(tileAriaLabel(tile, { ownerName:'WREN', houses:1 }), 'RIO, price $60, owned by WREN, 1 house');
  assert.equal(tileAriaLabel(tile, { ownerName:'WREN', houses:3, mortgaged:true }), 'RIO, price $60, owned by WREN, 3 houses, mortgaged');
  assert.equal(tileAriaLabel(tile, { ownerName:'WREN', houses:4, hotel:true, mortgaged:true }), 'RIO, price $60, owned by WREN, hotel, mortgaged');
  assert.equal(tileAriaLabel(tile, { ownerName:null, houses:-1 }), 'RIO, price $60');
});

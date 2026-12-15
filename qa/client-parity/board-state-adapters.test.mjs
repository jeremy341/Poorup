import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

globalThis.window = { matchMedia: () => ({ matches: false }) };
globalThis.document = { querySelector: () => null, querySelectorAll: () => [] };

const { state } = await import('../../public/clientState.js');
const board = await import('../../public/clientBoardRender.js');
const sync = await import('../../public/clientStateSync.js');
const noop = () => {};
const callbacks = {
  setConnectionStatus: noop, gameViewVisible: () => false, showView: noop, renderAll: noop,
  startPieceWalk: noop, placePiecesSoon: noop, openAuctionSurface: noop, closeAuctionSurface: noop,
  retireButton: () => null, bankruptcyHidden: () => true, hideBankruptcyModal: noop,
  openBankruptcyModal: noop, showGameOver: noop,
};
const update = (code, economy, extraGame = {}) => sync.applyServerState({
  room: { roomCode: code, settings: { boardVariant: 'standard-40' } },
  game: { started: false, tiles: [], players: [], economy, ...extraGame },
}, callbacks);

test('the checked browser entries preserve their export sets and dependency order', async () => {
  const shape = [
    ['clientStateSync', sync, [
      './clientState.js', './clientTradeOfferDismissal.js', './clientBoardData.js', './clientDiceRollEffect.js',
      './gamePresentationTiming.js', './typed-client/gameplay/stateSync.js',
    ], [
      'AUCTION_MS', 'afterPieceMovement', 'applyServerState', 'isStartedTransition', 'markContractOfferAnnounced',
      'serverPlayerView', 'snoozeAuctionSurface', 'syncActionLockFromSnapshot', 'syncLog', 'syncRoom',
    ]],
    ['clientBoardRender', board, [
      './clientDom.js', './clientSprites.js', './clientRenderer.js', './clientBoardData.js', './clientThemeData.js',
      './clientState.js', './clientBoardMotion.js', './typed-client/gameplay/boardPieces.js',
      './typed-client/gameplay/boardRender.js', './clientTileInteraction.js', './clientBoardStack.js', './clientTileLabel.js',
    ], [
      'SKYLINE', 'buildBoard', 'cancelPieceWalk', 'configureBoardSound', 'configureLocalStartTilePlacement',
      'paintSkyline', 'placePieces', 'renderBoardState', 'setBoardPieceAppearance', 'startPieceWalk',
      'tileCenter', 'tileIconHTML',
    ]],
  ];
  for (const [name, exports, imports, keys] of shape) {
    const source = await readFile(new URL(`../../public/${name}.js`, import.meta.url), 'utf8');
    assert.match(source, new RegExp(`^// Generated from client-entry/${name}\\.ts`));
    assert.deepEqual([...source.matchAll(/^import .+ from "([^"]+)";/gm)].map(match => match[1]), imports);
    assert.deepEqual(Object.keys(exports).sort(), keys.sort());
  }
  assert.equal(sync.AUCTION_MS, (await import('../../public/typed-client/gameplay/stateSync.js')).AUCTION_MS);
  assert.equal(board.SKYLINE, (await import('../../public/typed-client/gameplay/boardRender.js')).SKYLINE);
});

test('the shared singleton keeps the same room-local economy history and bounded transaction projection', () => {
  const longId = 'l'.repeat(60);
  const oldTrade = { side: 'sell', roundNumber: '3', instrumentId: 'utilities', quote: '25', quantity: '2', fee: -2 };
  state.economy = { casino: { preexisting: true }, market: { personalTrades: [], tick: 'prior' }, retained: 2 };
  update('BOARD1', {
    market: { personalTrades: [
      oldTrade, null, false, 'bad', {side:'short'}, {side:'buy', roundNumber:'no', instrumentId:longId, quantity:-3, quote: '12.3', fee: '1'},
      ...Array.from({ length: 122 }, () => null), {side:'sell',instrumentId:'outside-cutoff'},
    ] },
    casino: { fresh: true },
  });
  const expected = [
    { roundNumber:3, instrumentId:'utilities', side:'sell', quantity:2, quote:25, fee:0 },
    { roundNumber:0, instrumentId:longId.slice(0,40), side:'buy', quantity:0, quote:12.3, fee:1 },
  ];
  assert.deepEqual(state.economy, {
    casino: { preexisting:true, fresh:true }, market:{ tick:'prior', personalTrades:expected }, retained:2,
  }, 'slice the input at 128 before filtering, then coerce and overlay only supplied fields');
  update('BOARD1', { market: { quoteRound: 5, personalTrades: null } });
  assert.deepEqual(state.economy.market, { tick:'prior', quoteRound:5, personalTrades:expected }, 'omitted or invalid personal history uses the prior room values');
  update('BOARD1', { market: { personalTrades: [] } });
  assert.deepEqual(state.economy.market.personalTrades, [], 'an explicit empty ledger replaces the prior history');
  update('BOARD1', { market: { personalTrades: [oldTrade] } });
  assert.equal(state.economy.market.personalTrades.length, 1);
  update('BOARD2', { market: { quoteRound: 0 } });
  assert.deepEqual(state.economy.market, {tick:'prior', quoteRound:0, personalTrades:[]}, 'joining a different room first resets only the previous personal ledger');
});

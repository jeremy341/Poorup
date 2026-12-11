import assert from 'node:assert/strict';
import test from 'node:test';
import { RoomManager } from '../../server/gameLogic.js';
import { playerContractSummary } from '../../server/typed/contractSummary.js';

globalThis.window = { matchMedia: () => ({ matches: false }) };
const { state } = await import('../../public/clientState.js');
const { playerContractRailHTML } = await import('../../public/clientRailRender.js');

const headline = filter => playerContractRailHTML(filter)
  .match(/data-deal-view="contract:[^"]+"><strong[^>]*>([^<]+)/)?.[1];

function table() {
  const room = new RoomManager().createRoom({ socketId: 'a', clientId: 'a', nickname: 'LENDER' });
  assert.equal(room.addOrReconnectPlayer({ socketId: 'b', clientId: 'b', nickname: 'BORROWER' }).success, true);
  room.setRoomSetting('rulesProfile', 'advanced');
  room.setRoomSetting('playerFinance', true);
  assert.equal(room.startGame().success, true);
  return room.game;
}

function setViewer(game, viewer, other) {
  state.players = [viewer, other].map((p, index) => ({ id: 'p' + (index + 1), serverId: p.id, name: p.nickname }));
  state.playerContracts = playerContractSummary(game, viewer.id);
}

function proposeLoan(game, borrower) {
  const proposal = game.proposePlayerContract('a', { toPlayerId: borrower.id, kind: 'loan', amount: 100, premiumRate: 12, durationRounds: 3 });
  assert.equal(proposal.success, true, proposal.error);
  return proposal;
}

test('loan counters name the other player in both Deals rails', () => {
  const game = table();
  const [lender, borrower] = game.players;
  const cash = [lender.cash, borrower.cash];
  const both = (sender, receiver, sentTo, from) => {
    setViewer(game, sender, receiver);
    state.playerContractOffer = null;
    assert.equal(headline('outgoing'), 'CONTRACT SENT TO ' + sentTo);
    setViewer(game, receiver, sender);
    state.playerContractOffer = state.playerContracts.pending;
    assert.equal(headline('needs-you'), 'LOAN FROM ' + from);
  };
  const proposal = proposeLoan(game, borrower);
  both(lender, borrower, 'BORROWER', 'LENDER');
  const first = game.counterPlayerContract('b', { contractId: proposal.contract.id, amount: 120, premiumRate: 8 });
  assert.equal(first.success, true, first.error);
  both(borrower, lender, 'LENDER', 'BORROWER');
  const second = game.counterPlayerContract('a', { contractId: first.contract.id, amount: 110 });
  assert.equal(second.success, true, second.error);
  both(lender, borrower, 'BORROWER', 'LENDER');
  assert.equal(second.contract.fromPlayerId, lender.id);
  assert.equal(second.contract.toPlayerId, borrower.id);
  assert.deepEqual([lender.cash, borrower.cash], cash);
});

test('a relayed counteroffer can name the other player before projected names arrive', () => {
  const game = table();
  const [lender, borrower] = game.players;
  const proposal = proposeLoan(game, borrower);
  const counter = game.counterPlayerContract('b', { contractId: proposal.contract.id, amount: 120, premiumRate: 8 });
  assert.equal(counter.success, true, counter.error);
  setViewer(game, lender, borrower);
  state.playerContractOffer = game.pendingPlayerContract;
  assert.equal(state.playerContractOffer.toPlayerName, undefined);
  assert.equal(headline('needs-you'), 'LOAN FROM BORROWER');
});

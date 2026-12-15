let passed = 0;
const pending = [];
export function check(name, fn) {
  const out = fn();
  if (out && typeof out.then === 'function') {
    pending.push(out.then(() => {
      passed += 1;
      console.log(`ok - ${name}`);
    }));
    return;
  }
  passed += 1;
  console.log(`ok - ${name}`);
}

const CHOICES = [{ id: 'low-tax' }, { id: 'public-works' }, { id: 'bank-first' }];

const TILES = { 5: { index: 5, price: 200 }, 6: { index: 6, price: 100 }, 7: { index: 7, price: 400 } };
const price = index => TILES[index];

function fakeGame(over = {}) {
  return {
    settings: { rulesProfile: 'advanced', playerFinance: true },
    players: [],
    globalEvent: null,
    pendingTrade: null,
    pendingPlayerContract: null,
    getCurrentPlayer: () => over.current || null,
    getPlayerById: id => (over.players || []).find(p => p.id === id) || null,
    ...over
  };
}

function fakeRoom(log) {
  return {
    roomCode: 'TEST',
    game: {
      settings: { rulesProfile: 'advanced', playerFinance: true },
      roundNumber: 3,
      getTile: price,
    getPlayerById: id => (id === 'lender' ? { bankrupt: false, disconnected: false, cash: 1000 } : null),
      getCurrentPlayer: () => ({ id: 'b1', isBot: true }),
      getBotCandidates: () => []
    },
    runBotAction: (id, fn) => {
      const result = fn({ id });
      log.push(result && result.name);
      return result;
    },
    voteGlobalEvent: (actor, policyId) => ({ name: 'vote:' + policyId }),
    respondToTrade: (actor, payload) => ({ name: 'respondTrade:' + payload.accept }),
    respondPlayerContract: (actor, accept) => ({ name: 'respondContract:' + accept }),
    counterPlayerContract: () => ({ name: 'counterContract', success: true }),
    declareBankruptcy: () => ({ name: 'bankrupt' }),
    endTurn: () => ({ name: 'endTurn' }),
    rollDice: () => ({ name: 'roll' }),
    proposeTrade: () => ({ name: 'propose', success: true }),
    cancelTrade: () => ({ name: 'cancel', success: true }),
    counterTrade: () => ({ name: 'counter', success: true }),
    tradeMarket: (actor, instrumentId, side, quantity) => ({ name: `market:${instrumentId}:${side}:${quantity}` }),
    placeCasinoBet: (actor, color, stake) => ({ name: `casino:${color}:${stake}` }),
    manageProperty: (actor, payload) => ({ name: `manage:${payload.action}:${payload.tileIndex}` }),
    takeBankLoan: () => ({ name: 'loan' }),
    repayBankLoan: () => ({ name: 'bank-repay', success: true }),
    payJailFine: () => ({ name: 'jail-fine', success: true }),
    useJailFree: () => ({ name: 'jail-free', success: true }),
    proposePlayerContract: () => ({ name: 'contract-propose', success: true }),
    purchaseProperty: (actor, index) => ({ name: `buy:${index}` }),
    declineProperty: (actor, index) => ({ name: `decline:${index}` })
  };
}

const advisorStub = decision => ({ chooseAction: async () => decision });
const bot1 = { id: 'b1', isBot: true, cash: 1000 };

export { CHOICES, TILES, price, fakeGame, fakeRoom, advisorStub, bot1 };

export async function finishBotChecks() {
  await Promise.all(pending);
  return passed;
}

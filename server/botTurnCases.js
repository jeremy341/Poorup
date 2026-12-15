import assert from 'assert';
import { RoomManager } from './gameLogic.js';
import { selectBotTurnTarget, classifyBotTurnPhase, sponsorshipContributionAmount, resolvePurchaseOffer, runBotTurn } from './botLogic.js';
import { DeterministicAdvisor } from './botAdvisor.js';
import { check, fakeGame, fakeRoom, advisorStub, bot1 } from './botCaseFixtures.js';

check('runBotTurn executes the classified phase against the room', async () => {
  const log = [];
  const room = fakeRoom(log);
  room.game.pendingPayment = { playerId: 'b1' };
  const result = await runBotTurn(room, bot1, advisorStub(null));
  assert.strictEqual(result.name, 'bankrupt');
});

check('table-talk candidate always advances the bot phase', async () => {
  const room = fakeRoom([]);
  room.game.getBotCandidates = () => [
    { id: 'chat:table-talk', kind: 'chat', text: 'Nice move.', score: 1 },
    { id: 'roll', kind: 'roll', score: 0 }
  ];
  room.rollDice = () => ({ name: 'rolled-after-chat', success: true });
  const result = await runBotTurn(room, bot1, advisorStub({ actionId: 'chat:table-talk' }));
  assert.equal(result.name, 'rolled-after-chat');
  assert.equal(result.botChat, 'Nice move.');
});

check('an advisor that throws falls back to the deterministic choice instead of freezing the turn', async () => {
  const room = fakeRoom([]);
  room.game.getBotCandidates = () => [{ id: 'roll', kind: 'roll', score: 0 }];
  room.rollDice = () => ({ name: 'rolled-after-advisor-error', success: true });
  const originalError = console.error;
  console.error = () => {};
  try {
    const result = await runBotTurn(room, bot1, { chooseAction: async () => { throw new Error('adapter exploded'); } });
    assert.equal(result.name, 'rolled-after-advisor-error', 'the bot still takes its turn');
  } finally {
    console.error = originalError;
  }
});

check('a stale-decision abort from the advisor is not swallowed by the fallback', async () => {
  const room = fakeRoom([]);
  room.game.getBotCandidates = () => [{ id: 'roll', kind: 'roll', score: 0 }];
  let rolled = false;
  room.rollDice = () => { rolled = true; return { name: 'rolled', success: true }; };
  const stale = Object.assign(new Error('stale'), { stale: true });
  await assert.rejects(() => runBotTurn(room, bot1, { chooseAction: async () => { throw stale; } }), error => error === stale);
  assert.equal(rolled, false, 'an abandoned decision never acts');
});

check('post-roll table-talk closes the finance window instead of stalling', async () => {
  const room = fakeRoom([]);
  room.game.hasRolled = true;
  room.game.awaitingEndTurn = true;
  room.game.getBotCandidates = () => [
    { id: 'chat:table-talk', kind: 'chat', text: 'Nice move.', score: 1 },
    { id: 'end-turn', kind: 'end-turn', score: -50 }
  ];
  const result = await runBotTurn(room, bot1, advisorStub({ actionId: 'chat:table-talk' }));
  assert.equal(result.name, 'endTurn');
  assert.equal(result.botChat, 'Nice move.');
});

check('sponsorship target selects an eligible bot contributor, then the buyer', () => {
  const buyer = { id: 'buyer', isBot: true, cash: 20 };
  const sponsor = { id: 'sponsor', isBot: true, cash: 600, bankrupt: false, disconnected: false };
  const game = fakeGame({
    current: buyer,
    players: [buyer, sponsor],
    getTile: () => ({ index: 4, price: 200 }),
    pendingSponsoredPurchase: { buyerId: 'buyer', tileIndex: 4, price: 200, contributions: [] }
  });
  assert.strictEqual(selectBotTurnTarget(game), sponsor);
  game.pendingSponsoredPurchase.contributions.push({ sponsorId: 'sponsor', amount: 180 });
  assert.strictEqual(selectBotTurnTarget(game), buyer);
});

check('sponsorship contribution keeps a deterministic cash reserve', () => {
  const sponsor = { id: 'sponsor', isBot: true, cash: 500 };
  const game = fakeGame({
    players: [sponsor, { id: 'buyer', cash: 100 }],
    getTile: () => ({ price: 400 }),
    pendingSponsoredPurchase: { buyerId: 'buyer', tileIndex: 4, price: 400, buyerCash: 20, contributions: [] }
  });
  assert.strictEqual(sponsorshipContributionAmount(game, sponsor), 300);
  game.pendingSponsoredPurchase.contributions.push({ sponsorId: 'other', amount: 100 });
  assert.strictEqual(sponsorshipContributionAmount(game, sponsor), 200);
  game.pendingSponsoredPurchase.contributions.push({ sponsorId: 'sponsor', amount: 1 });
  assert.strictEqual(sponsorshipContributionAmount(game, sponsor), 0);
});

check('contract response ownership alternates after a counter', () => {
  const bot = { id: 'b1', isBot: true, bankrupt: false, disconnected: false };
  const game = fakeGame({
    current: { id: 'human' },
    players: [bot],
    pendingPlayerContract: { fromPlayerId: 'b1', toPlayerId: 'human', counterDepth: 1 }
  });
  assert.strictEqual(selectBotTurnTarget(game).id, 'b1');
  assert.strictEqual(classifyBotTurnPhase(game, bot), 'contract');
});

check('AI advisor ranks an event vote through legal choice candidates', async () => {
  const room = fakeRoom([]);
  room.game.globalEvent = { phase: 'voting', choices: [{ id: 'low-tax', label: 'LOW TAX' }, { id: 'bank-first', label: 'BANK FIRST' }], votes: {} };
  const advisor = { supportsChoicePhases: true, chooseAction: async () => ({ actionId: 'vote:bank-first', provider: 'ai', fallback: false }) };
  const result = await runBotTurn(room, bot1, advisor);
  assert.strictEqual(result.name, 'vote:bank-first');
  assert.strictEqual(result.botDecision.provider, 'ai');
  assert.deepEqual(result.botDecision.candidateIds, ['vote:low-tax', 'vote:bank-first']);
});

check('vote aborts when the global event is replaced while the advisor thinks', async () => {
  const room = fakeRoom([]);
  const original = { id: 'event-old', phase: 'voting', choices: [{ id: 'low-tax', label: 'LOW TAX' }, { id: 'bank-first', label: 'BANK FIRST' }], votes: {} };
  room.game.globalEvent = original;
  room.game.players = [bot1];
  const advisor = { supportsChoicePhases: true, chooseAction: async () => {
    room.game.globalEvent = { ...original, id: 'event-new', votes: {} };
    return { actionId: 'vote:bank-first', provider: 'ai', fallback: false };
  } };
  const result = await runBotTurn(room, bot1, advisor);
  assert.equal(result.noEmit, true);
  assert.equal(result.botDecision.reasonCode, 'vote-event-changed');
  assert.equal(room.game.getCurrentPlayer().id, bot1.id);
  assert.equal(room.game.globalEvent.id, 'event-new');
});

check('vote aborts when event options change in place but selected option remains', async () => {
  const room = fakeRoom([]);
  room.game.globalEvent = { id: 'event-options', phase: 'voting', choices: [{ id: 'low-tax', label: 'LOW TAX' }, { id: 'bank-first', label: 'BANK FIRST' }], votes: {} };
  room.game.players = [bot1];
  const advisor = { supportsChoicePhases: true, chooseAction: async () => {
    room.game.globalEvent.choices = [{ id: 'bank-first', label: 'BANK FIRST' }, { id: 'public-works', label: 'PUBLIC WORKS' }];
    return { actionId: 'vote:bank-first', provider: 'ai', fallback: false };
  } };
  const result = await runBotTurn(room, bot1, advisor);
  assert.equal(result.noEmit, true);
  assert.equal(result.botDecision.reasonCode, 'vote-event-changed');
});

check('unchanged vote event executes the selected current option', async () => {
  const room = fakeRoom([]);
  room.game.globalEvent = { id: 'event-stable', phase: 'voting', choices: [{ id: 'low-tax', label: 'LOW TAX' }, { id: 'bank-first', label: 'BANK FIRST' }], votes: {} };
  room.game.players = [bot1];
  const advisor = { supportsChoicePhases: true, chooseAction: async () => ({ actionId: 'vote:bank-first', provider: 'ai', fallback: false }) };
  const result = await runBotTurn(room, bot1, advisor);
  assert.equal(result.name, 'vote:bank-first');
  assert.equal(result.botDecision.actionId, 'vote:bank-first');
});

function sponsorshipFixture() {
  const room = fakeRoom([]);
  const bot = { ...bot1, cash: 1000 };
  const buyer = { id: 'buyer', cash: 100, isBot: false };
  const tile = { index: 4, price: 400 };
  let contributionsExecuted = 0;
  room.game.players = [bot, buyer];
  room.game.getCurrentPlayer = () => bot;
  room.game.getPlayerById = id => id === bot.id ? bot : id === buyer.id ? buyer : null;
  room.game.getTile = index => Number(index) === tile.index ? tile : null;
  room.game.pendingSponsoredPurchase = {
    id: 'sponsorship-original', buyerId: buyer.id, tileIndex: tile.index, price: tile.price,
    buyerCash: buyer.cash, contributions: [], createdAt: 3, createdRound: room.game.roundNumber
  };
  room.game.contributeToSponsoredPurchase = (_actor, payload) => {
    contributionsExecuted += 1;
    return { name: `contributed:${payload.amount}`, success: true };
  };
  return { room, bot, buyer, tile, contributionsExecuted: () => contributionsExecuted };
}

for (const mutation of [
  ['request replacement', state => { state.room.game.pendingSponsoredPurchase = { ...state.room.game.pendingSponsoredPurchase, id: 'sponsorship-replacement' }; }],
  ['contribution terms', state => { state.room.game.pendingSponsoredPurchase.contributions.push({ sponsorId: 'other-sponsor', amount: 100 }); }],
  ['request clearing', state => { state.room.game.pendingSponsoredPurchase = null; }]
]) {
  check(`sponsorship aborts after ${mutation[0]} while bot seat remains`, async () => {
    const state = sponsorshipFixture();
    const advisor = { supportsChoicePhases: true, chooseAction: async () => {
      mutation[1](state);
      return { actionId: 'sponsorship:contribute', provider: 'ai', fallback: false };
    } };
    const result = await runBotTurn(state.room, state.bot, advisor);
    assert.equal(result.noEmit, true);
    assert.equal(result.botDecision.reasonCode, 'sponsorship-changed');
    assert.equal(state.room.game.getCurrentPlayer().id, state.bot.id);
    assert.equal(state.contributionsExecuted(), 0);
  });
}

check('unchanged sponsorship request executes the current legal contribution', async () => {
  const state = sponsorshipFixture();
  const advisor = { supportsChoicePhases: true, chooseAction: async () => ({ actionId: 'sponsorship:contribute', provider: 'ai', fallback: false }) };
  const result = await runBotTurn(state.room, state.bot, advisor);
  assert.equal(result.name, 'contributed:300');
  assert.equal(state.contributionsExecuted(), 1);
});

check('AI advisor ranks a trade response without leaving the room seam', async () => {
  const room = fakeRoom([]);
  room.game.pendingTrade = { id: 'trade-1', toPlayerId: 'b1', fromPlayerId: 'lender', giveCash: 200, requestCash: 0, givePropertyIndexes: [], requestPropertyIndexes: [] };
  const advisor = { supportsChoicePhases: true, chooseAction: async () => ({ actionId: 'trade:decline', provider: 'ai', fallback: false }) };
  const result = await runBotTurn(room, bot1, advisor);
  assert.strictEqual(result.name, 'respondTrade:false');
  assert.strictEqual(result.botDecision.actionId, 'trade:decline');
});

check('legacy supportsChoicePhases adapters still route choice phases', async () => {
  const room = fakeRoom([]);
  room.game.pendingTrade = { id: 'legacy-trade', toPlayerId: 'b1', fromPlayerId: 'lender', giveCash: 200, requestCash: 0, givePropertyIndexes: [], requestPropertyIndexes: [] };
  let called = false;
  const legacyAdvisor = {
    supportsChoicePhases: true,
    chooseAction: async context => {
      called = context.phase === 'trade';
      return { actionId: 'trade:decline', provider: 'ai', fallback: false };
    }
  };
  const result = await runBotTurn(room, bot1, legacyAdvisor);
  assert.equal(called, true);
  assert.equal(result.name, 'respondTrade:false');
});

check('NO-AI trade capability enables local choice routing', async () => {
  const room = fakeRoom([]);
  room.game.settings = { rulesProfile: 'advanced', playerFinance: true, botBrain: 'no-ai', botDifficulty: 'table' };
  room.game.pendingTrade = { id: 'local-trade', toPlayerId: 'b1', fromPlayerId: 'lender', giveCash: 250, requestCash: 0, givePropertyIndexes: [], requestPropertyIndexes: [7], counterDepth: 0 };
  const result = await runBotTurn(room, { ...bot1, properties: [7] }, new DeterministicAdvisor());
  // A near-miss offer is answered with a premium counter, not a flat decline.
  assert.equal(result.name, 'counter');
  assert.equal(result.botDecision.phase, 'trade');
  assert.equal(result.botDecision.provider, 'deterministic');
});

check('NO-AI contract capability uses the same-phase candidate set', async () => {
  const room = fakeRoom([]);
  room.game.settings = { rulesProfile: 'advanced', playerFinance: true, botBrain: 'no-ai' };
  room.game.pendingPlayerContract = { rulesVersion: 2, id: 'local-contract', toPlayerId: 'b1', fromPlayerId: 'lender', kind: 'loan', amount: 100, premiumRate: 0, durationRounds: 3, totalDue: 100, counterDepth: 0 };
  const result = await runBotTurn(room, { ...bot1, cash: 1000 }, new DeterministicAdvisor());
  assert.deepEqual(result.botDecision.candidateIds, ['contract:accept', 'contract:counter', 'contract:decline']);
  assert.equal(result.botDecision.phase, 'contract');
  assert.equal(result.botDecision.actionId, 'contract:accept');
});

check('NO-AI payment capability routes the selected rescue candidate', async () => {
  const room = fakeRoom([]);
  room.game.settings = { rulesProfile: 'advanced', playerFinance: true, botBrain: 'no-ai' };
  room.game.pendingPayment = { playerId: 'b1', amountRemaining: 100 };
  const result = await runBotTurn(room, bot1, new DeterministicAdvisor());
  assert.equal(result.name, 'bankrupt');
  assert.deepEqual(result.botDecision.candidateIds, ['debt:bankruptcy']);
  assert.equal(result.botDecision.actionId, 'debt:bankruptcy');
});

check('NO-AI vote and sponsorship remain on fixed executors', async () => {
  const voterRoom = fakeRoom([]);
  voterRoom.game.settings = { botBrain: 'no-ai' };
  voterRoom.game.globalEvent = { phase: 'voting', choices: [{ id: 'low-tax' }, { id: 'public-works' }], votes: {} };
  const vote = await runBotTurn(voterRoom, bot1, new DeterministicAdvisor());
  assert.equal(vote.name, 'vote:low-tax');
  assert.deepEqual(vote.botDecision.candidateIds, []);

  const sponsorRoom = fakeRoom([]);
  sponsorRoom.game.settings = { rulesProfile: 'advanced', playerFinance: true, botBrain: 'no-ai' };
  sponsorRoom.game.players = [bot1];
  sponsorRoom.game.pendingSponsoredPurchase = { buyerId: 'buyer', tileIndex: 1, price: 100, buyerCash: 0, contributions: [] };
  sponsorRoom.game.contributeToSponsoredPurchase = () => ({ name: 'contributed', success: true });
  const sponsorship = await runBotTurn(sponsorRoom, bot1, new DeterministicAdvisor());
  assert.equal(sponsorship.name, 'contributed');
  assert.deepEqual(sponsorship.botDecision.candidateIds, []);
});

check('local NO-AI payment skips AI-only table brain construction', async () => {
  const room = fakeRoom([]);
  room.game.settings = { rulesProfile: 'advanced', playerFinance: true, botBrain: 'no-ai' };
  room.game.pendingPayment = { playerId: 'b1', amountRemaining: 100 };
  room.game.players = [];
  room.game.tiles = [{ index: 1, type: 'property', group: 'Brown', ownerId: 'b1', price: 60, rent: 10, houseCount: 0 }];
  room.game.getTile = index => room.game.tiles.find(tile => tile.index === index) || null;
  Object.defineProperty(room.game, 'getGroupTiles', {
    get() { throw new Error('AI-only table brain must not be constructed for local phases'); }
  });
  const result = await runBotTurn(room, bot1, new DeterministicAdvisor());
  assert.ok(result && typeof result === 'object');
  assert.equal(result.botDecision.phase, 'payment');
});

check('AI advisor abandons a trade decision when the offer changes mid-thought', async () => {
  const room = fakeRoom([]);
  room.game.pendingTrade = { id: 'trade-old', toPlayerId: 'b1', fromPlayerId: 'lender', giveCash: 200, requestCash: 0, givePropertyIndexes: [], requestPropertyIndexes: [] };
  const advisor = { supportsChoicePhases: true, chooseAction: async () => {
    room.game.pendingTrade = { id: 'trade-new', toPlayerId: 'b1', fromPlayerId: 'other', giveCash: 1, requestCash: 0, givePropertyIndexes: [], requestPropertyIndexes: [] };
    return { actionId: 'trade:accept', provider: 'ai', fallback: false };
  } };
  const result = await runBotTurn(room, bot1, advisor);
  assert.equal(result.noEmit, true);
  assert.equal(result.botDecision.reasonCode, 'offer-changed');
  assert.equal(room.game.pendingTrade.id, 'trade-new');
});

check('a trade reply cannot be carried into a rematch with the same seats and offer', async () => {
  const calls = [];
  const room = fakeRoom(calls);
  room.game.startedAt = 10;
  room.game.pendingTrade = { id: 'same-trade', toPlayerId: 'b1', fromPlayerId: 'lender', giveCash: 200, requestCash: 0 };
  const advisor = {
    supportsChoicePhases: true,
    async chooseAction() {
      await Promise.resolve();
      room.game.startedAt = 11;
      return { actionId: 'trade:accept', provider: 'fixture', fallback: false };
    },
  };
  const result = await runBotTurn(room, bot1, advisor);
  assert.equal(result.noEmit, true);
  assert.equal(result.botDecision.reasonCode, 'game-changed');
  assert.equal(result.botDecision.actionId, null);
  assert.deepEqual(calls, [], 'no action reaches the room after the generation changed');
});

check('choice revalidation rejects same-id trade moved to another responding seat', async () => {
  const room = fakeRoom([]);
  room.game.pendingTrade = { id: 'trade-same-id', toPlayerId: 'b1', fromPlayerId: 'lender', giveCash: 200, requestCash: 0, givePropertyIndexes: [], requestPropertyIndexes: [] };
  const advisor = {
    supportsChoicePhases: true,
    chooseAction: async () => {
      room.game.pendingTrade.toPlayerId = 'another-seat';
      return { actionId: 'trade:accept', provider: 'ai', fallback: false };
    }
  };
  const result = await runBotTurn(room, bot1, advisor);
  assert.equal(result.noEmit, true);
  assert.equal(result.botDecision.reasonCode, 'offer-changed');
});

check('choice revalidation rejects same-id contract counter reassigned to another responder', async () => {
  const room = fakeRoom([]);
  room.game.pendingPlayerContract = { rulesVersion: 2, id: 'contract-same-id', toPlayerId: 'b1', fromPlayerId: 'lender', kind: 'loan', amount: 200, premiumRate: 30, durationRounds: 3, counterDepth: 0 };
  const advisor = {
    supportsChoicePhases: true,
    chooseAction: async () => {
      room.game.pendingPlayerContract.counterDepth = 1;
      return { actionId: 'contract:accept', provider: 'ai', fallback: false };
    }
  };
  const result = await runBotTurn(room, bot1, advisor);
  assert.equal(result.noEmit, true);
  assert.equal(result.botDecision.reasonCode, 'offer-changed');
});

check('AI advisor can counter a close trade with a bounded premium', async () => {
  const room = fakeRoom([]);
  room.game.pendingTrade = { id: 'trade-2', toPlayerId: 'b1', fromPlayerId: 'lender', giveCash: 100, requestCash: 20, givePropertyIndexes: [5], requestPropertyIndexes: [], counterDepth: 0 };
  const advisor = { supportsChoicePhases: true, chooseAction: async context => {
    assert.deepEqual(context.candidates.map(candidate => candidate.id), ['trade:accept', 'trade:counter', 'trade:decline']);
    assert.equal(context.candidates[1].offer.requestCash, 110);
    return { actionId: 'trade:counter', provider: 'ai', fallback: false };
  } };
  const result = await runBotTurn(room, bot1, advisor);
  assert.strictEqual(result.name, 'counter');
  assert.strictEqual(result.botDecision.actionId, 'trade:counter');
});

check('AI advisor can counter a player contract with safer terms', async () => {
  const room = fakeRoom([]);
  room.game.pendingPlayerContract = { rulesVersion: 2, id: 'contract-2', toPlayerId: 'b1', fromPlayerId: 'lender', kind: 'loan', amount: 200, premiumRate: 30, durationRounds: 3, collateralTileIndex: null };
  const funded = { ...bot1, cash: 1000 };
  const advisor = { supportsChoicePhases: true, chooseAction: async context => {
    // A 30% loan is outside the borrower gate, so 'accept' is not an option at all;
    // the counter asks for the interest-free, longer-term loan the bot would sign.
    assert.deepEqual(context.candidates.map(candidate => candidate.id), ['contract:counter', 'contract:decline']);
    assert.equal(context.candidates[0].offer.premiumRate, 0);
    assert.equal(context.candidates[0].offer.durationRounds, 4);
    return { actionId: 'contract:counter', provider: 'ai', fallback: false };
  } };
  const result = await runBotTurn(room, funded, advisor);
  assert.strictEqual(result.name, 'counterContract');
  assert.strictEqual(result.botDecision.actionId, 'contract:counter');
});

check('AI advisor abandons a contract decision when the offer changes mid-thought', async () => {
  const room = fakeRoom([]);
  room.game.pendingPlayerContract = { rulesVersion: 2, id: 'contract-old', toPlayerId: 'b1', fromPlayerId: 'lender', kind: 'loan', amount: 200, premiumRate: 30, durationRounds: 3, collateralTileIndex: null };
  const advisor = { supportsChoicePhases: true, chooseAction: async () => {
    room.game.pendingPlayerContract = { rulesVersion: 2, id: 'contract-new', toPlayerId: 'b1', fromPlayerId: 'other', kind: 'loan', amount: 1, premiumRate: 0, durationRounds: 1, collateralTileIndex: null };
    return { actionId: 'contract:accept', provider: 'ai', fallback: false };
  } };
  const result = await runBotTurn(room, bot1, advisor);
  assert.equal(result.noEmit, true);
  assert.equal(result.botDecision.reasonCode, 'offer-changed');
  assert.equal(room.game.pendingPlayerContract.id, 'contract-new');
});

check('AI advisor can choose a legal debt rescue path', async () => {
  const room = fakeRoom([]);
  room.game.pendingPayment = { playerId: 'b1', amountRemaining: 220 };
  room.game.tiles = [];
  room.game.currentPlayerId = 'b1';
  room.game.getBankLoanOffer = () => ({ available: true, totalDue: 450, principal: 300 });
  const advisor = { supportsChoicePhases: true, chooseAction: async context => {
    assert.deepEqual(context.candidates.map(candidate => candidate.id), ['debt:loan', 'debt:bankruptcy']);
    return { actionId: 'debt:loan', provider: 'ai', fallback: false };
  } };
  const result = await runBotTurn(room, bot1, advisor);
  assert.strictEqual(result.name, 'loan');
  assert.strictEqual(result.botDecision.actionId, 'debt:loan');
});

check('payment choice aborts after obligation clears while advisor is thinking', async () => {
  const log = [];
  const room = fakeRoom(log);
  room.game.players = [bot1];
  room.game.pendingPayment = { playerId: bot1.id, creditorId: 'h1', amountRemaining: 500, reason: 'rent' };
  room.game.currentPlayerId = bot1.id;
  room.game.getBankLoanOffer = () => ({ available: false });
  let bankruptcies = 0;
  room.declareBankruptcy = () => { bankruptcies += 1; return { name: 'bankrupt' }; };
  const advisor = {
    supportsChoicePhases: true,
    chooseAction: async () => {
      room.game.pendingPayment = null;
      return { actionId: 'debt:bankruptcy', provider: 'ai', fallback: false };
    }
  };

  const result = await runBotTurn(room, bot1, advisor);
  assert.equal(result.noEmit, true);
  assert.equal(result.botDecision.reasonCode, 'payment-changed');
  assert.equal(bankruptcies, 0);
  assert.deepEqual(log, []);
});

check('payment choice aborts after obligation identity changes while seat remains', async () => {
  const log = [];
  const room = fakeRoom(log);
  room.game.players = [bot1];
  room.game.pendingPayment = { playerId: bot1.id, creditorId: 'h1', amountRemaining: 500, reason: 'rent' };
  room.game.currentPlayerId = bot1.id;
  room.game.getBankLoanOffer = () => ({ available: false });
  let bankruptcies = 0;
  room.declareBankruptcy = () => { bankruptcies += 1; return { name: 'bankrupt' }; };
  const advisor = {
    supportsChoicePhases: true,
    chooseAction: async () => {
      room.game.pendingPayment = { playerId: bot1.id, creditorId: 'h2', amountRemaining: 450, reason: 'contract' };
      return { actionId: 'debt:bankruptcy', provider: 'ai', fallback: false };
    }
  };

  const result = await runBotTurn(room, bot1, advisor);
  assert.equal(result.noEmit, true);
  assert.equal(result.botDecision.reasonCode, 'payment-changed');
  assert.equal(bankruptcies, 0);
  assert.deepEqual(log, []);
});

check('unchanged payment obligation executes the selected legal rescue', async () => {
  const log = [];
  const room = fakeRoom(log);
  room.game.players = [bot1];
  const obligation = { playerId: bot1.id, creditorId: 'h1', amountRemaining: 220, reason: 'rent' };
  room.game.pendingPayment = obligation;
  room.game.currentPlayerId = bot1.id;
  room.game.getBankLoanOffer = () => ({ available: true, totalDue: 450, principal: 300 });
  const advisor = {
    supportsChoicePhases: true,
    chooseAction: async () => ({ actionId: 'debt:loan', provider: 'ai', fallback: false })
  };

  const result = await runBotTurn(room, bot1, advisor);
  assert.equal(result.name, 'loan');
  assert.equal(result.botDecision.actionId, 'debt:loan');
  assert.strictEqual(room.game.pendingPayment, obligation);
  assert.deepEqual(log, ['loan']);
});

check('payment phase sells a legal building before declaring bankruptcy', async () => {
  const log = [];
  const room = fakeRoom(log);
  const bot = { ...bot1, properties: [5], cash: 0 };
  const tile = { index: 5, houseCount: 1, rent: 50 };
  room.game.pendingPayment = { playerId: bot.id, amountRemaining: 80 };
  room.game.getTile = () => tile;
  room.game.canSellFromTile = () => true;
  room.game.getPropertyHouseCost = () => 100;
  room.game.buildingSaleMultiplier = () => 0.5;
  const result = await runBotTurn(room, bot, advisorStub(null));
  assert.strictEqual(result.name, 'manage:sell-house:5');
  assert.strictEqual(result.botDecision.actionId, 'sell:5');
  assert.strictEqual(result.botDecision.fallbackReason, 'debt-liquidation');
});

check('bot deal proposals are capped before the bot rolls', () => {
  const manager = new RoomManager();
  const room = manager.createRoom({
    socketId: 'deal-cap-host',
    clientId: 'deal-cap-host',
    nickname: 'DEAL CAP HOST',
    rulesProfile: 'advanced',
    color: '#d74438',
    isBot: true
  });
  room.setRoomSetting('startingCash', 500);
  room.setRoomSetting('bots', 2);
  assert.equal(room.startGame().success, true);
  const lender = room.game.getCurrentPlayer();
  const receiver = room.game.players.find(player => player.id !== lender.id);
  // Bots refuse priced loans, so the deal on offer is an equity leg on a deed the receiver owns.
  room.game.tiles[1].ownerId = receiver.id;
  receiver.properties.push(1);
  const [candidate] = room.game.botContractCandidates(lender);
  assert.ok(candidate, 'the setup should expose one legal contract candidate');
  const proposed = room.runBotAction(lender.id, actor => room.proposePlayerContract(actor, candidate.offer));
  assert.equal(proposed.success, true);
  const declined = room.runBotAction(receiver.id, actor => room.respondPlayerContract(actor, false, null, proposed.contract.id));
  assert.equal(declined.success, true);
  assert.deepEqual(room.game.botContractCandidates(lender), [], 'a bot must roll after its one deal window');
});

check('AI fallback can declare bankruptcy when no legal rescue remains', async () => {
  const log = [];
  const room = fakeRoom(log);
  room.game.players = [bot1];
  room.game.pendingPayment = { playerId: bot1.id, amountRemaining: 500 };
  room.game.currentPlayerId = bot1.id;
  room.game.getBankLoanOffer = () => ({ available: false });
  const advisor = {
    supportsChoicePhases: true,
    chooseAction: async context => {
      assert.deepEqual(context.candidates.map(candidate => candidate.id), ['debt:bankruptcy']);
      return { actionId: 'debt:bankruptcy', provider: 'deterministic', effectiveBrain: 'no-ai', fallback: true, fallbackReason: 'quota-exhausted' };
    }
  };
  const result = await runBotTurn(room, bot1, advisor);
  assert.strictEqual(result.name, 'bankrupt');
  assert.strictEqual(result.botDecision.actionId, 'debt:bankruptcy');
  assert.strictEqual(result.botDecision.effectiveBrain, 'no-ai');
});

check('runBotTurn resolves post-roll purchase offers at most twice', async () => {
  const log = [];
  const room = fakeRoom(log);
  room.game.hasRolled = true;
  room.game.pendingPurchaseOffer = { playerId: 'b1', tileIndex: 5 };
  room.game.getBotCandidates = () => [{ id: 'purchase:5', kind: 'purchase', tileIndex: 5, score: 26 }];
  const result = await runBotTurn(room, bot1, advisorStub(null));
  assert.strictEqual(result.name, 'buy:5');
});

check('post-roll bot pass exposes finance actions and an explicit end turn', () => {
  const room = fakeRoom([]);
  room.game.hasRolled = true;
  room.game.awaitingEndTurn = true;
  room.game.getBotCandidates = () => [
    { id: 'market:ACME', kind: 'market', instrumentId: 'ACME', side: 'sell', quantity: 1, score: 15 },
    { id: 'end-turn', kind: 'end-turn', score: -50 }
  ];
  assert.strictEqual(classifyBotTurnPhase(room.game, bot1), 'post-roll');
});

check('post-roll trade proposals do not attempt a second dice roll', async () => {
  const log = [];
  const room = fakeRoom(log);
  room.game.hasRolled = true;
  room.game.getBotCandidates = () => [{ id: 'trade:human', kind: 'trade', toPlayerId: 'human', score: 10 }];
  let rolls = 0;
  room.proposeTrade = () => ({ name: 'propose', success: true });
  room.rollDice = () => { rolls += 1; return { name: 'rolled', success: true }; };
  const result = await runBotTurn(room, bot1, advisorStub({ actionId: 'trade:human' }));
  assert.strictEqual(result.name, 'propose');
  assert.strictEqual(rolls, 0);
});

check('bot cancellation sends the exact pending trade id', async () => {
  const room = fakeRoom([]);
  room.game.hasRolled = true;
  room.game.awaitingEndTurn = true;
  room.game.getBotCandidates = () => [{ id: 'cancel-trade:t1', kind: 'cancel-trade', tradeId: 't1', score: 4 }];
  room.game.pendingTrade = { id: 't1', fromPlayerId: bot1.id, toPlayerId: 'human' };
  let canceledWith = null;
  room.cancelTrade = (_actor, payload) => { canceledWith = payload.tradeId; return { success: true, canceled: true }; };
  const result = await runBotTurn(room, bot1, advisorStub({ actionId: 'cancel-trade:t1' }));
  assert.equal(result.success, true);
  assert.equal(canceledWith, 't1');
});

check('stale bot cancellation does not revoke a replacement trade', async () => {
  const room = fakeRoom([]);
  room.game.hasRolled = true;
  room.game.awaitingEndTurn = true;
  room.game.pendingTrade = { id: 't-old', fromPlayerId: bot1.id, toPlayerId: 'human', createdRound: 1, counterDepth: 0 };
  room.game.getPlayerById = id => id === 'human' ? { id, bankrupt: false, disconnected: false } : null;
  room.game.getBotCandidates = () => [{
    id: `cancel-trade:${room.game.pendingTrade.id}`,
    kind: 'cancel-trade',
    tradeId: room.game.pendingTrade.id,
    score: 4
  }];
  let cancelCalls = 0;
  room.cancelTrade = () => { cancelCalls += 1; return { success: true, canceled: true }; };
  const advisor = {
    chooseAction: async () => {
      room.game.pendingTrade = { id: 't-new', fromPlayerId: bot1.id, toPlayerId: 'human', createdRound: 1, counterDepth: 0 };
      return { actionId: 'cancel-trade:t-old', provider: 'ai', fallback: false };
    }
  };
  const result = await runBotTurn(room, bot1, advisor);
  assert.equal(result.noEmit, true);
  assert.equal(room.game.pendingTrade.id, 't-new');
  assert.equal(cancelCalls, 0);
});

check('runBotTurn runs advisor candidates through the action map', async () => {
  const log = [];
  const room = fakeRoom(log);
  room.game.hasRolled = false;
  room.game.getBotCandidates = () => [{ id: 'c1', kind: 'market', instrumentId: 'ACME', side: 'buy', quantity: 2 }];
  const result = await runBotTurn(room, bot1, advisorStub({ actionId: 'c1' }));
  assert.strictEqual(result.name, 'market:ACME:buy:2');
});

check('runBotTurn remaps only candidates that remain live after advisor await', async () => {
  const room = fakeRoom([]);
  let candidateRead = 0;
  room.game.getBotCandidates = () => {
    candidateRead += 1;
    return candidateRead === 1
      ? [{ id: 'market:stale', kind: 'market', instrumentId: 'ACME', side: 'buy', quantity: 2 }]
      : [{ id: 'market:fresh', kind: 'market', instrumentId: 'ACME', side: 'buy', quantity: 5 }];
  };
  const result = await runBotTurn(room, bot1, advisorStub({ actionId: 'market:stale', provider: 'ai', fallback: false }));
  assert.equal(candidateRead, 2);
  assert.equal(result.name, 'market:ACME:buy:5');
  assert.equal(result.botDecision.reasonCode, 'stale-candidate');
  assert.equal(result.botDecision.fallbackReason, 'stale-candidate');
});

check('runBotTurn keeps evaluation-only shadow data outside persisted botDecision', async () => {
  const room = fakeRoom([]);
  room.game.getBotCandidates = () => [{ id: 'roll', kind: 'roll' }];
  const evaluationTrace = { actionKind: 'roll', deterministicActionKind: 'roll', agreement: true, phase: 'pre-roll' };
  const result = await runBotTurn(room, bot1, advisorStub({ actionId: 'roll', shadowEvaluation: evaluationTrace }));
  assert.equal(result.name, 'roll');
  assert.equal(result.botDecision.shadowEvaluation, undefined);
  assert.deepEqual(result.evaluationTrace, evaluationTrace);
});

check('runBotTurn forwards brain settings and returns replay metadata', async () => {
  const room = fakeRoom([]);
  let received = null;
  room.game.settings = { rulesProfile: 'advanced', playerFinance: true, botBrain: 'no-ai', botDifficulty: 'expert' };
  room.game.getBotCandidates = () => [{ id: 'c1', kind: 'market', instrumentId: 'ACME', side: 'buy', quantity: 1 }];
  const advisor = { chooseAction: async context => { received = context; return { actionId: 'c1' }; } };
  const result = await runBotTurn(room, bot1, advisor);
  assert.equal(received.botBrain, 'no-ai');
  assert.equal(received.botDifficulty, 'expert');
  assert.equal(result.botDecision.provider, 'deterministic');
  assert.equal(result.botDecision.fallback, true);
  assert.deepEqual(result.botDecision.candidateIds, ['c1']);
});

check('runBotTurn aborts when the seat changed while the advisor thought', async () => {
  const log = [];
  const room = fakeRoom(log);
  room.game.getCurrentPlayer = () => ({ id: 'someone-else', isBot: true });
  const result = await runBotTurn(room, bot1, advisorStub({ actionId: 'x' }));
  assert.strictEqual(result.noEmit, true);
});

check('runBotTurn aborts when the bot is eliminated while the advisor thinks', async () => {
  const log = [];
  const room = fakeRoom(log);
  const bot = { ...bot1 };
  const advisor = { chooseAction: async () => {
    bot.bankrupt = true;
    return { actionId: 'roll' };
  } };
  const result = await runBotTurn(room, bot, advisor);
  assert.strictEqual(result.noEmit, true);
  assert.strictEqual(result.botDecision.reasonCode, 'seat-changed');
});

check('runBotTurn trade candidate rolls after a successful proposal', async () => {
  const log = [];
  const room = fakeRoom(log);
  room.game.getBotCandidates = () => [{ id: 'c1', kind: 'trade' }];
  room.proposeTrade = () => ({ name: 'propose', success: true });
  room.rollDice = () => ({ name: 'rolled', success: true });
  const result = await runBotTurn(room, bot1, advisorStub({ actionId: 'c1' }));
  assert.strictEqual(result.name, 'rolled');
});

check('runBotTurn falls back to a legal roll after a rejected parity action', async () => {
  const room = fakeRoom([]);
  room.game.getBotCandidates = () => [{ id: 'bank-repay:1', kind: 'bank-repay', amount: 100, remaining: 100, loanCount: 1 }];
  room.repayBankLoan = () => ({ success: false, error: 'loan changed' });
  room.rollDice = () => ({ name: 'fallback-roll', success: true });
  const result = await runBotTurn(room, bot1, advisorStub(null));
  assert.strictEqual(result.name, 'fallback-roll');
  assert.strictEqual(result.botDecision.actionId, 'roll');
  assert.strictEqual(result.botDecision.fallbackReason, 'candidate-rejected');
});

check('resolvePurchaseOffer applies one offer or passes through', () => {
  const log = [];
  const room = fakeRoom(log);
  assert.strictEqual(resolvePurchaseOffer(room, bot1, null), null);
  assert.strictEqual(resolvePurchaseOffer(room, bot1, { name: 'plain' }).name, 'plain');
  const bought = resolvePurchaseOffer(room, bot1, { purchaseOffer: { tileIndex: 5 } });
  assert.strictEqual(bought.name, 'buy:5');
  const declined = resolvePurchaseOffer(room, { ...bot1, cash: 100 }, { purchaseOffer: { tileIndex: 5 } });
  assert.strictEqual(declined.name, 'decline:5');
});

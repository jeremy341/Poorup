import fs from 'node:fs';
import assert from 'assert';
import { selectGlobalEventPolicy, globalEventPolicyUtility, tradeLegValue, shouldAcceptTrade, shouldAcceptPlayerContract, selectBotTurnTarget, botMayStillAct, classifyBotTurnPhase, candidateAction, auctionBidDecision, AUCTION_BID_STEP, AUCTION_BID_INCREMENTS, decideBotAuction, getBotChoiceCandidates, isAuctionBotParticipant, shouldBuyProperty, CANDIDATE_RUNNERS } from './botLogic.js';
import { auctionRaiseOptions, defaultAuctionRaise, isAuctionRaise, AUCTION_BID_STEP as POLICY_AUCTION_BID_STEP } from './botAuctionPolicy.js';
import { check, CHOICES, price, fakeGame } from './botCaseFixtures.js';

check('auction selector preserves NO-AI baseline bid and wait decisions', async () => {
  const bot = { id: 'auction-bot', cash: 300 };
  const bid = await decideBotAuction({ auction: { highestBid: 0 }, bot, startingCash: 500 });
  const pass = await decideBotAuction({ auction: { highestBid: 400 }, bot, startingCash: 500 });
  assert.equal(bid.actionId, 'auction:bid');
  assert.equal(pass.actionId, 'auction:wait');
  assert.equal(bid.minimum, 1, 'the smallest opening bid is the +1 button');
  assert.equal(bid.amount, 20, 'the planner opens with the standard +20 raise');
});

check('auction selector accepts only legal AI overrides and retains minimum bid', async () => {
  const bot = { id: 'auction-bot', cash: 500 };
  const advisor = { supportsChoicePhases: true, chooseAction: async () => ({ actionId: 'auction:wait' }) };
  const legal = await decideBotAuction({ auction: { highestBid: 5 }, bot, startingCash: 500, advisor, context: {} });
  assert.equal(legal.actionId, 'auction:wait');
  assert.equal(legal.minimum, 6);
  const invalid = await decideBotAuction({ auction: { highestBid: 5 }, bot, startingCash: 500, advisor: { ...advisor, chooseAction: async () => ({ actionId: 'auction:invent' }) }, context: {} });
  assert.equal(invalid.actionId, 'auction:bid');
});

check('auction AI can choose a whole-dollar bid inside the server-issued utility range', async () => {
  const bot = { id: 'parameterized-auction-bot', cash: 2000 };
  let issuedBid = null;
  const advisor = {
    supportsChoicePhases: true,
    chooseAction: async ({ candidates }) => {
      issuedBid = candidates.find(candidate => candidate.id === 'auction:bid');
      return { actionId: 'auction:bid', parameters: { amount: 950 }, provider: 'ai', fallback: false };
    }
  };
  const choice = await decideBotAuction({ auction: { highestBid: 100 }, bot, startingCash: 1000, advisor });
  assert.equal(issuedBid.kind, 'auction-bid');
  // The ceiling is cash less the $120 reserve, so a $2000 bot may bid up to $1880.
  assert.deepEqual(issuedBid.parameterRanges.amount, { type: 'integer', minimum: 101, maximum: 1880 });
  assert.deepEqual(issuedBid.amountOptions, [101, 120, 200], 'the issued options are the +1, +20 and +100 buttons');
  assert.equal(choice.minimum, 101, 'the next legal minimum remains visible to the server');
  assert.equal(choice.amount, 120, 'a bid that is not one of the three buttons falls back to the standard raise');
  const outOfRange = await decideBotAuction({
    auction: { highestBid: 100 }, bot, startingCash: 1000,
    advisor: { ...advisor, chooseAction: async () => ({ actionId: 'auction:bid', parameters: { amount: 2001 }, provider: 'ai', fallback: false }) }
  });
  assert.equal(outOfRange.amount, 120, 'unvalidated parameters fall back to the standard raise');
  const hundred = await decideBotAuction({
    auction: { highestBid: 100 }, bot, startingCash: 1000,
    advisor: { ...advisor, chooseAction: async () => ({ actionId: 'auction:bid', parameters: { amount: 200 }, provider: 'ai', fallback: false }) }
  });
  assert.equal(hundred.amount, 200, 'the +100 button is a legal bot raise');
  const one = await decideBotAuction({
    auction: { highestBid: 100 }, bot, startingCash: 1000,
    advisor: { ...advisor, chooseAction: async () => ({ actionId: 'auction:bid', parameters: { amount: 101 }, provider: 'ai', fallback: false }) }
  });
  assert.equal(one.amount, 101, 'the +1 button is a legal bot raise');
});

check('auction shadow comparison stays out of persisted decision and reaches evaluation result', async () => {
  const evaluationTrace = { actionKind: 'auction', deterministicActionKind: 'auction', phase: 'auction' };
  const choice = await decideBotAuction({
    auction: { highestBid: 0 },
    bot: { id: 'auction-bot-shadow', cash: 1000 },
    startingCash: 1000,
    advisor: { supportsChoicePhases: true, chooseAction: async () => ({ actionId: 'auction:bid', shadowEvaluation: evaluationTrace }) }
  });
  assert.equal(choice.decision.shadowEvaluation, undefined);
  assert.deepEqual(choice.evaluationTrace, evaluationTrace);
});

check('event preferences keep the first equal-scoring option and return the original choice', () => {
  const unknown = { id: 'legacy-event', choices: [{ id: 'A', label: 'first' }, { id: 'B', label: 'second' }] };
  const bot = { id: 'legacy-bot', cash: 1000, properties: [] };
  const game = { settings: { botDifficulty: 'house' }, tiles: [] };
  assert.equal(globalEventPolicyUtility(unknown, unknown.choices[0], game, bot), 0);
  assert.equal(globalEventPolicyUtility(unknown, unknown.choices[1], game, bot), 0);
  assert.equal(selectGlobalEventPolicy(unknown, game, bot), unknown.choices[0]);
  const favored = { id: 'low-tax', label: 'legacy default' };
  unknown.choices.push(favored);
  assert.equal(selectGlobalEventPolicy(unknown, game, bot), favored);
  assert.equal(selectGlobalEventPolicy(unknown), favored);
});

check('event vote uses one policy preference independent of legacy archetypes', () => {
  assert.strictEqual(selectGlobalEventPolicy({ choices: CHOICES }).id, 'low-tax');
  assert.strictEqual(selectGlobalEventPolicy({ choices: [{ id: 'z' }, { id: 'a' }] }).id, 'z');
  assert.strictEqual(selectGlobalEventPolicy({ choices: [] }), null);
  assert.strictEqual(selectGlobalEventPolicy(undefined), null);
});

check('city-election votes compare tax, rent, building, and liquidity outcomes', () => {
  const tiles = [
    { index: 1, type: 'property', group: 'Brown', ownerId: 'bot', price: 60, rent: 10, houseCount: 0, mortgaged: false },
    { index: 3, type: 'property', group: 'Brown', ownerId: 'bot', price: 60, rent: 10, houseCount: 0, mortgaged: false },
    { index: 4, type: 'tax', amount: 200, ownerId: null }
  ];
  const game = {
    settings: { botDifficulty: 'expert', startingCash: 1500, bankLoans: true },
    tiles,
    getTile: index => tiles.find(tile => tile.index === index) || null,
    getGroupTiles: group => tiles.filter(tile => tile.group === group),
    getPropertyHouseCost: () => 50,
    calculateRent: tile => tile.rent,
    getBankLoanOffer: () => ({ available: false })
  };
  const event = { id: 'city-election', choices: CHOICES };
  assert.equal(selectGlobalEventPolicy(event, game, { id: 'bot', cash: 1000, properties: [1, 3] }).id, 'public-works');
  const taxOnlyGame = { ...game, tiles: [tiles[2]], getGroupTiles: () => [] };
  assert.equal(selectGlobalEventPolicy(event, taxOnlyGame, { id: 'bot', cash: 0, properties: [] }).id, 'low-tax');
});

check('house-level event votes weigh immediate outcomes, not a one-turn horizon floor', () => {
  const tiles = [{ index: 4, type: 'tax', amount: 200, ownerId: null }];
  const gameAt = botDifficulty => ({
    settings: { botDifficulty, startingCash: 1500, bankLoans: true },
    tiles,
    getTile: index => tiles.find(tile => tile.index === index) || null,
    getGroupTiles: () => [],
    getPropertyHouseCost: () => 50,
    calculateRent: tile => tile.rent,
    getBankLoanOffer: () => ({ available: false })
  });
  const bot = { id: 'bot', cash: 1000, properties: [] };
  const event = { id: 'city-election', choices: CHOICES };
  assert.equal(globalEventPolicyUtility(event, { id: 'low-tax' }, gameAt('house'), bot), 0, 'house sees no future tax landings');
  assert.ok(globalEventPolicyUtility(event, { id: 'low-tax' }, gameAt('table'), bot) > 0, 'table still weighs one turn of tax exposure');
});

check('trade acceptance uses one context-independent financial threshold', () => {
  const trade = { giveCash: 300, givePropertyIndexes: [5], requestCash: 50, requestPropertyIndexes: [7] };
  assert.strictEqual(shouldAcceptTrade(trade, price), true);
  const even = { giveCash: 400, givePropertyIndexes: [], requestCash: 400, requestPropertyIndexes: [] };
  assert.strictEqual(shouldAcceptTrade(even, price), true);
  const edge = { giveCash: 320, givePropertyIndexes: [], requestCash: 400, requestPropertyIndexes: [] };
  assert.strictEqual(shouldAcceptTrade(edge, price), true);
  const edgeShark = { giveCash: 440, givePropertyIndexes: [], requestCash: 400, requestPropertyIndexes: [] };
  assert.strictEqual(shouldAcceptTrade(edgeShark, price), true);
  assert.strictEqual(shouldAcceptTrade({ ...edgeShark, giveCash: 319 }, price), false);
  assert.strictEqual(tradeLegValue({ cash: '10', propertyIndexes: [5, 7] }, price), 610);
  assert.strictEqual(tradeLegValue(undefined, price), 0);
});

check('player-contract acceptance applies the shared borrower gate (botContractPolicy.js)', () => {
  const bot = { cash: 1000 };
  const lender = { bankrupt: false };
  const loan = { kind: 'loan', amount: 800, premiumRate: 0, durationRounds: 3, totalDue: 800 };
  assert.strictEqual(shouldAcceptPlayerContract(loan, bot, lender), true);
  // Serviceable from cash in hand: totalDue is capped at 80% of the borrower's cash.
  assert.strictEqual(shouldAcceptPlayerContract({ ...loan, amount: 801, totalDue: 801 }, bot, lender), false);
  assert.strictEqual(shouldAcceptPlayerContract({ ...loan, amount: 1250, totalDue: 1250 }, bot, lender), false);
  // A bot signs only interest-free loans with enough rounds to schedule the repayment.
  assert.strictEqual(shouldAcceptPlayerContract({ ...loan, premiumRate: 5, totalDue: 840 }, bot, lender), false);
  assert.strictEqual(shouldAcceptPlayerContract({ ...loan, durationRounds: 2 }, bot, lender), false);
  // Bankrupt or missing lender kills acceptance.
  assert.strictEqual(shouldAcceptPlayerContract(loan, bot, { bankrupt: true }), false);
  assert.strictEqual(shouldAcceptPlayerContract(loan, bot, null), false);
  // Equity cannot be priced without a board, and unknown kinds are never signed.
  assert.strictEqual(shouldAcceptPlayerContract({ kind: 'equity', amount: 350 }, bot, lender), false);
  assert.strictEqual(shouldAcceptPlayerContract({ kind: 'repayment', amount: 800 }, bot, lender), false);
  assert.strictEqual(shouldAcceptPlayerContract({ kind: 'equity-transfer', amount: 1 }, bot, lender), false);
});

check('public choice candidate helper returns the runtime trade candidates', () => {
  const bot = { id: 'b1', isBot: true, cash: 1000 };
  const game = fakeGame({
    pendingTrade: { id: 'trade-1', toPlayerId: 'b1', fromPlayerId: 'h1', giveCash: 100, requestCash: 0, givePropertyIndexes: [], requestPropertyIndexes: [], counterDepth: 0 },
    getTile: () => null,
    pendingPayment: null,
    auction: null,
    pendingPurchaseOffer: null,
    pendingSponsoredPurchase: null,
    pendingPlayerContract: null
  });
  assert.deepEqual(getBotChoiceCandidates(game, bot, 'trade').map(candidate => candidate.id), ['trade:accept', 'trade:counter', 'trade:decline']);
});

check('target selection: vote beats pending counterparty beats current', () => {
  const bot1 = { id: 'b1', isBot: true };
  const bot2 = { id: 'b2', isBot: true };
  const human = { id: 'h1' };
  const voting = fakeGame({
    current: human,
    players: [bot1, bot2],
    globalEvent: { phase: 'voting', votes: { b1: 'x' } }
  });
  assert.strictEqual(selectBotTurnTarget(voting).id, 'b2');
  const pending = fakeGame({ current: bot1, players: [bot2], pendingTrade: { toPlayerId: 'b2' } });
  assert.strictEqual(selectBotTurnTarget(pending).id, 'b2');
  const pendingHuman = fakeGame({ current: bot1, players: [bot2], pendingTrade: { fromPlayerId: bot1.id, toPlayerId: 'h9' } });
  assert.strictEqual(selectBotTurnTarget(pendingHuman).id, 'b1');
  const pendingContractHuman = fakeGame({ current: bot1, players: [bot2], pendingPlayerContract: { fromPlayerId: bot1.id, toPlayerId: 'h9' } });
  assert.strictEqual(selectBotTurnTarget(pendingContractHuman).id, 'b1');
  const contract = fakeGame({ current: human, players: [bot1], pendingPlayerContract: { toPlayerId: 'b1' } });
  assert.strictEqual(selectBotTurnTarget(contract).id, 'b1');
  const payment = fakeGame({ current: human, players: [bot1], pendingPayment: { playerId: 'b1' } });
  assert.strictEqual(selectBotTurnTarget(payment).id, 'b1');
  const plain = fakeGame({ current: bot2 });
  assert.strictEqual(selectBotTurnTarget(plain).id, 'b2');
});

check('botMayStillAct keeps voting/pending alive off-turn', () => {
  const bot = { id: 'b1', isBot: true, bankrupt: false, disconnected: false };
  assert.strictEqual(botMayStillAct(fakeGame({ current: bot, players: [] }), bot), true);
  assert.strictEqual(botMayStillAct(fakeGame({ current: { id: 'x', isBot: false }, players: [] }), bot), false);
  assert.strictEqual(botMayStillAct(fakeGame({ current: { ...bot, bankrupt: true }, players: [] }), bot), false);
  assert.strictEqual(botMayStillAct(fakeGame({ current: bot, players: [], globalEvent: { phase: 'voting' } }), bot), true);
  assert.strictEqual(botMayStillAct(fakeGame({ current: { id: 'x' }, players: [], pendingTrade: { toPlayerId: 'b1' } }), bot), true);
  assert.strictEqual(botMayStillAct(fakeGame({ current: { id: 'x' }, players: [], pendingPayment: { playerId: 'b1' } }), bot), true);
});

check('phase classification order matches original if/else chain', () => {
  const bot = { id: 'b1', isBot: true };
  assert.strictEqual(classifyBotTurnPhase({ globalEvent: { phase: 'voting', votes: {} } }, bot), 'vote');
  assert.strictEqual(classifyBotTurnPhase({ globalEvent: { phase: 'voting', votes: { b1: 'x' } }, hasRolled: false }, bot), 'pre-roll');
  assert.strictEqual(classifyBotTurnPhase({ pendingTrade: { toPlayerId: 'b1' }, hasRolled: false }, bot), 'trade');
  assert.strictEqual(classifyBotTurnPhase({ pendingPlayerContract: { toPlayerId: 'b1' } }, bot), 'contract');
  assert.strictEqual(classifyBotTurnPhase({ pendingPayment: { playerId: 'b1' } }, bot), 'payment');
  assert.strictEqual(classifyBotTurnPhase({ auction: { active: true } }, bot), 'auction');
  assert.strictEqual(classifyBotTurnPhase({ auction: { active: false }, awaitingEndTurn: true }, bot), 'end-turn');
  assert.strictEqual(classifyBotTurnPhase({ hasRolled: false }, bot), 'pre-roll');
  assert.strictEqual(classifyBotTurnPhase({ hasRolled: true }, bot), 'post-roll');
  // vote wins over everything; auction beats end-turn; payment beats auction.
  assert.strictEqual(classifyBotTurnPhase({ pendingPayment: { playerId: 'b1' }, auction: { active: true } }, bot), 'payment');
});

check('candidateAction maps kind to room action or roll fallback', () => {
  const bot = { cash: 1000 };
  assert.deepStrictEqual(candidateAction({ kind: 'trade', id: 't1' }, bot), { type: 'trade', candidate: { kind: 'trade', id: 't1' } });
  assert.strictEqual(candidateAction({ kind: 'cancel-trade', tradeId: 't1' }, bot).type, 'cancel-trade');
  assert.strictEqual(candidateAction({ kind: 'market' }, bot).type, 'market');
  assert.strictEqual(candidateAction({ kind: 'casino' }, bot).type, 'casino');
  assert.strictEqual(candidateAction({ kind: 'repay', contractId: 'c1', amount: 20 }, bot).type, 'repay');
  assert.strictEqual(candidateAction({ kind: 'bank-repay', amount: 20 }, bot).type, 'bank-repay');
  assert.strictEqual(candidateAction({ kind: 'jail-fine' }, bot).type, 'jail-fine');
  assert.strictEqual(candidateAction({ kind: 'jail-free' }, bot).type, 'jail-free');
  assert.strictEqual(candidateAction({ kind: 'sell' }, bot).type, 'sell');
  assert.strictEqual(candidateAction({ kind: 'unmortgage' }, bot).type, 'unmortgage');
  assert.strictEqual(candidateAction({ kind: 'contract-propose' }, bot).type, 'contract-propose');
  assert.strictEqual(candidateAction({ kind: 'chat' }, bot).type, 'chat');
  assert.strictEqual(candidateAction({ kind: 'mortgage' }, bot).type, 'mortgage');
  assert.strictEqual(candidateAction({ kind: 'close-position', optionId: 'opt-1' }, bot).type, 'close-position');
  assert.strictEqual(candidateAction({ kind: 'end-finance-window' }, bot).type, 'end-turn');
  assert.strictEqual(candidateAction({ kind: 'build', cost: 799 }, bot).type, 'build');
  assert.strictEqual(candidateAction({ kind: 'build', cost: 801 }, bot).type, 'build');
  assert.strictEqual(candidateAction({ kind: 'loan' }, bot).type, 'loan');
  assert.strictEqual(candidateAction({ kind: 'loan' }, { cash: 1000 }).type, 'loan');
  assert.strictEqual(candidateAction({ kind: 'roll' }, bot).type, 'roll');
  assert.strictEqual(candidateAction(null, bot).type, 'roll');
  assert.strictEqual(candidateAction({ kind: 'mystery' }, bot).type, 'roll');
});

check('bot candidate dispatch preserves the same replay identity for finance and inventory actions', () => {
  const calls = [];
  const room = {
    game: { roundNumber: 8 }, roomCode: 'DISPATCH',
    runBotAction(id, act) { return act(`bot:${id}`); },
    settleShortDefault(...args) { calls.push(['short', ...args]); return { success: true }; },
    repayBankLoan(...args) { calls.push(['bank', ...args]); return { success: true }; },
    repayPlayerContract(...args) { calls.push(['contract', ...args]); return { success: true }; },
    useItem(...args) { calls.push(['item', ...args]); return { success: true }; },
  };
  const bot = { id: 'B', shortDefaultDebt: 93 };
  const repay = { amount: 25, loanCount: 0, issuedRound: 3, dueRound: 9, remaining: 150 };
  for (let attempt = 0; attempt < 2; attempt++) {
    CANDIDATE_RUNNERS['settle-short-default'](room, bot, { amount: 40 });
    CANDIDATE_RUNNERS['bank-repay'](room, bot, repay);
    CANDIDATE_RUNNERS.repay(room, bot, { contractId: 'loan-1', amount: 35, remaining: 210 });
    CANDIDATE_RUNNERS['item-use'](room, bot, { itemId: 'bond-1' });
  }
  assert.deepEqual(calls.slice(4), calls.slice(0, 4));
  assert.deepEqual(calls.slice(0, 4), [
    ['short', 'bot:B', 40, 'bot-short-settle-DISPATCH-8-40-93'],
    ['bank', 'bot:B', { amount: 25, requestId: 'bot-bank-repay-DISPATCH-3-9-150' }],
    ['contract', 'bot:B', { contractId: 'loan-1', amount: 35, requestId: 'bot-repay-DISPATCH-8-loan-1-210' }],
    ['item', 'bot:B', { itemId: 'bond-1', requestId: 'bot-use:bond-1' }],
  ]);
});

check('auction bid decision starts at the +1 button and preserves legal cash access', () => {
  const auction = { highestBid: 100 };
  // Bids may use cash above the $120 purchase reserve only (no board: static floor).
  assert.deepStrictEqual(auctionBidDecision(auction, { cash: 220 }, 1500), { shouldBid: false, minimum: 101, maximum: 100 });
  assert.deepStrictEqual(auctionBidDecision(auction, { cash: 221 }, 1500), { shouldBid: true, minimum: 101, maximum: 101 });
  assert.deepStrictEqual(auctionBidDecision({ highestBid: 0 }, { cash: 1000 }, 1000).minimum, 1);
});

check('bots raise with exactly the buttons the player UI offers', () => {
  const ui = fs.readFileSync(new URL('../public/clientAuctionUi.js', import.meta.url), 'utf8');
  const start = ui.indexOf('[', ui.indexOf('const BID_STEPS'));
  const uiSteps = JSON.parse(ui.slice(start, ui.indexOf(']', start) + 1));
  assert.deepStrictEqual([...AUCTION_BID_INCREMENTS], uiSteps, 'the player buttons and the bot options are the same list');
  assert.strictEqual(AUCTION_BID_STEP, 20);
  assert.strictEqual(AUCTION_BID_STEP, POLICY_AUCTION_BID_STEP, 'botLogic re-exports the policy constant, it does not copy it');
  for (const highestBid of [0, 1, 19, 20, 135, 999]) {
    assert.strictEqual(auctionBidDecision({ highestBid }, { cash: 5000 }, 1500).minimum, highestBid + 1);
    assert.deepStrictEqual(auctionRaiseOptions(highestBid, 5000), [highestBid + 1, highestBid + 20, highestBid + 100]);
    assert.strictEqual(defaultAuctionRaise(highestBid, 5000), highestBid + 20);
    assert.strictEqual(defaultAuctionRaise(highestBid, highestBid + 5), highestBid + 1, 'only the +1 fits in a tight budget');
  }
  assert.strictEqual(isAuctionRaise(100, 110), false, 'a +10 raise is not a button');
});

check('auction participant filter keeps non-leading participants eligible to reconsider', () => {
  const auction = { participants: ['b1', 'b2', 'h1'], highestBidderId: 'h1' };
  assert.strictEqual(isAuctionBotParticipant(auction, { id: 'b1', isBot: true }), true);
  assert.strictEqual(isAuctionBotParticipant(auction, { id: 'b2', isBot: true }), true);
  assert.strictEqual(isAuctionBotParticipant(auction, { id: 'h1' }), false);
  assert.strictEqual(isAuctionBotParticipant(auction, { id: 'b9', isBot: true }), false);
  assert.strictEqual(isAuctionBotParticipant({ ...auction, participants: ['b1', 'b3'], highestBidderId: 'z' }, { id: 'b3', isBot: true, bankrupt: true }), false);
});

check('purchase requires price plus 120 reserve', () => {
  assert.strictEqual(shouldBuyProperty({ cash: 320 }, { price: 200 }), true);
  assert.strictEqual(shouldBuyProperty({ cash: 319 }, { price: 200 }), false);
  assert.strictEqual(shouldBuyProperty({ cash: 120 }, undefined), false);
  assert.strictEqual(shouldBuyProperty({ cash: 10_000 }, { price: undefined }), true);
});

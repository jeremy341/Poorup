import { botStatusPayload } from './botStatus.js';
import assert from 'assert';
import { RoomManager } from './gameLogic.js';
import { selectGlobalEventPolicy, shouldAcceptTrade, shouldAcceptPlayerContract, selectBotTurnTarget, candidateAction, auctionBidDecision, decideBotAuction, sponsorshipContributionAmount, runBotTurn, runPaymentChoice, debtMortgageCandidates, nearMissTrade, pruneStaleOwnDeal, shouldBuyWithPlan, recordDeclinedProposal, CANDIDATE_RUNNERS } from './botLogic.js';
import { jailStayBeatsExit } from './botApi.js';
import { auctionLiquidityReserve, auctionWillingness } from './botAuctionPolicy.js';
import { deedValue, progressCredit } from './botTradeValuation.js';
import { tradePairCoolingOff } from './botTableMind.js';
import { check, price, fakeGame, fakeRoom, advisorStub, bot1 } from './botCaseFixtures.js';

check('monopoly veto declines an underpriced completer despite face-value win', () => {
  // Human H owns Brown-1 and offers $100 for the bot's Brown-3 (face 60): a
  // face-value win a plain price bar would accept, but it completes H's Brown monopoly
  // for less than the 2x monopoly premium (114). H's cash does not matter.
  const tiles = {
    1: { index: 1, price: 60, group: 'Brown', ownerId: 'H' },
    3: { index: 3, price: 60, group: 'Brown', ownerId: 'BOT' },
    16: { index: 16, price: 180, group: 'Orange', ownerId: 'H' },
  };
  const game = cashH => ({
    getTile: index => tiles[index] || null,
    getGroupTiles: group => Object.values(tiles).filter(tile => tile.group === group),
    getPlayerById: id => ({ H: { id: 'H', cash: cashH }, BOT: { id: 'BOT', cash: 500 } })[id] || null,
    getPropertyHouseCost: tile => (tile?.group === 'Orange' ? 100 : 50),
  });
  const getTile = index => tiles[index];
  const giveaway = {
    fromPlayerId: 'H', toPlayerId: 'BOT',
    giveCash: 100, givePropertyIndexes: [],
    requestCash: 0, requestPropertyIndexes: [3],
  };
  assert.strictEqual(shouldAcceptTrade(giveaway, getTile), true);
  assert.strictEqual(shouldAcceptTrade(giveaway, getTile, game(1500)), false);
  // The veto does not depend on the proposer's cash. H
  // holds exactly the $100 it offers so the veto, not the cash preflight, is
  // what declines (an unfunded give leg is void in the engine; tested below).
  assert.strictEqual(shouldAcceptTrade(giveaway, getTile, game(100)), false);
  // Paying the premium (or handing back a deed worth it) lifts the veto.
  assert.strictEqual(shouldAcceptTrade({ ...giveaway, giveCash: 114 }, getTile, game(114)), true);
  // The engine voids an offer whose proposer cannot fund giveCash, so the bot
  // never signs one, however good the face value.
  assert.strictEqual(shouldAcceptTrade({ ...giveaway, giveCash: 114 }, getTile, game(113)), false);
  assert.strictEqual(shouldAcceptTrade({ ...giveaway, giveCash: 114 }, getTile, game(0)), false);
  assert.strictEqual(shouldAcceptTrade({ ...giveaway, giveCash: 0, givePropertyIndexes: [16] }, getTile, game(0)), true);
  // Fair swap with no completion on either side still accepts with context:
  // the bot hands over the deed it owns and takes H's equal-value deed.
  const fair = { ...giveaway, givePropertyIndexes: [1], requestPropertyIndexes: [3] };
  assert.strictEqual(shouldAcceptTrade(fair, getTile, game(1500)), true);
});

check('payment choice routes mortgage rescues to mortgage, not bankruptcy', () => {
  const calls = [];
  const room = {
    runBotAction: (id, fn) => {
      // Capture the requested property action without a live game.
      const actor = { id };
      void actor;
      calls.push(fn.toString());
      return { success: true };
    },
    manageProperty: () => ({ success: true }),
  };
  const game = { trySettlePendingPayment: () => { game.settled = true; } };
  const bot = { id: 'b1' };
  const result = runPaymentChoice(room, bot, game, { id: 'debt:mortgage:7' });
  assert.equal(result.success, true);
  assert.equal(game.settled, true);
  assert.ok(calls[0].includes('mortgage'));
});

check('debt mortgage ladder preserves income: lowest rent first', () => {
  const tiles = {
    1: { index: 1, price: 400, rent: 50, group: 'Dark Blue', ownerId: 'b1', houseCount: 0, mortgaged: false },
    3: { index: 3, price: 60, rent: 10, group: 'Brown', ownerId: 'b1', houseCount: 0, mortgaged: false },
  };
  const game = {
    getTile: index => tiles[index] || null,
    canMortgageTile: () => true,
    activeEventEffects: () => ({}),
    calculateRent: tile => tile.rent,
  };
  const bot = { id: 'b1', properties: [1, 3] };
  const order = debtMortgageCandidates(game, bot).map(entry => entry.tile.index);
  assert.deepEqual(order, [3, 1]);
});

check('teaming proposers pay a 1.5x acceptance bar', () => {
  const players = [
    { id: 'BOT', cash: 1000, bankrupt: false, disconnected: false },
    { id: 'H', cash: 1000, bankrupt: false, disconnected: false, lastVoteChoice: 'low-tax' },
    { id: 'C', cash: 1000, bankrupt: false, disconnected: false, lastVoteChoice: 'low-tax' },
  ];
  const game = {
    players,
    playerContracts: [{ status: 'active', fromPlayerId: 'H', toPlayerId: 'C' }],
    pendingTrade: null,
    pendingSponsoredPurchase: null,
    getTile: () => null,
    getGroupTiles: () => [],
    getPlayerById: id => players.find(player => player.id === id) || null,
  };
  const getTile = () => null;
  // Fair 400-for-400 clears the base bar but not the teaming bar.
  const teaming = { fromPlayerId: 'H', toPlayerId: 'BOT', giveCash: 400, givePropertyIndexes: [], requestCash: 400, requestPropertyIndexes: [] };
  assert.strictEqual(shouldAcceptTrade(teaming, getTile), true);
  assert.strictEqual(shouldAcceptTrade(teaming, getTile, game), false);
  // Overpaying 1.5x still clears it.
  assert.strictEqual(shouldAcceptTrade({ ...teaming, giveCash: 600 }, getTile, game), true);
});

check('near-miss rejections counter with premium instead of declining', async () => {
  // Hopeless offer declines outright.
  const hopeless = { id: 't0', fromPlayerId: 'h', toPlayerId: 'b1', giveCash: 100, givePropertyIndexes: [], requestCash: 400, requestPropertyIndexes: [], counterDepth: 0 };
  assert.strictEqual(nearMissTrade(hopeless, price), false);
  // Near-miss (250 vs 320 bar) counters through the deterministic executor.
  const near = { id: 't1', fromPlayerId: 'h', toPlayerId: 'b1', giveCash: 250, givePropertyIndexes: [], requestCash: 0, requestPropertyIndexes: [7], counterDepth: 0 };
  assert.strictEqual(nearMissTrade(near, price), true);
  const log = [];
  const room = fakeRoom(log);
  room.game.pendingTrade = near;
  const result = await runBotTurn(room, { ...bot1, properties: [7] }, advisorStub(null));
  assert.strictEqual(result.name, 'counter');
});

check('blocked-table counters fall back to decline instead of looping', async () => {
  // A near-miss offer plus an open auction: countering into a blocked table would restore the identical offer forever,
  // so the bot must decline. A parked debt is not a blocker; the auction is what holds the counter.
  const log = [];
  const room = fakeRoom(log);
  room.game.pendingTrade = { id: 't-loop', fromPlayerId: 'h', toPlayerId: 'b1', giveCash: 250, givePropertyIndexes: [], requestCash: 0, requestPropertyIndexes: [7], counterDepth: 0 };
  room.game.auction = { active: true, participants: ['b1'], highestBidderId: null };
  const result = await runBotTurn(room, { ...bot1, properties: [7] }, advisorStub(null));
  assert.strictEqual(result.name, 'respondTrade:false');
});

check('stale own offers free the table before deciding', async () => {
  const log = [];
  const room = fakeRoom(log);
  room.game.pendingTrade = { id: 't9', fromPlayerId: 'b1', toPlayerId: 'ghost', giveCash: 10, counterDepth: 0 };
  assert.strictEqual(pruneStaleOwnDeal(room, bot1, room.game), true);
  assert.strictEqual(log[0], 'cancel');
  const live = fakeRoom([]);
  live.game.pendingTrade = { id: 't8', fromPlayerId: 'b1', toPlayerId: 'lender', giveCash: 10, counterDepth: 0 };
  assert.strictEqual(pruneStaleOwnDeal(live, bot1, live.game), false);
});

check('equity gate prices the share at twice the traffic-adjusted deed value', () => {
  const tile = { index: 16, price: 180, group: 'Orange' };
  const game = { settings: { rulesProfile: 'advanced', playerFinance: true }, getTile: () => tile };
  const lender = { bankrupt: false };
  const trap = { rulesVersion: 2, durationRounds: 3, equityControl: 'passive', kind: 'equity', amount: 1, propertyIndex: 16, equityShare: 100 };
  assert.strictEqual(shouldAcceptPlayerContract(trap, { cash: 1000 }, lender, game), false);
  assert.strictEqual(shouldAcceptPlayerContract({ ...trap, amount: 350 }, { cash: 1000 }, lender, game), false, 'below 2 x 130% x $180 = $468');
  assert.strictEqual(shouldAcceptPlayerContract({ ...trap, amount: 468 }, { cash: 1000 }, lender, game), true, 'at the full price');
  assert.strictEqual(shouldAcceptPlayerContract({ ...trap, amount: 468, permanent: true }, { cash: 1000 }, lender, game), false, 'permanent slices are never sold');
});

check('trade acceptance prices the responders completed group before breaking it', () => {
  const tiles = {
    1: { index: 1, price: 60, group: 'A', ownerId: 'BOT' },
    2: { index: 2, price: 60, group: 'A', ownerId: 'BOT' },
    3: { index: 3, price: 60, group: 'B', ownerId: 'H' },
    4: { index: 4, price: 60, group: 'B', ownerId: null }
  };
  const bot = { id: 'BOT', cash: 1000, properties: [1, 2] };
  const game = {
    players: [bot, { id: 'H', cash: 1000 }],
    tiles: Object.values(tiles),
    getTile: index => tiles[index] || null,
    getGroupTiles: group => Object.values(tiles).filter(tile => tile.group === group),
    getPlayerById: id => id === 'BOT' ? bot : { id: 'H', cash: 1000 }
  };
  const trade = {
    fromPlayerId: 'H', toPlayerId: 'BOT',
    giveCash: 0, requestCash: 0,
    givePropertyIndexes: [3], requestPropertyIndexes: [1]
  };
  assert.equal(shouldAcceptTrade(trade, index => tiles[index]), true, 'face-value-only fallback treats the exchange as even');
  assert.equal(shouldAcceptTrade(trade, index => tiles[index], game), false, 'the portfolio evaluation rejects losing a complete group for an equal face-value deed');
});

check('sponsorship gates stop repeat farming without reciprocity', () => {
  const buyer = { id: 'buyer', cash: 100 };
  const base = {
    settings: { rulesProfile: 'advanced', playerFinance: true },
    players: [{ id: 'sponsor' }, buyer],
    getTile: () => ({ price: 400 }),
    getPlayerById: id => (id === 'buyer' ? buyer : null),
    roundNumber: 5,
    pendingSponsoredPurchase: { buyerId: 'buyer', tileIndex: 4, price: 400, buyerCash: 20, contributions: [] },
  };
  const fresh = { id: 'sponsor', isBot: true, cash: 500 };
  assert.strictEqual(sponsorshipContributionAmount(base, fresh), 300);
  assert.strictEqual(sponsorshipContributionAmount(base, { ...fresh, lastSponsorRound: 5 }), 0);
  assert.strictEqual(sponsorshipContributionAmount(base, { ...fresh, sponsorLedger: { buyer: 300 } }), 0);
  assert.strictEqual(
    sponsorshipContributionAmount(base, { ...fresh, sponsorLedger: { buyer: 300 }, sponsoredBy: { buyer: 50 } }),
    300
  );
});

check('auction cap stops bid-traps but stretches for completers', () => {
  const tiles = [
    { group: 'Brown', price: 60, ownerId: 'b1' },
    { group: 'Brown', price: 60, ownerId: null },
  ];
  const game = { getGroupTiles: group => tiles.filter(tile => tile.group === group) };
  const bot = { id: 'b1', cash: 5000 };
  // Bid-trap: pumped to 500 on a 60 deed with no completion, so pass.
  assert.deepEqual(
    auctionBidDecision({ highestBid: 500, propertyTile: { group: 'Brown', price: 60 } }, bot, 1500, game),
    { shouldBid: false, minimum: 501, maximum: 142 }
  );
  // A completer can bid above face value based on group completion.
  assert.deepEqual(
    auctionBidDecision({ highestBid: 50, propertyTile: { group: 'Brown', price: 60 } }, bot, 1500, game),
    { shouldBid: true, minimum: 51, maximum: 142 }
  );
  assert.deepEqual(auctionBidDecision({ highestBid: 100 }, { cash: 500 }, 1500).shouldBid, true);
});

check('live no-ai and AI auction choices wait above the deed valuation ceiling', async () => {
  const tile = { group: 'Brown', price: 200, ownerId: null };
  const game = { getGroupTiles: () => [tile, { group: 'Brown', price: 200, ownerId: 'human' }] };
  const bot = { id: 'auction-cap-bot', cash: 2_000 };
  const auction = { highestBid: 1_300, propertyTile: tile };
  const noAi = await decideBotAuction({ auction, bot, startingCash: 1_500, game });

  assert.equal(noAi.actionId, 'auction:wait');
  assert.deepEqual(noAi.candidates.map(candidate => candidate.id), ['auction:wait']);

  const ai = await decideBotAuction({
    auction,
    bot,
    startingCash: 1_500,
    game,
    advisor: { supportsChoicePhases: true, chooseAction: async () => ({ actionId: 'auction:bid', provider: 'ai', fallback: false }) }
  });
  assert.equal(ai.actionId, 'auction:wait');
  assert.deepEqual(ai.candidates.map(candidate => candidate.id), ['auction:wait']);
});

check('valuable group completion may justify a premium without a fixed price multiple', () => {
  const manager = new RoomManager();
  const room = manager.createRoom({ socketId: 'auction-host', clientId: 'auction-host', nickname: 'Host', roomCode: 'AUCTIONVALUE' });
  room.addOrReconnectPlayer({ socketId: 'auction-rival', clientId: 'auction-rival', nickname: 'Rival' });
  room.setRoomSetting('bots', 1);
  assert.equal(room.startGame().success, true);
  const game = room.game;
  const bot = game.players.find(player => player.isBot);
  bot.cash = 3000;
  for (const index of [37, 39]) {
    const tile = game.getTile(index);
    tile.ownerId = bot.id;
    if (!bot.properties.includes(index)) bot.properties.push(index);
  }
  const completingDeed = game.getTile(37);
  completingDeed.ownerId = null;
  bot.properties = bot.properties.filter(index => index !== completingDeed.index);
  const decision = auctionBidDecision({ highestBid: 850, propertyTile: completingDeed }, bot, 1500, game);
  assert.equal(decision.shouldBid, true, 'the final high-rent group deed can be worth more than twice face value');
});

// Bot owns two Orange deeds; the third is at auction. An opponent's two Dark
// Blue deeds at two houses are a live $675 hit, so the liquidity reserve is $775.
const auctionOrange = (index, ownerId) => ({ index, type: 'property', group: 'Orange', price: 180, rent: 18, ownerId, houseCount: 0, mortgaged: false });
const auctionTiles = [
  auctionOrange(11, 'auction-bot'),
  auctionOrange(13, 'auction-bot'),
  auctionOrange(14, null),
  { index: 37, type: 'property', group: 'Dark Blue', price: 400, rent: 50, ownerId: 'rival', houseCount: 2, mortgaged: false },
  { index: 39, type: 'property', group: 'Dark Blue', price: 400, rent: 50, ownerId: 'rival', houseCount: 2, mortgaged: false }
];
const auctionGame = (roundNumber = 2) => ({
  tiles: auctionTiles,
  roundNumber,
  getGroupTiles: group => auctionTiles.filter(tile => tile.group === group),
  getPropertyHouseCost: tile => (tile.group === 'Orange' ? 100 : 200),
  activeEventEffects: () => ({})
});
check('auction ceiling leaves the live liquidity reserve and discounts unbuilt completion upside', async () => {
  const game = auctionGame();
  const auction = { highestBid: 100, propertyTile: auctionTiles[2] };
  const rich = { id: 'auction-bot', cash: 3000, properties: [11, 13] };
  const poor = { id: 'auction-bot', cash: 1000, properties: [11, 13] };
  assert.equal(auctionLiquidityReserve(game, rich), 775, 'the reserve covers the $675 hit plus one $100 house');
  assert.ok(auctionBidDecision(auction, rich, 1500, game).maximum <= 3000 - 775, 'bids never spend the reserve');
  assert.equal(auctionBidDecision(auction, poor, 1500, game).maximum, 225, 'a $1000 bot can bid only $225 above the reserve');
  const ai = await decideBotAuction({
    auction,
    bot: rich,
    startingCash: 1500,
    game,
    advisor: { supportsChoicePhases: true, chooseAction: async ({ candidates }) => ({ actionId: 'auction:bid', parameters: { amount: candidates[0].maximumAmount } }) }
  });
  assert.ok(rich.cash - ai.amount >= 775, 'the bid that uses the full ceiling still leaves the reserve');
  assert.ok(auctionWillingness(auction, poor, game) < auctionWillingness(auction, rich, game), 'a poorer completer discounts the cash still needed to build the set');
  const lateGame = auctionGame(30);
  const faceValue = deedValue(lateGame, auctionTiles[2]);
  assert.equal(auctionWillingness(auction, rich, lateGame), Math.floor(faceValue + progressCredit(lateGame, 'Orange', 2, 3)),
    'three build rounds do not fit a two-round horizon, so the completion earns no rent upside');
});

check('jail stay beats exit on developed boards only', () => {
  const hot = { tiles: [
    { group: 'Orange', ownerId: 'h', houseCount: 3 },
    { group: 'Orange', ownerId: 'h', houseCount: 3 },
    { group: 'Orange', ownerId: 'h', houseCount: 3 },
  ] };
  const cold = { tiles: [{ group: 'Brown', ownerId: null, houseCount: 0 }] };
  const inmate = { id: 'b1', jailTurns: 0, cash: 200 };
  assert.strictEqual(jailStayBeatsExit(hot, inmate), true);
  assert.strictEqual(jailStayBeatsExit(cold, inmate), false);
  assert.strictEqual(jailStayBeatsExit(null, inmate), false);
});

check('early laps waive the reserve; broke tables get declined for auction', () => {
  const tile = { index: 5, price: 60, group: 'Brown' };
  assert.strictEqual(shouldBuyWithPlan({ roundNumber: 2 }, { cash: 70 }, tile), true);
  assert.strictEqual(shouldBuyWithPlan({ roundNumber: 10 }, { cash: 70 }, tile), false);
  const brokeTable = {
    roundNumber: 10,
    players: [{ id: 'b1' }, { id: 'h', cash: 10, bankrupt: false, disconnected: false }],
    getGroupTiles: () => [{ group: 'Brown', ownerId: 'h' }, { group: 'Brown', ownerId: null }],
  };
  assert.strictEqual(shouldBuyWithPlan(brokeTable, { id: 'b1', cash: 2000 }, tile), false);
});

check('early-lap waiver keeps the largest standard rent in cash after the purchase', () => {
  const board = [
    { index: 5, type: 'property', group: 'Brown', price: 180, rent: 18 },
    { index: 39, type: 'property', group: 'Dark Blue', price: 400, rent: 50 }
  ];
  const deed = board[0];
  const game = { roundNumber: 2, tiles: board };
  // Post-buy cash of $0 would leave the bot unable to pay its first rent.
  assert.strictEqual(shouldBuyWithPlan(game, { id: 'b1', cash: 180 }, deed), false);
  assert.strictEqual(shouldBuyWithPlan(game, { id: 'b1', cash: 229 }, deed), false);
  assert.strictEqual(shouldBuyWithPlan(game, { id: 'b1', cash: 230 }, deed), true, 'the waiver still buys when the largest rent stays covered');
  assert.strictEqual(shouldBuyWithPlan({ ...game, roundNumber: 4 }, { id: 'b1', cash: 230 }, deed), false, 'the waiver ends after lap three');
});

check('a bot trade proposal is tracked, and a lapsed one becomes a grudge against its partner', () => {
  const bot = { id: 'trader', cash: 900, tradesCompleted: 2 };
  const game = { hasRolled: true, pendingTrade: null };
  const room = {
    game,
    runBotAction: (_id, action) => action(bot),
    proposeTrade: () => {
      game.pendingTrade = { id: 'offer-9', fromPlayerId: bot.id, toPlayerId: 'human' };
      return { success: true, trade: game.pendingTrade };
    },
    cancelTrade: () => { game.pendingTrade = null; return { success: true, canceled: true }; }
  };
  CANDIDATE_RUNNERS.trade(room, bot, { id: 'trade:human', toPlayerId: 'human', givePropertyIndexes: [3], requestPropertyIndexes: [1] });
  // pairKey (partner|give|ask) is the per-offer cool-off key.
  assert.deepEqual(bot.lastTradeProposal, { id: 'offer-9', toPlayerId: 'human', pairKey: 'human|3|1', completedBefore: 2 });
  // Still open at the bot's next turn: nothing has been declined yet.
  assert.equal(recordDeclinedProposal(bot, game), false);
  assert.deepEqual(bot.lastTradeProposal, { id: 'offer-9', toPlayerId: 'human', pairKey: 'human|3|1', completedBefore: 2 });
  // Declined (the offer left the table unsettled): recorded as a grudge the
  // trade gate reads (grudged out at three), so the same offer is not repeated.
  game.pendingTrade = null;
  assert.equal(recordDeclinedProposal(bot, game), true);
  assert.ok(bot.grudge.human >= 3, 'a declined offer grudges its partner out of new deals');
  assert.equal(tradePairCoolingOff(bot, 'human|3|1', 0), true, 'the identical offer is also cooled off for several rounds');
  assert.equal(tradePairCoolingOff(bot, 'human|3|1', 4), false, 'the cool-off ends after four rounds');
  assert.equal(tradePairCoolingOff(bot, 'human|3|2', 0), false, 'other deals with the same partner stay open');
  assert.equal(bot.lastTradeProposal, null);
  // Settled (the completed counter moved) is not a rejection.
  const settled = { id: 'settler', lastTradeProposal: { id: 'offer-7', toPlayerId: 'human', completedBefore: 2 }, tradesCompleted: 3 };
  assert.equal(recordDeclinedProposal(settled, { pendingTrade: null }), false);
  assert.equal(settled.grudge, undefined);
  // The bot's own cancel clears the tracked proposal, so it is never a rejection.
  bot.lastTradeProposal = { id: 'offer-11', toPlayerId: 'human', completedBefore: 2 };
  game.pendingTrade = { id: 'offer-11', fromPlayerId: bot.id, toPlayerId: 'human' };
  assert.equal(CANDIDATE_RUNNERS['cancel-trade'](room, bot, { tradeId: 'offer-11' }).success, true);
  assert.equal(bot.lastTradeProposal, null, 'a self-cancelled offer is not a rejection');
  assert.equal(recordDeclinedProposal(bot, game), false);
});

check('a legal bank-loan candidate maps without an archetype gate', () => {
  assert.deepStrictEqual(
    candidateAction({ kind: 'loan', totalDue: 600 }, { cash: 1000 }).type, 'loan');
});

check('a live offer at the negotiation limit is not pruned', () => {
  const log = [];
  const room = fakeRoom(log);
  room.game.getPlayerById = id => (id === 'lender' ? { bankrupt: false, disconnected: false } : null);
  room.game.pendingTrade = { id: 't-depth', fromPlayerId: 'b1', toPlayerId: 'lender', giveCash: 10, counterDepth: 2 };
  assert.strictEqual(pruneStaleOwnDeal(room, bot1, room.game), false, 'depth two can still be settled, so the offer stays');
  assert.deepEqual(log, [], 'the offer is left for the partner to accept, decline, or let expire');
  room.game.getPlayerById = id => (id === 'ghost' ? { bankrupt: true, disconnected: false } : null);
  room.game.pendingTrade = { id: 't-dead', fromPlayerId: 'b1', toPlayerId: 'ghost', giveCash: 10, counterDepth: 0 };
  assert.strictEqual(pruneStaleOwnDeal(room, bot1, room.game), true, 'a dead recipient still frees the table');
});

check('a dead pending counterpart is not woken and its obligation is pruned', () => {
  const deadBot = { id: 'b2', isBot: true, bankrupt: true, disconnected: false };
  const human = { id: 'h1' };
  const game = fakeGame({
    current: human,
    players: [deadBot],
    pendingTrade: { id: 't-dead', fromPlayerId: 'h1', toPlayerId: 'b2' }
  });
  assert.strictEqual(selectBotTurnTarget(game).id, 'h1', 'the dead bot is never served');
  assert.strictEqual(game.pendingTrade, null, 'the obligation it could never answer is pruned');
  const liveBot = { id: 'b3', isBot: true, bankrupt: false, disconnected: false };
  const live = fakeGame({
    current: human,
    players: [liveBot],
    pendingTrade: { id: 't-live', fromPlayerId: 'h1', toPlayerId: 'b3' }
  });
  assert.strictEqual(selectBotTurnTarget(live).id, 'b3', 'a live counterpart is still served');
});

check('trade acceptance preflights the settlement the engine will run', () => {
  const tiles = {
    1: { index: 1, price: 60, group: 'Brown', ownerId: null },
    5: { index: 5, price: 60, group: 'Brown', ownerId: null },
    16: { index: 16, price: 180, group: 'Orange', ownerId: 'H' }
  };
  const players = {
    H: { id: 'H', cash: 800, bankrupt: false, disconnected: false },
    BOT: { id: 'BOT', cash: 500, reserved: 0, bankrupt: false, disconnected: false }
  };
  const game = {
    players: Object.values(players),
    tiles: Object.values(tiles),
    getTile: index => tiles[index] || null,
    getGroupTiles: group => Object.values(tiles).filter(tile => tile.group === group),
    getPlayerById: id => players[id] || null,
    spendableCash: player => Number(player.cash || 0) - Number(player.reserved || 0),
    tradeLegTileUnavailable: (tile, ownerId) => !tile || tile.ownerId !== ownerId || tile.blocked === true
  };
  const getTile = index => tiles[index] || null;
  const offer = { fromPlayerId: 'H', toPlayerId: 'BOT', givePropertyIndexes: [16], giveCash: 0, requestCash: 100, requestPropertyIndexes: [] };
  assert.strictEqual(shouldAcceptTrade(offer, getTile, game), true, 'a deliverable offer is still accepted');
  // The bot cannot fund its own cash leg: its bid is reserved in an auction.
  players.BOT.reserved = 500;
  assert.strictEqual(shouldAcceptTrade(offer, getTile, game), false, 'the bot does not sign a cash leg it cannot spend');
  players.BOT.reserved = 0;
  // The deed the bot would hand over is not its own.
  const undeliverable = { ...offer, requestPropertyIndexes: [5] };
  assert.strictEqual(shouldAcceptTrade(undeliverable, getTile, game), false, 'a leg the bot cannot deliver is refused');
  // The deed it would receive is not tradable.
  tiles[16].blocked = true;
  assert.strictEqual(shouldAcceptTrade(offer, getTile, game), false, 'an encumbered deed is refused');
  tiles[16].blocked = false;
  // A dead proposer can never settle either.
  players.H.bankrupt = true;
  assert.strictEqual(shouldAcceptTrade(offer, getTile, game), false, 'a bankrupt proposer is refused');
  players.H.bankrupt = false;
  players.H.disconnected = true;
  assert.strictEqual(shouldAcceptTrade(offer, getTile, game), false, 'a disconnected proposer is refused');
});

check('event votes weigh the seat they are about, not the first option', () => {
  const settings = { startingCash: 1500, botDifficulty: 'table' };
  const monopoly = { id: 'anti-monopoly', targetPlayerId: 'leader', choices: [{ id: 'enforce' }, { id: 'dismiss' }] };
  const monopolyGame = { settings, globalEvent: monopoly };
  assert.equal(selectGlobalEventPolicy(monopoly, monopolyGame, { id: 'rival', cash: 900 }).id, 'enforce', 'a rival wants the leader capped');
  assert.equal(selectGlobalEventPolicy(monopoly, monopolyGame, { id: 'leader', cash: 900 }).id, 'dismiss', 'the target wants the audit dismissed');
  const bankRun = { id: 'bank-run', choices: [{ id: 'emergency-bailout' }, { id: 'let-the-ledger-run' }] };
  const bankGame = { settings, globalEvent: bankRun };
  assert.equal(selectGlobalEventPolicy(bankRun, bankGame, { id: 'broke', cash: 200 }).id, 'emergency-bailout', 'a distressed seat wants the rescue');
  assert.equal(selectGlobalEventPolicy(bankRun, bankGame, { id: 'rich', cash: 1500 }).id, 'let-the-ledger-run', 'a solvent seat does not pay for the rescue');
  assert.equal(selectGlobalEventPolicy(bankRun, bankGame, { id: 'borrowed', cash: 1500, bankLoan: { status: 'active' } }).id, 'let-the-ledger-run', 'a loan-backed seat avoids the moral-hazard premium');
  const crisis = { id: 'legitimacy-crisis', choices: [{ id: 'publish-audit' }, { id: 'bury-audit' }] };
  const crisisGame = { settings, globalEvent: crisis };
  assert.equal(selectGlobalEventPolicy(crisis, crisisGame, { id: 'strained', cash: 300 }).id, 'bury-audit', 'a strained seat takes the quiet exit');
  assert.equal(selectGlobalEventPolicy(crisis, crisisGame, { id: 'rich', cash: 2000 }).id, 'publish-audit', 'a solvent seat keeps the books clean');
});

check('bot actions temporarily use the bot socket key and restore the seat even when a nested action throws', () => {
  const manager = new RoomManager();
  const room = manager.createRoom({ socketId: 'mixed-host', clientId: 'mixed-host', nickname: 'Host' });
  assert.equal(room.setRoomSetting('bots', 1).rejected, false);
  assert.equal(room.startGame().success, true);
  const { game } = room;
  const bot = game.players.find(player => player.isBot);
  const originalSocketId = bot.socketId;
  assert.equal(game.runBotAction(bot.id, actor => game.getPlayerBySocket(actor)), bot);
  assert.equal(bot.socketId, originalSocketId);
  const cause = new Error('ordinary fixture action failure');
  assert.throws(() => game.runBotAction(bot.id, actor => {
    assert.equal(bot.socketId, actor);
    assert.equal(game.runBotAction(bot.id, nestedActor => nestedActor), actor);
    assert.equal(bot.socketId, actor, 'the nested call must restore the outer impersonation');
    throw cause;
  }), error => error === cause);
  assert.equal(bot.socketId, originalSocketId);
  assert.deepEqual(game.runBotAction(game.players.find(player => !player.isBot).id, () => assert.fail()), {
    success: false, error: 'Bot not found.',
  });
  bot.disconnected = true;
  assert.deepEqual(game.runBotAction(bot.id, () => assert.fail()), { success: false, error: 'Bot is unavailable.' });
});

check('bot game traces retain only the last 200 normalized records', () => {
  const manager = new RoomManager();
  const { game } = manager.createRoom({ socketId: 'trace-host', clientId: 'trace-host', nickname: 'Host' });
  game.botDecisionTrace = null;
  let latest;
  for (let sequence = 1; sequence <= 204; sequence++) {
    latest = game.recordBotDecisionTrace({
      decisionSequence: sequence, candidateIds: ['roll', false], provider: 'deterministic',
      credentialFixture: 'not for the trace',
    });
  }
  assert.equal(game.botDecisionTrace.length, 200);
  assert.equal(game.botDecisionTrace[0].sequence, 5);
  assert.equal(game.botDecisionTrace.at(-1), latest);
  assert.equal(latest.sequence, 204);
  assert.deepEqual(latest.candidateIds, ['roll']);
  assert.equal(latest.brain, 'ai');
  assert.equal(Object.hasOwn(latest, 'credentialFixture'), false);
});

check('public bot fallback is generic but the bounded private trace keeps its diagnostic category', () => {
  const { game } = new RoomManager().createRoom({ socketId: 'status-host', clientId: 'status-host', nickname: 'Host' });
  const fallbackReason = 'fixture-provider-diagnostic-' + 'x'.repeat(60);
  const candidates = Array.from({ length: 28 }, (_, index) => `action-${index}-` + 'x'.repeat(110));
  const trace = game.recordBotDecisionTrace({
    decisionSequence: 4.7, fallback: true, fallbackReason, actionId: candidates[0], candidateIds: [null, ...candidates],
    shadowConfidence: 4, planningHorizon: 50, latencyMs: -11, fixtureCredential: 'not for either payload'
  });
  const status = botStatusPayload({ getHealth: () => ({ state: 'open', fixtureCredential: 'private' }) },
    { settings: game.settings }, { id: 'fixture-seat', nickname: 'Fixture Bot' }, 'chosen', trace);
  assert.equal(trace.fallbackReason, fallbackReason.slice(0, 40));
  assert.equal(trace.candidateIds.length, 24);
  assert.equal(trace.candidateIds[0], candidates[0].slice(0, 100));
  assert.equal(trace.actionId, candidates[0].slice(0, 100));
  assert.equal(trace.planningHorizon, 3);
  assert.equal(trace.shadowConfidence, 1);
  assert.equal(status.fallbackReason, 'provider-unavailable');
  assert.equal(status.decisionSequence, 4);
  assert.equal(status.healthState, 'fallback');
  for (const field of ['candidateIds', 'shadowConfidence', 'fixtureCredential', 'recordedAt']) {
    assert.equal(Object.hasOwn(status, field), false);
  }
  assert.equal(Object.hasOwn(trace, 'fixtureCredential'), false);
});

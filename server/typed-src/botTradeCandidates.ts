// Bot-proposed trades: group-completing swaps and two-for-two offers, priced against both seats' portfolios.
import { deedValue, monopolyRequirement, portfolioValue, tradeSetChanges, vetoTrade, TRADE_MIN_NET_GAIN } from './botTradeValuation.js';
import type { BotCandidate, BotPlayer, BotTile } from './botApiTypes.js';

type SeatId = BotPlayer['id'];
type TradeSeat = Pick<BotPlayer, 'id' | 'cash' | 'isBot' | 'bankrupt' | 'disconnected' | 'properties'> & {
  botDealActionsThisTurn?: unknown;
  tradeCooldowns?: Readonly<Record<string, unknown>> | null;
};
type ActiveSeat = Pick<TradeSeat, 'id' | 'bankrupt' | 'disconnected'>;
type TradeSeating = { teaming: boolean; pair: readonly SeatId[] };
type Grudges = Readonly<Record<string, unknown>> | null | undefined;
type GroupedDeed = BotTile & { group: string };
type TradeMarketState = {
  settings: { trading?: unknown; startingCash?: unknown };
  auction?: unknown;
  pendingPurchaseOffer?: unknown;
  pendingSponsoredPurchase?: unknown;
  pendingTrade?: unknown;
  pendingPlayerContract?: unknown;
};
type TradeGame = TradeMarketState & {
  players?: readonly TradeSeat[] | null;
  tiles?: readonly BotTile[] | null;
  roundNumber?: number;
  getTile(index: number): BotTile | null | undefined;
  getGroupTiles(group: string): readonly BotTile[] | null | undefined;
  getPlayerById?(playerId: SeatId): Pick<TradeSeat, 'id'> & Partial<Pick<TradeSeat, 'cash'>> | null | undefined;
  getPropertyHouseCost?(tile: BotTile): number;
  propertyValueMultiplier?(): number;
  isTradeableTile(tile: BotTile): unknown;
};
type TradeAsk = { score: number; requestCash?: number };
type TradeContext = { game: TradeGame; player: TradeSeat; ask: TradeAsk };
type ScoredTrade = BotCandidate & { strategicValue: number };
type TradeCandidate = ScoredTrade & {
  kind: 'trade';
  rich?: true;
  toPlayerId: SeatId;
  toPlayerSeat: string | undefined;
  givePropertyIndexes: number[];
  requestPropertyIndexes: number[];
  giveCash: number;
  requestCash: number;
  partnerGain: number;
};
type TradeCash = Pick<TradeCandidate, 'giveCash' | 'requestCash'>;
type TradePrice = TradeCash & Pick<TradeCandidate, 'partnerGain'> & { botGain: number };
type TradeQuoteRequest = {
  policies: LegacyTradePolicies;
  game: TradeGame;
  player: TradeSeat;
  partner: TradeSeat;
  giveIndexes: readonly number[];
  requestIndexes: readonly number[];
};
type RichOffer = { giveIndexes: number[]; requestIndexes: number[]; terms: TradePrice };
type LegacyTradePolicies = {
  tradePairKey(partnerId: SeatId, giveIndexes: readonly number[], requestIndexes: readonly number[]): string;
  tradePairCoolingOff(player: TradeSeat, key: string, roundNumber?: number): boolean;
  contractReserve(game: TradeMarketState): number;
  tableObligationOpen(game: TradeMarketState): boolean;
};

export const BOT_TRADE_ASK_DEFAULT = { requestCash: 0, score: 8 };

// Keep the handwritten policy imports on the existing compatibility side
// until those independent callers and helpers get their own ports.
function grudgedOut(grudges: Grudges, id: SeatId) {
  // Ledgers start empty, so normalize missing entries to 0; Number(undefined)
  // would otherwise lock out every seat.
  return Number((grudges || {})[id] || 0) >= 3;
}

// The engine refuses proposals while an auction, purchase, sponsorship,
// contract, or another trade is open, so the bot must refuse the same states.
function canOfferTrade(policies: LegacyTradePolicies, game: TradeMarketState, player: TradeSeat | null | undefined) {
  if (game.settings.trading === false) return false;
  if (policies.tableObligationOpen(game)) return false;
  if (game.pendingTrade) return false;
  if (game.pendingPlayerContract) return false;
  if (player?.isBot && Number(player.botDealActionsThisTurn) >= 1) return false;
  return true;
}

function tradeTiles(game: TradeGame, player: TradeSeat) {
  return (player.properties || [])
    .map(index => game.getTile(index))
    .filter((tile): tile is GroupedDeed => Boolean(tile && game.isTradeableTile(tile) && tile.group));
}

function isDealPartner(player: Pick<TradeSeat, 'id'>, table: TradeSeating, grudges: Grudges, candidate: ActiveSeat) {
  if (candidate.id === player.id) return false;
  if (candidate.bankrupt) return false;
  if (candidate.disconnected) return false;
  if (table.teaming && table.pair.includes(candidate.id)) return false;
  return !grudgedOut(grudges, candidate.id);
}

// Bots may deal with bots too (same veto applies); otherwise humans could
// exploit isolated bot seats that never cooperate.
function tradePartners<Player extends ActiveSeat>(game: { activePlayers(): readonly Player[] }, player: Pick<TradeSeat, 'id'>, table: TradeSeating, grudges: Grudges) {
  return game.activePlayers().filter(candidate => isDealPartner(player, table, grudges, candidate));
}

// Seat labels mirror the strategic snapshot, with the deciding bot left out.
function partnerSeatLabel(game: TradeGame, player: TradeSeat, partner: TradeSeat) {
  const opponents = (game.players || []).filter(candidate => candidate.id !== player.id);
  const index = opponents.findIndex(candidate => candidate.id === partner.id);
  return index < 0 ? undefined : `opponent-${index + 1}`;
}

function groupOwnedBy(game: TradeGame, playerId: SeatId, group: string) {
  return (game.getGroupTiles(group) || []).filter(tile => tile.ownerId === playerId).length;
}

function giveCandidates(game: TradeGame, player: TradeSeat, owned: readonly GroupedDeed[], askTile: GroupedDeed) {
  return owned.filter(tile => {
    if (tile.group === askTile.group) return false;
    const total = (game.getGroupTiles(tile.group) || []).length;
    return groupOwnedBy(game, player.id, tile.group) <= total - 2;
  });
}

function collectGroupTradeCandidates(policies: LegacyTradePolicies, ctx: TradeContext, partner: TradeSeat, owned: readonly GroupedDeed[], out: ScoredTrade[]) {
  const { game } = ctx;
  const found = tradeTiles(game, partner).flatMap(askTile => groupAskCandidates(policies, ctx, partner, owned, askTile));
  found.sort((a, b) => b.score - a.score || b.strategicValue - a.strategicValue);
  out.push(...found.slice(0, 4));
}

function groupAskCandidates(policies: LegacyTradePolicies, ctx: TradeContext, partner: TradeSeat, owned: readonly GroupedDeed[], askTile: GroupedDeed) {
  const { game, player } = ctx;
  const held = groupOwnedBy(game, player.id, askTile.group);
  if (!held) return [];
  const completer = held === (game.getGroupTiles(askTile.group) || []).length - 1;
  const gives = giveCandidates(game, player, owned, askTile).map(tile => [tile]);
  // Cash alone can buy the last deed of a set; it never buys a partial stake.
  if (completer) gives.push([]);
  return gives
    .map(giveTiles => groupTradeCandidate(policies, ctx, partner, giveTiles, askTile))
    .filter((candidate): candidate is TradeCandidate => Boolean(candidate));
}

function groupTradeCandidate(policies: LegacyTradePolicies, ctx: TradeContext, partner: TradeSeat, giveTiles: readonly GroupedDeed[], askTile: GroupedDeed): TradeCandidate | null {
  const { game, ask, player } = ctx;
  const giveIndexes = giveTiles.map(tile => tile.index);
  const terms = offerTerms({ policies, game, player, partner, giveIndexes, requestIndexes: [askTile.index] });
  if (!terms) return null;
  const sets = tradeSetChanges(game, player.id, giveIndexes, [askTile.index]);
  return {
    // Include the give tile so distinct same-group offers have distinct ids.
    id: 'trade:' + partner.id + ':' + askTile.index + ':' + (giveIndexes.length ? giveIndexes.join('-') : 'cash'),
    kind: 'trade',
    toPlayerId: partner.id,
    toPlayerSeat: partnerSeatLabel(game, player, partner),
    givePropertyIndexes: giveIndexes,
    requestPropertyIndexes: [askTile.index],
    giveCash: terms.giveCash,
    requestCash: terms.requestCash,
    risk: 0.2,
    score: groupTradeScore(ask, { completesGroup: sets.completes.length > 0, breaksGroup: sets.breaks.length > 0 }),
    strategicValue: terms.botGain,
    partnerGain: terms.partnerGain
  };
}

function groupTradeScore(ask: TradeAsk, state: { completesGroup: boolean; breaksGroup: boolean }) {
  return ask.score + (state.completesGroup ? 28 : 0) - (state.breaksGroup ? 30 : 0);
}

function offerTerms(request: TradeQuoteRequest) {
  const { policies, game, player, partner, giveIndexes, requestIndexes } = request;
  if (policies.tradePairCoolingOff(player, policies.tradePairKey(partner.id, giveIndexes, requestIndexes), game.roundNumber)) return null;
  const terms = priceTradeTerms(request);
  if (!terms) return null;
  const trade = {
    fromPlayerId: player.id,
    toPlayerId: partner.id,
    givePropertyIndexes: giveIndexes,
    requestPropertyIndexes: requestIndexes,
    giveCash: terms.giveCash,
    requestCash: terms.requestCash
  };
  if (vetoTrade(game, trade, player.id).vetoed || vetoTrade(game, trade, partner.id).vetoed) return null;
  return terms;
}

function tradeMargin(game: TradeGame, requestIndexes: readonly number[]) {
  const face = requestIndexes.reduce((sum, index) => sum + deedValue(game, game.getTile(index)), 0);
  return Math.max(TRADE_MIN_NET_GAIN, Math.ceil(face / 10));
}

function portfolioAfterSwap(seat: TradeSeat, outgoing: readonly number[], incoming: readonly number[]) {
  return [...new Set([...(seat.properties || []).filter(index => !outgoing.includes(index)), ...incoming])];
}

// Positive net cash means the partner pays the bot. Completing either side's set
// bounds what the recipient of that set must pay.
function monopolyCashBounds(game: TradeGame, seats: { player: TradeSeat; partner: TradeSeat }, giveIndexes: readonly number[], requestIndexes: readonly number[]) {
  const handsSet = monopolyRequirement(game, giveIndexes, requestIndexes, seats.partner.id);
  const takesSet = monopolyRequirement(game, requestIndexes, giveIndexes, seats.player.id);
  return {
    floor: handsSet.givesMonopoly ? handsSet.needCash : -Infinity,
    ceiling: takesSet.givesMonopoly ? -takesSet.needCash : Infinity
  };
}

function affordableTradeCash(game: TradeGame, player: TradeSeat, partner: TradeSeat, net: number, policies: LegacyTradePolicies): TradeCash | null {
  const giveCash = Math.max(0, -net);
  const requestCash = Math.max(0, net);
  if (requestCash > Number(partner.cash || 0)) return null;
  if (giveCash > 0 && giveCash > Number(player.cash || 0) - policies.contractReserve(game)) return null;
  return { giveCash, requestCash };
}

function invalidTradeSetSwap({ game, player, partner, giveIndexes, requestIndexes }: TradeQuoteRequest) {
  if (!giveIndexes.length && !requestIndexes.length) return true;
  if (tradeSetChanges(game, player.id, giveIndexes, requestIndexes).breaks.length) return true;
  return tradeSetChanges(game, partner.id, requestIndexes, giveIndexes).breaks.length > 0;
}

// Prices a swap with the same portfolio model used for both seats. The partner
// is paid for its loss plus a margin, with monopoly premiums clamping cash both ways.
function priceTradeTerms(request: TradeQuoteRequest): TradePrice | null {
  const { policies, game, player, partner, giveIndexes, requestIndexes } = request;
  if (invalidTradeSetSwap(request)) return null;
  const botNext = portfolioAfterSwap(player, giveIndexes, requestIndexes);
  const partnerNext = portfolioAfterSwap(partner, requestIndexes, giveIndexes);
  const botDelta = portfolioValue(game, player.id, botNext) - portfolioValue(game, player.id, player.properties || []);
  const partnerDelta = portfolioValue(game, partner.id, partnerNext) - portfolioValue(game, partner.id, partner.properties || []);
  if (botDelta + partnerDelta < 2 * TRADE_MIN_NET_GAIN) return null;
  const { floor, ceiling } = monopolyCashBounds(game, { player, partner }, giveIndexes, requestIndexes);
  if (floor > ceiling) return null;
  const partnerShare = Math.min(Math.floor((botDelta + partnerDelta) / 2), tradeMargin(game, requestIndexes));
  const net = Math.max(floor, Math.min(ceiling, partnerDelta - partnerShare));
  const cash = affordableTradeCash(game, player, partner, net, policies);
  if (!cash) return null;
  const botGain = botDelta + net;
  const partnerGain = partnerDelta - net;
  if (botGain < TRADE_MIN_NET_GAIN || partnerGain < 0) return null;
  return { ...cash, botGain, partnerGain };
}

function tradePairs(tiles: readonly BotTile[]) {
  const pairs: [number, number][] = [];
  for (let i = 0; i < tiles.length; i += 1) {
    for (let j = i + 1; j < tiles.length; j += 1) pairs.push([tiles[i].index, tiles[j].index]);
  }
  return pairs;
}

// Two-for-two offers: the best priced pair of the first three deeds each side.
function richTradeCandidate(policies: LegacyTradePolicies, game: TradeGame, player: TradeSeat, partner: TradeSeat, owned: readonly BotTile[]): TradeCandidate[] {
  const requested = tradeTiles(game, partner).slice(0, 3);
  if (requested.length < 2) return [];
  let best: RichOffer | null = null;
  for (const giveIndexes of tradePairs(owned)) {
    for (const requestIndexes of tradePairs(requested)) {
      const terms = offerTerms({ policies, game, player, partner, giveIndexes, requestIndexes });
      if (terms && (!best || terms.botGain > best.terms.botGain)) best = { giveIndexes, requestIndexes, terms };
    }
  }
  if (!best) return [];
  const { terms } = best;
  return [{
    id: 'trade:rich:' + partner.id,
    kind: 'trade',
    rich: true,
    toPlayerId: partner.id,
    toPlayerSeat: partnerSeatLabel(game, player, partner),
    givePropertyIndexes: best.giveIndexes,
    requestPropertyIndexes: best.requestIndexes,
    giveCash: terms.giveCash,
    requestCash: terms.requestCash,
    risk: 0.3,
    score: Math.max(8, Math.min(24, 16 + Math.floor(Math.min(terms.botGain, terms.partnerGain) / 100))),
    strategicValue: terms.botGain,
    partnerGain: terms.partnerGain
  }];
}

export function createBotTradeCandidates(policies: LegacyTradePolicies) {
  return {
    canOfferTrade: (game: TradeMarketState, player: TradeSeat | null | undefined) => canOfferTrade(policies, game, player),
    tradeTiles,
    tradePartners,
    isDealPartner,
    collectGroupTradeCandidates: (ctx: TradeContext, partner: TradeSeat, owned: readonly GroupedDeed[], out: ScoredTrade[]) =>
      collectGroupTradeCandidates(policies, ctx, partner, owned, out),
    richTradeCandidate: (game: TradeGame, player: TradeSeat, partner: TradeSeat, owned: readonly BotTile[]) =>
      richTradeCandidate(policies, game, player, partner, owned)
  };
}

// Sponsorship domain policy: who may fund a pending sponsored purchase, when a request is dead, which seat owns the reaction, and the room action each seat takes.
// Pure decisions plus the injected room seam; botLogic.js owns the phase state machine.
// The loan-taint check in sponsorshipContributionAmount is the one gate every funder decision reads.
import { playerFinanceEnabled } from './financeRules.js';
import { isLivePlayer } from './playerPresence.js';
import { hasLoanBackedCash } from './loanLogic.js';


import type { BotActor, BotPlayer } from './botApiTypes.js';
import type { sponsorshipApi } from './sponsorshipApi.js';

type SeatId = BotActor['id'];
type GiftLedger = Record<SeatId, number>;
type SponsorshipSeat = BotActor & Partial<Pick<BotPlayer, 'cash' | 'bankLoan'>> & {
  lastSponsorRound?: number;
  sponsorLedger?: GiftLedger;
  sponsoredBy?: GiftLedger;
};
type MaybeSeat = SponsorshipSeat | null | undefined;
type FundingSnapshot = NonNullable<ReturnType<typeof sponsorshipApi.summarySponsoredPurchase>>;
type Contribution = Pick<FundingSnapshot['contributions'][number], 'sponsorId'> & { amount?: unknown };
type FundingRequest = Pick<FundingSnapshot, 'buyerId' | 'tileIndex'> &
  Partial<Pick<FundingSnapshot, 'id' | 'mode'>> & {
    buyerCash?: unknown;
    price?: unknown;
    createdAt?: unknown;
    createdRound?: unknown;
    contributions?: readonly Contribution[] | null;
  };
type MaybeRequest = FundingRequest | null | undefined;
type LiveOffer = { playerId?: SeatId | null; tileIndex?: number | null; price?: unknown };
type TilePrice = { price?: unknown };
type MaybeTile = TilePrice | null | undefined;

interface SponsorshipGame {
  settings?: { playerFinance?: unknown } | null;
  roundNumber?: number;
  players?: readonly SponsorshipSeat[] | null;
  pendingSponsoredPurchase?: MaybeRequest;
  pendingPurchaseOffer?: LiveOffer | null;
  auction?: unknown;
  pendingTrade?: unknown;
  pendingPlayerContract?: unknown;
  getPlayerById?(id: SeatId): MaybeSeat;
  getTile?(index: number): MaybeTile;
}
type SponsorshipCommands = Pick<typeof sponsorshipApi, 'acceptSponsoredPurchase' | 'declineSponsoredPurchase' | 'contributeToSponsoredPurchase'>;
type ActionResult = ReturnType<SponsorshipCommands[keyof SponsorshipCommands]> | null | undefined;
interface SponsorshipRoom {
  game: SponsorshipCommands;
  runBotAction(id: SeatId, action: (actor: string) => ActionResult): ActionResult;
}
type Choice = { choiceId?: string };

// A sponsor keeps this much cash in reserve before gifting.
export const SPONSORSHIP_RESERVE_CASH = 180;

// A bot buyer waits this long (wall clock) for a human to fund an open request
// that no bot can fund. The round cannot advance while a request is open, so the
// round-based death rule alone would never fire.
export const SPONSORSHIP_HUMAN_WINDOW_MS = 30_000;

function sponsorshipContributed(sponsorship: FundingRequest) {
  return (sponsorship.contributions || []).reduce((sum, entry) => sum + Number(entry.amount || 0), 0);
}

// Cash still missing after the buyer's own cash and every reserved contribution.
export function sponsorshipShortfall(game: SponsorshipGame, sponsorship: FundingRequest, cash: unknown) {
  const tile = typeof game.getTile === 'function' ? game.getTile(Number(sponsorship.tileIndex)) : null;
  return Math.max(0, Number(tile?.price || sponsorship.price || 0) - Number(cash || 0) - sponsorshipContributed(sponsorship));
}

function alreadyContributed(sponsorship: FundingRequest, sponsorId: SeatId) {
  return (sponsorship.contributions || []).some(entry => entry.sponsorId === sponsorId);
}

function sponsorshipRoundGated(game: SponsorshipGame, bot: SponsorshipSeat) {
  return Number.isFinite(Number(game?.roundNumber)) && bot.lastSponsorRound === game.roundNumber;
}

// One gift per human buyer ever, unless that buyer has funded back.
function sponsorshipGiftGated(bot: SponsorshipSeat, buyer: MaybeSeat) {
  if (!buyer || buyer.isBot) return false;
  const giftedBefore = (bot.sponsorLedger || {})[buyer.id] > 0;
  const reciprocated = (bot.sponsoredBy || {})[buyer.id] > 0;
  return giftedBefore && !reciprocated;
}

function sponsorshipBuyerCash(buyer: MaybeSeat, sponsorship: FundingRequest) {
  return buyer ? Number(buyer.cash || 0) : Number(sponsorship.buyerCash || 0);
}

// The server refuses sponsor contributions while any of these is open
// (sponsorshipApi.js hasTableObligation), so a bot may not size or claim one.
function tableObligationOpen(game: SponsorshipGame) {
  return Boolean(game?.auction || game?.pendingTrade || game?.pendingPlayerContract);
}

// What a seat could give to this request. Request-independent gates live here,
// so the funder liveness checks below do not see a transient table obligation.
function sponsorshipFundingAmount(game: SponsorshipGame, sponsorship: MaybeRequest, bot: MaybeSeat) {
  if (!playerFinanceEnabled(game)) return 0;
  if (!sponsorship || !bot || bot.id === sponsorship.buyerId) return 0;
  // An equity request is an investment, not a gift: funding it buys the investor
  // a temporary rent share of the tile at a price the buyer chose. The gift sizing
  // below knows nothing about that price, so bots never fund these.
  if (sponsorship.mode === 'equity') return 0;
  if (alreadyContributed(sponsorship, bot.id)) return 0;
  const buyer = typeof game.getPlayerById === 'function' ? game.getPlayerById(sponsorship.buyerId) : null;
  if (sponsorshipRoundGated(game, bot)) return 0;
  if (sponsorshipGiftGated(bot, buyer)) return 0;
  // The server rejects loan-backed sponsorship cash (sponsorshipApi.js), so a loaned bot must never be sized as a funder: it would
  // burn every turn on a sure rejection, never advance lastSponsorRound, and keep a dead request alive as a live funder forever.
  // The casino, contract and market collectors apply the same guard.
  if (hasLoanBackedCash(bot)) return 0;
  const needed = sponsorshipShortfall(game, sponsorship, sponsorshipBuyerCash(buyer, sponsorship));
  const available = Math.max(0, Math.floor(Number(bot.cash || 0) - SPONSORSHIP_RESERVE_CASH));
  return Math.min(needed, available);
}

export function sponsorshipContributionAmount(game: SponsorshipGame, bot: MaybeSeat) {
  if (tableObligationOpen(game)) return 0;
  return sponsorshipFundingAmount(game, game?.pendingSponsoredPurchase, bot);
}

// Would this bot fund a request from `buyer` right now? Used before a request
// exists, so only the request-independent gates apply (identity, round and gift
// throttles, loan-backed cash, and the reserve).
export function sponsorCanFundBuyer(game: SponsorshipGame, sponsor: MaybeSeat, buyer: MaybeSeat) {
  if (!playerFinanceEnabled(game)) return false;
  if (!sponsor?.isBot || !buyer || sponsor.id === buyer.id) return false;
  if (sponsorshipRoundGated(game, sponsor)) return false;
  if (sponsorshipGiftGated(sponsor, buyer)) return false;
  if (hasLoanBackedCash(sponsor)) return false;
  return Number(sponsor.cash || 0) - SPONSORSHIP_RESERVE_CASH > 0;
}

function sponsorshipAgedOneRound(game: SponsorshipGame, sponsorship: FundingRequest) {
  const createdRound = Number(sponsorship.createdRound);
  return Number.isFinite(createdRound) && Number(game?.roundNumber) > createdRound + 1;
}

// A sponsorship request is dead when the shortfall persists, a full round
// has passed (humans had their chance), and no live bot can fund it.
// Canceling refunds contributors and unblocks the purchase resolution.
function sponsorshipDead(game: SponsorshipGame, bot: MaybeSeat, sponsorship: MaybeRequest) {
  if (!sponsorship || sponsorship.buyerId !== bot?.id) return false;
  if (sponsorshipShortfall(game, sponsorship, bot.cash) <= 0) return false;
  if (!sponsorshipAgedOneRound(game, sponsorship)) return false;
  return sponsorshipFunders(game, sponsorship).length === 0;
}

function sponsorshipHumanWindowElapsed(sponsorship: FundingRequest) {
  const createdAt = Number(sponsorship.createdAt);
  if (!Number.isFinite(createdAt)) return false;
  return Date.now() - createdAt >= SPONSORSHIP_HUMAN_WINDOW_MS;
}

function livePlayers(game: SponsorshipGame): SponsorshipSeat[] {
  return Array.isArray(game?.players) ? game.players.filter(isLivePlayer) : [];
}

function sponsorshipFunderCandidate(game: SponsorshipGame, sponsorship: FundingRequest, player: MaybeSeat) {
  if (!player?.isBot) return false;
  if (!isLivePlayer(player)) return false;
  if (alreadyContributed(sponsorship, player.id)) return false;
  // A loan-tainted seat fails the amount gate above, so it can never be counted
  // as the live funder that keeps a request alive.
  return sponsorshipFundingAmount(game, sponsorship, player) > 0;
}

// A human can give while they hold cash, have not already given, and are not
// loan-backed (sponsorshipApi.js contribution checks).
function humanCanFundSponsorship(sponsorship: FundingRequest, bot: SponsorshipSeat, live: readonly SponsorshipSeat[]) {
  return live.some(player => !player.isBot && player.id !== bot.id
    && Number(player.cash || 0) > 0 && !hasLoanBackedCash(player) && !alreadyContributed(sponsorship, player.id));
}

function sponsorshipFunders(game: SponsorshipGame, sponsorship: FundingRequest) {
  return (game.players || []).filter(player => sponsorshipFunderCandidate(game, sponsorship, player));
}

function botCanFundSponsorship(game: SponsorshipGame, sponsorship: FundingRequest, bot: SponsorshipSeat, live: readonly SponsorshipSeat[]) {
  return live.some(player => player.id !== bot.id && sponsorshipFunderCandidate(game, sponsorship, player));
}

// Buyer-side cancel policy shared by dispatch, actor gating and both executors: covered requests accept; dead or unfundable ones are
// declined so the purchase resolves. Humans with cash get a full round to fund first. When nobody can contribute at all, the request is
// cancelled at once, since the round cannot advance while a request is open and aging alone would park the table forever.
export function sponsorshipBuyerShouldCancel(game: SponsorshipGame, bot: MaybeSeat, sponsorship: MaybeRequest, needed: number | null = null) {
  if (!sponsorship || sponsorship.buyerId !== bot?.id) return false;
  const shortfall = needed ?? sponsorshipShortfall(game, sponsorship, bot.cash);
  if (shortfall <= 0) return false;
  if (sponsorshipDead(game, bot, sponsorship)) return true;
  const live = livePlayers(game);
  if (botCanFundSponsorship(game, sponsorship, bot, live)) return false;
  // No bot can fund it: cancel at once when no human can either, otherwise once
  // the humans have had their window.
  return !humanCanFundSponsorship(sponsorship, bot, live) || sponsorshipHumanWindowElapsed(sponsorship);
}

function sponsorshipBuyerActor(game: SponsorshipGame, bot: SponsorshipSeat, sponsorship: FundingRequest) {
  const needed = sponsorshipShortfall(game, sponsorship, bot.cash);
  if (sponsorship.contributions?.length && needed <= 0) return true;
  return sponsorshipBuyerShouldCancel(game, bot, sponsorship, needed);
}

function actorEligible(bot: SponsorshipSeat) {
  if (bot.bankrupt) return false;
  return !bot.disconnected;
}

export function isSponsorshipActor(game: SponsorshipGame, bot: MaybeSeat) {
  const sponsorship = game.pendingSponsoredPurchase;
  if (!sponsorship) return false;
  if (!bot) return false;
  if (!actorEligible(bot)) return false;
  if (sponsorship.buyerId === bot.id) return sponsorshipBuyerActor(game, bot, sponsorship);
  // Gated sponsors (round-capped, unreciprocated) must not claim the seat:
  // a zero-amount contributor would no-op forever without changing state.
  return !alreadyContributed(sponsorship, bot.id) && sponsorshipContributionAmount(game, bot) > 0;
}

function sponsorshipContributionsSorted(request: FundingRequest) {
  return (request.contributions || []).map(entry => ({
    sponsorId: entry.sponsorId || null,
    amount: Math.max(0, Number(entry.amount) || 0)
  })).sort((left, right) => String(left.sponsorId).localeCompare(String(right.sponsorId)) || left.amount - right.amount);
}

// Key order is part of the identity string: request keys, then actor keys,
// then the live purchase offer, so a reshuffle would revalidate every turn.
function sponsorshipRequestIdentity(request: FundingRequest, buyer: MaybeSeat, tile: MaybeTile) {
  return {
    id: request.id ?? null,
    createdAt: request.createdAt ?? null,
    createdRound: request.createdRound ?? null,
    buyerId: request.buyerId,
    buyerCash: buyer ? Number(buyer.cash) || 0 : Number(request.buyerCash) || 0,
    buyerLive: buyer ? !buyer.bankrupt && !buyer.disconnected : false,
    tileIndex: request.tileIndex,
    price: Number(request.price) || 0,
    tilePrice: Number(tile?.price) || 0,
    contributions: sponsorshipContributionsSorted(request)
  };
}

function sponsorshipActorIdentity(game: SponsorshipGame, bot: SponsorshipSeat, request: FundingRequest) {
  return {
    roundNumber: Number(game.roundNumber) || 0,
    actorId: bot.id,
    actorCash: Number(bot.cash) || 0,
    actorLastSponsorRound: bot.lastSponsorRound ?? null,
    actorSponsorLedger: Number(bot.sponsorLedger?.[request.buyerId]) || 0,
    actorSponsoredBy: Number(bot.sponsoredBy?.[request.buyerId]) || 0,
    actorLive: !bot.bankrupt && !bot.disconnected
  };
}

function purchaseOfferIdentity(purchaseOffer: LiveOffer | null | undefined) {
  return {
    purchaseOffer: purchaseOffer ? {
      playerId: purchaseOffer.playerId ?? null,
      tileIndex: purchaseOffer.tileIndex ?? null,
      price: Number(purchaseOffer.price) || 0
    } : null
  };
}

export function sponsorshipChoiceIdentity(game: SponsorshipGame, bot: SponsorshipSeat) {
  const request = game?.pendingSponsoredPurchase;
  if (!request) return null;
  const buyer = typeof game.getPlayerById === 'function' ? game.getPlayerById(request.buyerId) : null;
  const tile = typeof game.getTile === 'function' ? game.getTile(Number(request.tileIndex)) : null;
  return JSON.stringify({
    ...sponsorshipRequestIdentity(request, buyer, tile),
    ...sponsorshipActorIdentity(game, bot, request),
    ...purchaseOfferIdentity(game.pendingPurchaseOffer)
  });
}

function recordSponsorGifts(bot: SponsorshipSeat, incoming: readonly Contribution[]) {
  bot.sponsoredBy = bot.sponsoredBy || {};
  for (const entry of incoming) {
    bot.sponsoredBy[entry.sponsorId] = (bot.sponsoredBy[entry.sponsorId] || 0) + Math.max(0, Number(entry.amount) || 0);
  }
}

function acceptSponsoredPurchase(room: SponsorshipRoom, bot: SponsorshipSeat, game: SponsorshipGame) {
  // Record who funded me before the accept clears the request: future
  // gifts to them are reciprocated, not farmed.
  const incoming = (game.pendingSponsoredPurchase?.contributions || []).slice();
  const result = room.runBotAction(bot.id, actor => room.game.acceptSponsoredPurchase(actor));
  if (result?.success !== false) recordSponsorGifts(bot, incoming);
  return result;
}

function recordSponsorLedger(bot: SponsorshipSeat, game: SponsorshipGame, sponsorship: FundingRequest, amount: number) {
  bot.sponsorLedger = bot.sponsorLedger || {};
  bot.sponsorLedger[sponsorship.buyerId] = (bot.sponsorLedger[sponsorship.buyerId] || 0) + amount;
  if (Number.isFinite(Number(game?.roundNumber))) bot.lastSponsorRound = game.roundNumber;
}

function contributeAsSponsor(room: SponsorshipRoom, bot: SponsorshipSeat, game: SponsorshipGame) {
  const sponsorship = game.pendingSponsoredPurchase;
  const amount = sponsorshipContributionAmount(game, bot);
  const result = room.runBotAction(bot.id, actor => room.game.contributeToSponsoredPurchase(actor, { amount }));
  if (result?.success !== false && sponsorship) recordSponsorLedger(bot, game, sponsorship, amount);
  return result;
}

function declineSponsorship(room: SponsorshipRoom, bot: SponsorshipSeat) {
  return room.runBotAction(bot.id, actor => room.game.declineSponsoredPurchase(actor));
}

export function runSponsorshipChoice(room: SponsorshipRoom, bot: SponsorshipSeat, game: SponsorshipGame, candidate: Choice) {
  const sponsorship = game.pendingSponsoredPurchase;
  if (sponsorship?.buyerId === bot.id && sponsorshipBuyerShouldCancel(game, bot, sponsorship)) {
    return declineSponsorship(room, bot);
  }
  if (candidate.choiceId === 'accept') return acceptSponsoredPurchase(room, bot, game);
  if (candidate.choiceId === 'contribute') return contributeAsSponsor(room, bot, game);
  return { success: true, noEmit: true, botDecision: { reasonCode: 'sponsorship-wait' } };
}

function runBuyerSponsorshipPhase(room: SponsorshipRoom, bot: SponsorshipSeat, game: SponsorshipGame, sponsorship: FundingRequest) {
  if (sponsorshipBuyerShouldCancel(game, bot, sponsorship)) return declineSponsorship(room, bot);
  const needed = sponsorshipShortfall(game, sponsorship, bot.cash);
  if (sponsorship.contributions?.length && needed <= 0) return acceptSponsoredPurchase(room, bot, game);
  return { success: true, noEmit: true };
}

function runSponsorContributionPhase(room: SponsorshipRoom, bot: SponsorshipSeat, game: SponsorshipGame, sponsorship: MaybeRequest) {
  const amount = sponsorshipContributionAmount(game, bot);
  if (!(amount > 0)) return { success: true, noEmit: true };
  const result = room.runBotAction(bot.id, actor => room.game.contributeToSponsoredPurchase(actor, { amount }));
  if (result?.success !== false && sponsorship) recordSponsorLedger(bot, game, sponsorship, amount);
  return result;
}

export function runSponsorshipPhase(room: SponsorshipRoom, bot: SponsorshipSeat, game: SponsorshipGame) {
  const sponsorship = game.pendingSponsoredPurchase;
  if (sponsorship?.buyerId === bot.id) return runBuyerSponsorshipPhase(room, bot, game, sponsorship);
  return runSponsorContributionPhase(room, bot, game, sponsorship);
}

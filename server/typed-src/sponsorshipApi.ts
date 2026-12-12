// Sponsored purchases: a voluntary, escrowed contribution that can only settle into the currently open bank purchase offer.
// Contributions are reserved at once, then atomically returned or folded into the buyer's purchase. No debt or equity relationship is created.
import crypto from 'crypto';
import { playerFinanceEnabled } from './financeRules.js';
import { CONTRACT_RULES_VERSION, RENT_SHARE_VERSION, DEFAULT_RENT_SHARE_ROUNDS, FINANCE_DISABLED_ERROR, LEGACY_PENDING_ERROR, rentShareDeedType, newContractTermsError, deedHasShareInterest } from './rentShareRules.js';
import { normalizeRequestId } from '../requestId.js';
import { hasLoanBackedCash } from './loanLogic.js';


import type { LifecycleContract, LifecyclePlayer } from './contractLifecycle.js';
import type { ContractOffer } from './rentShareRules.js';

type SeatId = LifecyclePlayer['id'];
type ContractId = LifecycleContract['id'];
type SponsorshipMode = 'gift' | 'equity';
type SponsorshipPayload = ContractOffer & {
  mode?: unknown;
  sharePct?: unknown;
  requestId?: unknown;
  contributionId?: unknown;
  amount?: unknown;
};
type Contribution = { sponsorId: SeatId; sponsorName?: string; amount: number };
type EquityShare = { holderId: SeatId; share: number; contractId: ContractId; control?: string; rentShareVersion?: number };
type SponsorPlayer = Pick<LifecyclePlayer, 'id' | 'nickname' | 'cash' | 'bankrupt'> & {
  disconnected?: boolean;
  bankLoan?: { status: string } | null;
  properties: number[];
  playerContractIds: ContractId[];
  boughtDuringHousingBubble?: boolean;
  zeroCashReached?: boolean;
  fullGroups: Set<string>;
};
type SponsorTile = {
  index: number;
  name: string;
  type: string;
  price?: number;
  ownerId?: SeatId | null;
  purchasePricePaid?: number | null;
  mortgaged?: boolean;
  houseCount?: number;
  equityShares?: EquityShare[] | null;
};
type PurchaseTile = SponsorTile & { price: number };
type MaybePlayer = SponsorPlayer | null | undefined;
type MaybeTile = SponsorTile | null | undefined;
type PurchaseOffer = { playerId: SeatId; tileIndex: number };
type EscrowBase = {
  id: string;
  rulesVersion?: number;
  rentShareVersion?: number;
  buyerId: SeatId;
  buyerName: string;
  tileIndex: number;
  tileName: string;
  price: number;
  requestId?: string | null;
  contributions: Contribution[];
  createdAt: number;
  createdRound: number;
};
type EscrowTerms =
  | { mode: 'gift'; sharePct: null; durationRounds?: undefined }
  | { mode: 'equity'; sharePct: number; durationRounds: number };
type SponsorEscrow = EscrowBase & {
  // A checkpoint can contain a legacy gift without a mode or a rules version.
  mode?: SponsorshipMode;
  sharePct?: number | null;
  durationRounds?: number;
};
type Context = { sponsorship: SponsorEscrow | null; buyer: MaybePlayer; tile: MaybeTile };
type OpenContext = { sponsorship: SponsorEscrow; buyer: SponsorPlayer; tile: SponsorTile };
type OfferContext = Context & { sponsorship: SponsorEscrow; tile: PurchaseTile };
type SponsorContract = Pick<LifecycleContract, 'id' | 'kind' | 'status' | 'propertyIndex' | 'expiresRound'> & {
  equityShare?: number;
  conversionShare?: number;
};
type SponsoredEquityContract = SponsorContract & {
  kind: 'equity';
  status: 'active';
  rulesVersion: number;
  rentShareVersion: number;
  fromPlayerId: SeatId;
  toPlayerId: SeatId;
  amount: number;
  propertyIndex: number;
  equityShare: number;
  equityControl: 'passive';
  permanent: false;
  expiresRound: number;
  durationRounds: number;
  createdRound: number;
  acceptedRound: number;
};
type SponsorshipError = { error: string; stale?: boolean };
type Checked<T> = (T & { error?: never; stale?: never }) | (SponsorshipError & Partial<Record<keyof T, never>>);
type AcceptedContributions = { contributions: Contribution[]; total: number };
type Failure = { success: false; error: string };
type Accepted = { success: true; purchased: true; contributionTotal: number; rulesVersion: number };
type FundingUpdate = { success: true; sponsorship: ReturnType<typeof sponsorshipSummary> | null };
type CancelResult = { success: true; canceled: true };
// This map also holds unrelated contract action entries and legacy refusals.
type PurchaseReplay = Accepted | LegacyReplayError;
type LegacyReplayError = { error: string; success?: false; rulesVersion?: number };
type ReplayEntry = Partial<Failure> & {
  amount?: number;
  amounts?: number[];
  sponsorId?: SeatId;
  sponsorshipId?: string | null;
  result?: PurchaseReplay;
  rulesVersion?: number;
};
interface SponsorshipDependencies {
  started: boolean;
  settings?: { playerFinance?: unknown } | null;
  currentPlayerId?: SeatId | null;
  roundNumber: number;
  pendingPurchaseOffer: PurchaseOffer | null;
  pendingSponsoredPurchase: SponsorEscrow | null;
  auction?: unknown;
  pendingTrade?: unknown;
  pendingPlayerContract?: SponsorContract | null;
  playerContracts: SponsorContract[];
  contractTransactions?: Map<string, ReplayEntry> | null;
  awaitingEndTurn?: boolean;
  hasRolled?: boolean;
  extraRollPending?: boolean;
  turnAllowsExtraRoll?: boolean;
  getPlayerById(id: SeatId): MaybePlayer;
  getPlayerBySocket(id: string): MaybePlayer;
  getTile(index: number): MaybeTile;
  hasPendingDebt?(id: SeatId): boolean;
  pendingDebtAmountFor?(id: SeatId): number;
  acceptPurchaseOffer(player: SponsorPlayer, tile: PurchaseTile): void;
  feedMessage(message: string): void;
}
interface SponsorshipMethods {
  requestPurchaseSponsorship(socketId: string, payload?: SponsorshipPayload): FundingUpdate | Failure;
  contributeToSponsoredPurchase(socketId: string, payload?: SponsorshipPayload): FundingUpdate | Failure;
  withdrawSponsoredPurchase(socketId: string): FundingUpdate | Failure;
  acceptSponsoredPurchase(socketId: string, payload?: SponsorshipPayload): Accepted | Failure;
  declineSponsoredPurchase(socketId: string): CancelResult | Failure;
  cancelSponsoredPurchase(): boolean;
  clearSponsoredPurchaseForPlayer(playerId: SeatId): boolean;
  summarySponsoredPurchase(): FundingUpdate['sponsorship'];
}
type Game = SponsorshipDependencies & SponsorshipMethods;
type Rollback = ReturnType<typeof captureSponsoredRollback>;
type Settlement = {
  game: Game; buyer: SponsorPlayer; ctx: OfferContext; contributions: Contribution[];
  rollback: Rollback; total: number; excess: number;
};
type Refund = { game: Game; buyer: SponsorPlayer; contributions: Contribution[]; total: number; excess: number };
type EquityTerms = { investor: SponsorPlayer; sharePct: number; durationRounds: number };

function positiveWhole(value: unknown) {
  const amount = Math.floor(Number(value));
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
}

function livePlayer(player: MaybePlayer): player is SponsorPlayer {
  return Boolean(player) && !player!.bankrupt && !player!.disconnected;
}

function sponsorshipApiContext(game: Game, sponsorship = game.pendingSponsoredPurchase): Context {
  if (!sponsorship) return { sponsorship: null, buyer: null, tile: null };
  return {
    sponsorship,
    buyer: game.getPlayerById(sponsorship.buyerId),
    tile: game.getTile(Number(sponsorship.tileIndex))
  };
}

function sponsorshipRequestCheck(game: Game, buyer: MaybePlayer, offer: PurchaseOffer | null): Checked<{ tile: PurchaseTile }> {
  const buyerError = sponsorshipBuyerError(game, buyer);
  if (buyerError) return { error: buyerError };
  if (!offer || offer.playerId !== buyer!.id) return { error: 'There is no open purchase to sponsor.' };
  if (game.pendingSponsoredPurchase) return { error: 'A sponsorship request is already open.' };
  const tile = game.getTile(Number(offer.tileIndex));
  const tileError = purchaseTileError(tile);
  if (tileError) return { error: tileError };
  // A sponsorship with no remaining need cannot be funded and would still
  // hold the table at the end-turn gate, so it is never opened.
  if (remainingSponsorshipNeed(tile!.price!, buyer!.cash, 0) <= 0) return { error: 'You can already afford this purchase.' };
  return { tile: tile as PurchaseTile };
}

function sponsorshipBuyerError(game: Game, buyer: MaybePlayer) {
  if (!buyer || !livePlayer(buyer)) return 'Sponsorship is unavailable.';
  if (buyer.id !== game.currentPlayerId) return 'There is no open purchase to sponsor.';
  return '';
}

function purchaseTileError(tile: MaybeTile) {
  if (!tile || tile.ownerId !== null) return 'That property is no longer available.';
  if (!Number.isInteger(tile.price) || tile.price! < 1) return 'That property has an invalid purchase price.';
  return '';
}

function materializedEquityShare(tile: SponsorTile) {
  return (tile.equityShares || []).reduce((sum, entry) => sum + Math.max(0, Number(entry?.share) || 0), 0);
}

function materializedContractIds(tile: SponsorTile) {
  return new Set((tile.equityShares || []).map(entry => entry?.contractId).filter(Boolean));
}

function contractEquityShare(game: Game, tile: SponsorTile, materializedIds: Set<ContractId>) {
  return (game.playerContracts || []).reduce((sum, contract) => {
    if (materializedIds.has(contract.id)) return sum;
    if (Number(contract.propertyIndex) !== Number(tile.index)) return sum;
    if (!isEquityContract(contract)) return sum;
    return sum + Math.max(0, Number(contract.equityShare || contract.conversionShare) || 0);
  }, 0);
}

function isEquityContract(contract: SponsorContract) {
  return ['active', 'due', 'converted'].includes(contract.status) && ['equity', 'hybrid'].includes(contract.kind);
}

function pendingEquityShare(game: Game, tile: SponsorTile) {
  const pending = game.pendingPlayerContract;
  if (!pending || Number(pending.propertyIndex) !== Number(tile.index)) return 0;
  if (!['equity', 'hybrid'].includes(pending.kind)) return 0;
  return Math.max(0, Number(pending.equityShare || pending.conversionShare) || 0);
}

function equityShareTotal(game: Game, tile: SponsorTile) {
  const materializedIds = materializedContractIds(tile);
  return materializedEquityShare(tile)
    + contractEquityShare(game, tile, materializedIds)
    + pendingEquityShare(game, tile);
}

function normalizedEquityShare(game: Game, tile: SponsorTile, rawShare: unknown) {
  const sharePct = Number(rawShare);
  if (!isValidEquityShare(sharePct)) return null;
  if (deedHasShareInterest(game, tile) || equityShareTotal(game, tile) > 0) return null;
  return sharePct;
}

function isValidEquityShare(sharePct: number) {
  if (!Number.isInteger(sharePct)) return false;
  return sharePct >= 5 && sharePct <= 100;
}

function contributionCheck(game: Game, sponsor: MaybePlayer, ctx: Context, payload: SponsorshipPayload): Checked<{ amount: number }> {
  const accessError = contributionAccessError(game, sponsor, ctx);
  if (accessError) return { error: accessError.error, stale: accessError.stale };
  const amount = positiveWhole(payload.amount);
  if (!amount) return { error: 'Enter a whole-dollar contribution.' };
  // The access check established a live sponsor and a complete open offer.
  const contributed = ctx.sponsorship!.contributions.reduce((sum, entry) => sum + entry.amount, 0);
  const needed = remainingSponsorshipNeed(ctx.tile!.price!, ctx.buyer!.cash, contributed);
  const termsError = contributionTermsError(sponsor!, amount, needed);
  if (termsError) return { error: termsError };
  return { amount };
}

function contributionAccessError(game: Game, sponsor: MaybePlayer, ctx: Context): SponsorshipError | null {
  const contextError = contributionContextError(ctx);
  if (contextError) return contextError;
  if (!livePlayer(sponsor)) return { error: 'Sponsorship is unavailable.' };
  if (hasLoanBackedCash(sponsor)) return { error: 'Loan-backed cash cannot fund sponsorships.' };
  if (hasTableObligation(game)) return { error: 'Resolve the table obligation before sponsoring.' };
  if (playerHasPendingDebt(game, sponsor.id)) return { error: 'Settle your debt before sponsoring.' };
  if (playerHasPendingDebt(game, ctx.buyer!.id)) return { error: 'The buyer must settle their debt before sponsoring.' };
  if (sponsor.id === ctx.buyer!.id) return { error: 'The buyer cannot sponsor their own purchase.' };
  if (equitySponsorLimitReached(ctx.sponsorship!, sponsor.id)) return { error: 'Rent-share purchases allow one investor.' };
  // The lone equity investor may top up a partial contribution; gifts stay one-shot.
  if (ctx.sponsorship!.mode !== 'equity' && alreadyContributed(ctx.sponsorship!, sponsor.id)) return { error: 'You already contributed to this sponsorship.' };
  return null;
}

function contributionContextError(ctx: Context): SponsorshipError | null {
  if (!ctx.sponsorship) return { error: 'That sponsorship is no longer available.', stale: true };
  if (!ctx.buyer) return { error: 'That sponsorship is no longer available.', stale: true };
  if (!ctx.tile || ctx.tile.ownerId !== null) {
    return { error: 'That sponsorship is no longer available.', stale: true };
  }
  return null;
}

function hasTableObligation(game: Game) {
  return Boolean(game.auction || game.pendingTrade || game.pendingPlayerContract);
}

// The head claim plus everything queued behind it: a seat that owes money
// cannot fund or settle a sponsorship.
function playerHasPendingDebt(game: Game, playerId: SeatId | null | undefined) {
  if (!playerId) return false;
  if (typeof game.hasPendingDebt === 'function') return game.hasPendingDebt(playerId);
  if (typeof game.pendingDebtAmountFor === 'function') return game.pendingDebtAmountFor(playerId) > 0;
  return false;
}

function equitySponsorLimitReached(sponsorship: SponsorEscrow, sponsorId: SeatId) {
  if (sponsorship.mode !== 'equity') return false;
  return sponsorship.contributions.some(entry => entry.sponsorId !== sponsorId);
}

function alreadyContributed(sponsorship: SponsorEscrow, sponsorId: SeatId) {
  return sponsorship.contributions.some(entry => entry.sponsorId === sponsorId);
}

function remainingSponsorshipNeed(price: number, buyerCash: number, contributed: number) {
  return Math.max(0, price - buyerCash - contributed);
}

function contributionTermsError(sponsor: SponsorPlayer, amount: number, needed: number) {
  if (amount > needed) return `The remaining sponsorship need is $${needed}.`;
  if (sponsor.cash < amount) return 'You do not have enough available cash.';
  return '';
}

function acceptanceOfferError(game: Game, buyer: MaybePlayer, ctx: Context): SponsorshipError | null {
  const identityError = acceptanceBuyerError(buyer, ctx.sponsorship);
  if (identityError) return identityError;
  if (!livePlayer(buyer)) return { error: 'The sponsored purchase is no longer available.', stale: true };
  if (playerHasPendingDebt(game, buyer.id)) return { error: 'Settle your debt before accepting this sponsorship.' };
  const offerError = matchingPurchaseOfferError(game, buyer, ctx.tile);
  if (offerError) return offerError;
  if (invalidSponsorshipPrice(ctx.tile!, ctx.sponsorship!)) {
    return { error: 'That property has an invalid or changed purchase price.', stale: true };
  }
  return null;
}

function acceptanceBuyerError(buyer: MaybePlayer, sponsorship: SponsorEscrow | null): SponsorshipError | null {
  if (!buyer) return { error: 'Only the sponsored buyer can accept this request.' };
  if (!sponsorship || sponsorship.buyerId !== buyer.id) return { error: 'Only the sponsored buyer can accept this request.' };
  return null;
}

function matchingPurchaseOfferError(game: Game, buyer: SponsorPlayer, tile: MaybeTile): SponsorshipError | null {
  if (!tile) return { error: 'That property is no longer available.', stale: true };
  if (tile.ownerId !== null) return { error: 'That property is no longer available.', stale: true };
  const offer = game.pendingPurchaseOffer;
  if (!offer) return { error: 'That property is no longer available.', stale: true };
  if (offer.playerId !== buyer.id) return { error: 'That property is no longer available.', stale: true };
  if (Number(offer.tileIndex) !== Number(tile.index)) return { error: 'That property is no longer available.', stale: true };
  return null;
}

function invalidSponsorshipPrice(tile: SponsorTile, sponsorship: SponsorEscrow) {
  if (!Number.isInteger(tile.price)) return true;
  if (tile.price! < 1) return true;
  return Number(sponsorship.price) !== Number(tile.price);
}

function availableContributionsError(game: Game, contributions: Contribution[]): SponsorshipError | null {
  if (!contributions.length) return { error: 'Wait for at least one sponsor.' };
  const unavailableSponsor = contributions.some(entry => !livePlayer(game.getPlayerById(entry.sponsorId)));
  if (unavailableSponsor) return { error: 'A sponsor is no longer available; the request was canceled.', stale: true };
  return null;
}

function equityAcceptanceError(game: Game, tile: PurchaseTile, sponsorship: SponsorEscrow, contributions: Contribution[]): SponsorshipError | null {
  if (contributions.length !== 1) return { error: 'Wait for one investor.' };
  const investor = game.getPlayerById(contributions[0].sponsorId);
  if (!livePlayer(investor)) return { error: 'The investor is no longer available; the request was canceled.', stale: true };
  if (!normalizedEquityShare(game, tile, sponsorship.sharePct)) return { error: 'Choose an unshared deed and a rent share from 5% to 100%.' };
  return null;
}

function requestedSponsorshipTerms(game: Game, tile: PurchaseTile, payload: SponsorshipPayload): Checked<EscrowTerms> {
  const error = newContractTermsError({ ...payload, kind: payload.mode === 'equity' ? 'equity' : 'loan' });
  if (error) return { error };
  if (payload.mode != null && !(['gift', 'equity'] as readonly unknown[]).includes(payload.mode)) {
    return { error: 'Choose a supported sponsorship mode.' };
  }
  const mode = payload.mode === 'equity' ? 'equity' : 'gift';
  if (mode !== 'equity') return { mode, sharePct: null };
  if (!rentShareDeedType(tile)) return { error: 'Rent share funding needs a buyable deed.' };
  const sharePct = normalizedEquityShare(game, tile, payload.sharePct);
  if (sharePct == null) return { error: 'Choose an unshared deed and a rent share from 5% to 100%.' };
  return { mode, sharePct, durationRounds: payload.durationRounds == null ? DEFAULT_RENT_SHARE_ROUNDS : Number(payload.durationRounds) };
}

function newSponsorshipRecord({ buyer, tile, terms, payload, roundNumber }: { buyer: SponsorPlayer; tile: PurchaseTile; terms: EscrowTerms; payload: SponsorshipPayload; roundNumber: number }): SponsorEscrow {
  return {
    id: crypto.randomUUID(),
    rulesVersion: CONTRACT_RULES_VERSION,
    rentShareVersion: terms.mode === 'equity' ? RENT_SHARE_VERSION : undefined,
    durationRounds: terms.durationRounds,
    buyerId: buyer.id,
    buyerName: buyer.nickname,
    tileIndex: tile.index,
    tileName: tile.name,
    price: tile.price,
    mode: terms.mode,
    sharePct: terms.sharePct,
    requestId: normalizeRequestId(payload.requestId),
    contributions: [],
    createdAt: Date.now(),
    createdRound: roundNumber,
  };
}

function equityTermsAcceptanceError(ctx: Context): SponsorshipError | null {
  if (ctx.sponsorship?.mode !== 'equity') return null;
  const error = newContractTermsError({ ...ctx.sponsorship, kind: 'equity' });
  if (error || ctx.sponsorship.rentShareVersion !== RENT_SHARE_VERSION) return { error: error || LEGACY_PENDING_ERROR };
  return null;
}

function equityPricingAcceptanceError(game: Game, ctx: OfferContext, contributions: Contribution[]): SponsorshipError | null {
  if (ctx.sponsorship.mode !== 'equity') return null;
  return equityAcceptanceError(game, ctx.tile, ctx.sponsorship, contributions);
}

function acceptanceCheck(game: Game, buyer: MaybePlayer, ctx: Context): Checked<AcceptedContributions> {
  if (ctx.sponsorship && ctx.sponsorship.rulesVersion !== CONTRACT_RULES_VERSION) return { error: LEGACY_PENDING_ERROR };
  const termsError = equityTermsAcceptanceError(ctx);
  if (termsError) return termsError;
  const offerError = acceptanceOfferError(game, buyer, ctx);
  if (offerError) return offerError;
  // Acceptance already checked the buyer, offer identity, and current deed price.
  const contributions = ctx.sponsorship!.contributions.slice();
  const contributionError = availableContributionsError(game, contributions);
  if (contributionError) return contributionError;
  if (contributions.some(entry => playerHasPendingDebt(game, entry.sponsorId))) {
    return { error: 'A sponsor must settle their debt before this sponsorship can be accepted.' };
  }
  const total = contributions.reduce((sum, entry) => sum + entry.amount, 0);
  if (buyer!.cash + total < ctx.tile!.price!) return { error: 'The sponsorship is still short of the purchase price.' };
  const equityError = equityPricingAcceptanceError(game, ctx as OfferContext, contributions);
  if (equityError) return equityError;
  return { contributions, total };
}

function sponsoredPurchaseReplayKey(buyer: MaybePlayer, requestId: string) {
  if (!requestId || !buyer) return null;
  return `${buyer.id}:sponsored-purchase:${requestId}`;
}

// The memo is bound to the sponsorship it settled: the same request id on a
// later offer has to settle that offer instead of replaying the old success.
function cachedSponsoredPurchase(game: Game, replayKey: string | null, sponsorshipId: string | null): PurchaseReplay | null {
  if (!replayKey) return null;
  const memo = game.contractTransactions?.get(replayKey);
  if (!memo || typeof memo !== 'object') return null;
  if (memo.result === undefined) return memo.error ? memo as LegacyReplayError : null;
  if (sponsorshipId && memo.sponsorshipId && memo.sponsorshipId !== sponsorshipId) return null;
  return memo.result;
}

// Contributions are memoized per sponsor, sponsorship and attempt, so a retried top-up reserves cash once. Clients send a fresh
// contributionId per attempt and reuse it only when resending that attempt. A legacy client sends only the sponsorship-level requestId,
// which keeps the old behaviour: the memo also records settled amounts (same amount is a retry, a different one a new top-up).
function sponsoredContributionReplayKey(sponsor: MaybePlayer, sponsorship: SponsorEscrow | null, { requestId, contributionId }: { requestId: string; contributionId: string }) {
  if (!sponsor || !sponsorship) return null;
  const base = `${sponsor.id}:sponsored-contribution:${sponsorship.id}`;
  if (contributionId) return `${base}:attempt:${contributionId}`;
  return requestId ? `${base}:${requestId}` : null;
}

function cachedSponsoredContribution(game: Game, replayKey: string | null, amount: number) {
  if (!replayKey) return null;
  const memo = game.contractTransactions?.get(replayKey);
  if (!memo || typeof memo !== 'object') return null;
  if (memo.sponsorshipId === undefined || memo.error) return null;
  if (!Array.isArray(memo.amounts) || !memo.amounts.includes(amount)) return null;
  return memo;
}

function rememberSponsoredContribution(game: Game, replayKey: string | null, sponsorship: SponsorEscrow, sponsor: SponsorPlayer, amount: number) {
  if (!replayKey || !sponsorship || !sponsor) return;
  if (!(game.contractTransactions instanceof Map)) return;
  const memo = game.contractTransactions.get(replayKey);
  const amounts = memo && memo.sponsorshipId === sponsorship.id && Array.isArray(memo.amounts) ? [...memo.amounts] : [];
  amounts.push(amount);
  game.contractTransactions.set(replayKey, { sponsorshipId: sponsorship.id, sponsorId: sponsor.id, amounts });
}

// A withdrawn or dissolved contribution returns the reserved cash, so its
// memo must not survive: a client retrying the same contributionId would
// otherwise replay "success" for a contribution that no longer exists and
// the sponsorship would stall short of its goal.
function forgetSponsoredContribution(game: Game, sponsorshipId: string, sponsorId: SeatId) {
  if (!sponsorshipId || !sponsorId || !(game.contractTransactions instanceof Map)) return;
  for (const [key, memo] of game.contractTransactions) {
    if (memo && memo.sponsorshipId === sponsorshipId && memo.sponsorId === sponsorId) game.contractTransactions.delete(key);
  }
}

function prepareSponsoredAcceptance(game: Game, buyer: MaybePlayer): Checked<{ ctx: OfferContext; check: AcceptedContributions }> {
  const ctx = sponsorshipApiContext(game);
  const check = acceptanceCheck(game, buyer, ctx);
  if (check.stale) game.cancelSponsoredPurchase();
  if (check.error) return { error: check.error };
  return { ctx: ctx as OfferContext, check: check as AcceptedContributions };
}

function settlementTotals(buyer: SponsorPlayer, tile: PurchaseTile, total: number) {
  const buyerCashBefore = Math.max(0, Math.floor(Number(buyer.cash) || 0));
  const needed = Math.max(0, Number(tile.price || 0) - buyerCashBefore);
  const excess = Math.max(0, total - needed);
  return { excess };
}

function copyContributions(game: Game) {
  return (game.pendingSponsoredPurchase?.contributions || []).map(entry => ({ ...entry }));
}

function captureSponsoredRollback(game: Game, buyer: SponsorPlayer, tile: PurchaseTile, contributions: Contribution[]) {
  return {
    cash: buyer.cash,
    pending: game.pendingSponsoredPurchase,
    purchaseOffer: game.pendingPurchaseOffer,
    ownerId: tile.ownerId,
    purchasePricePaid: tile.purchasePricePaid ?? null,
    mortgaged: tile.mortgaged,
    houseCount: tile.houseCount,
    properties: [...(buyer.properties || [])],
    equityShares: [...(tile.equityShares || [])],
    playerContracts: [...(game.playerContracts || [])],
    buyerContractIds: [...(buyer.playerContractIds || [])],
    investorContractIds: contributions.map(entry => [...(game.getPlayerById(entry.sponsorId)?.playerContractIds || [])]),
    boughtDuringHousingBubble: buyer.boughtDuringHousingBubble,
    zeroCashReached: buyer.zeroCashReached,
    fullGroups: [...(buyer.fullGroups || [])],
    awaitingEndTurn: game.awaitingEndTurn,
    hasRolled: game.hasRolled,
    extraRollPending: game.extraRollPending,
    turnAllowsExtraRoll: game.turnAllowsExtraRoll,
  };
}

function restoreSponsoredRollback({ game, buyer, tile, contributions, rollback }: Omit<Refund, 'total' | 'excess'> & { tile: PurchaseTile; rollback: Rollback }) {
  buyer.cash = rollback.cash;
  game.pendingSponsoredPurchase = rollback.pending;
  game.pendingPurchaseOffer = rollback.purchaseOffer;
  tile.ownerId = rollback.ownerId;
  tile.purchasePricePaid = rollback.purchasePricePaid;
  tile.mortgaged = rollback.mortgaged;
  tile.houseCount = rollback.houseCount;
  buyer.properties = rollback.properties;
  tile.equityShares = rollback.equityShares;
  game.playerContracts = rollback.playerContracts;
  buyer.playerContractIds = rollback.buyerContractIds;
  // The settlement also touched the portfolio flags and the turn: a failed
  // purchase must leave both exactly as they were.
  buyer.boughtDuringHousingBubble = rollback.boughtDuringHousingBubble;
  buyer.zeroCashReached = rollback.zeroCashReached;
  buyer.fullGroups = new Set(rollback.fullGroups);
  game.awaitingEndTurn = rollback.awaitingEndTurn;
  game.hasRolled = rollback.hasRolled;
  game.extraRollPending = rollback.extraRollPending;
  game.turnAllowsExtraRoll = rollback.turnAllowsExtraRoll;
  contributions.forEach((entry, index) => restoreInvestorContractIds({ game, contribution: entry, contractIds: rollback.investorContractIds[index] }));
}

function restoreInvestorContractIds({ game, contribution, contractIds }: { game: Game; contribution: Contribution; contractIds: ContractId[] }) {
  const investor = game.getPlayerById(contribution.sponsorId);
  if (investor) investor.playerContractIds = contractIds;
}

// The equity terms are settled before the purchase, so a late failure cannot
// leave the deed and the turn out of step with the escrow.
function equitySettlementTerms(game: Game, tile: PurchaseTile, sponsorship: SponsorEscrow, contributions: Contribution[]): EquityTerms {
  const investor = game.getPlayerById(contributions[0].sponsorId);
  const sharePct = normalizedEquityShare(game, tile, sponsorship.sharePct);
  if (!investor || !sharePct) throw new Error('Rent-share terms changed before settlement.');
  return { investor, sharePct, durationRounds: sponsorship.durationRounds! };
}

// The ledger books what the investor actually paid: their pro-rata share of any
// escrow excess goes back to them in refundSponsoredExcess, so the contract is
// written net of that share. The share is computed from the same inputs the
// refund uses, so the two can never disagree; an undeliverable share (bankrupt
// investor) falls to the buyer and stays inside the booked price.
function equityNetAmount({ investor, contributions, total, excess }: Omit<Refund, 'game' | 'buyer'> & { investor: SponsorPlayer }) {
  const gross = Number(contributions[0].amount) || 0;
  const share = sponsorRefundShares(contributions, total, excess)[0] || 0;
  const refund = investor.bankrupt ? 0 : share;
  return Math.max(0, gross - refund);
}

function createSponsoredEquityContract({ game, buyer, tile, equityTerms, contributions, total, excess }: Refund & { tile: PurchaseTile; equityTerms: EquityTerms }) {
  const { investor, sharePct, durationRounds } = equityTerms;
  const contract: SponsoredEquityContract = {
    id: crypto.randomUUID(), kind: 'equity', rulesVersion: CONTRACT_RULES_VERSION, rentShareVersion: RENT_SHARE_VERSION, fromPlayerId: investor.id, toPlayerId: buyer.id,
    amount: equityNetAmount({ investor, contributions, total, excess }), propertyIndex: tile.index, equityShare: sharePct,
    equityControl: 'passive', permanent: false, expiresRound: game.roundNumber + durationRounds,
    durationRounds, createdRound: game.roundNumber, acceptedRound: game.roundNumber, status: 'active'
  };
  game.playerContracts.push(contract);
  investor.playerContractIds.push(contract.id);
  buyer.playerContractIds.push(contract.id);
  tile.equityShares = [...(tile.equityShares || []), {
    holderId: investor.id, share: sharePct, contractId: contract.id, control: 'passive', rentShareVersion: RENT_SHARE_VERSION
  }];
}

function settleSponsoredPurchase({ game, buyer, ctx, contributions, rollback, total, excess }: Settlement) {
  const pendingIsEquity = ctx.sponsorship?.mode === 'equity';
  const savedIsEquity = rollback.pending?.mode === 'equity';
  const equityTerms = (pendingIsEquity || savedIsEquity)
    ? equitySettlementTerms(game, ctx.tile, ctx.sponsorship, contributions)
    : null;
  game.acceptPurchaseOffer(buyer, ctx.tile);
  if (equityTerms) createSponsoredEquityContract({ game, buyer, tile: ctx.tile, equityTerms, contributions, total, excess });
}

function settleSponsoredPurchaseAtomically({ game, buyer, ctx, contributions, rollback, total, excess }: Settlement) {
  try {
    settleSponsoredPurchase({ game, buyer, ctx, contributions, rollback, total, excess });
    return true;
  } catch (error) {
    restoreSponsoredRollback({ game, buyer, tile: ctx.tile, contributions, rollback });
    return false;
  }
}

// Pro-rata refunds of the escrow excess use a largest-remainder basis: each sponsor takes the floor of their exact share, and leftover
// dollars go to the largest fractional parts, so sponsors absorb the rounding rather than the buyer. Integer arithmetic throughout;
// the shares always sum to `excess`, so the escrow can neither mint nor destroy a dollar.
function sponsorRefundShares(contributions: Contribution[], total: number, excess: number) {
  if (!(total > 0) || !(excess > 0)) return contributions.map(() => 0);
  const shares = contributions.map(entry => Math.floor((Number(entry.amount) || 0) * excess / total));
  const remainder = excess - shares.reduce((sum, share) => sum + share, 0);
  if (!(remainder > 0)) return shares;
  const ranked = contributions
    .map((entry, index) => ({ index, fraction: (Number(entry.amount) || 0) * excess % total }))
    .sort((left, right) => right.fraction - left.fraction || left.index - right.index);
  for (let rank = 0; rank < remainder; rank += 1) shares[ranked[rank].index] += 1;
  return shares;
}

function refundSponsoredExcess({ game, buyer, contributions, total, excess }: Refund) {
  const shares = sponsorRefundShares(contributions, total, excess);
  const refunded = contributions.reduce((sum, entry, index) => sum + refundSponsorContribution({ game, entry, share: shares[index] }), 0);
  // A share the escrow cannot deliver (departed or bankrupt sponsor) falls to
  // the buyer; a fully payable escrow refunds every dollar
  // and leaves the buyer nothing.
  buyer.cash += Math.max(0, excess - refunded);
}

function refundSponsorContribution({ game, entry, share }: { game: Game; entry: Contribution; share: number }) {
  if (share <= 0) return 0;
  const sponsor = game.getPlayerById(entry.sponsorId);
  if (!sponsor) return 0;
  if (sponsor.bankrupt) return 0;
  sponsor.cash = Math.max(0, Number(sponsor.cash) || 0) + share;
  return share;
}

function rememberSponsoredResult(game: Game, replayKey: string | null, sponsorshipId: string | null, result: Accepted) {
  if (!replayKey || !(game.contractTransactions instanceof Map)) return;
  game.contractTransactions.set(replayKey, { sponsorshipId, result });
  while (game.contractTransactions.size > 1_000) {
    game.contractTransactions.delete(game.contractTransactions.keys().next().value!);
  }
}

const sponsorshipApi: SponsorshipMethods & ThisType<Game> = {
  requestPurchaseSponsorship(socketId, payload = {}) {
    if (!this.started) return { success: false, error: 'The game is not running.' };
    if (!playerFinanceEnabled(this)) return { success: false, error: FINANCE_DISABLED_ERROR };
    const buyer = this.getPlayerBySocket(socketId);
    const offer = this.pendingPurchaseOffer;
    const check = sponsorshipRequestCheck(this, buyer, offer);
    if (check.error) return { success: false, error: check.error };
    const { tile } = check;
    const terms = requestedSponsorshipTerms(this, tile!, payload);
    if (terms.error) return { success: false, error: terms.error };
    this.pendingSponsoredPurchase = newSponsorshipRecord({ buyer: buyer!, tile: tile!, terms: terms as EscrowTerms, payload, roundNumber: this.roundNumber });
    this.feedMessage(`${buyer!.nickname} is seeking sponsors for ${tile!.name}.`);
    return { success: true, sponsorship: this.summarySponsoredPurchase() };
  },

  contributeToSponsoredPurchase(socketId, payload = {}) {
    if (!this.started) return { success: false, error: 'The game is not running.' };
    if (!playerFinanceEnabled(this)) return { success: false, error: FINANCE_DISABLED_ERROR };
    const sponsor = this.getPlayerBySocket(socketId);
    const ctx = sponsorshipApiContext(this);
    if (ctx.sponsorship && ctx.sponsorship.rulesVersion !== CONTRACT_RULES_VERSION) return { success: false, error: LEGACY_PENDING_ERROR };
    const replayKey = sponsoredContributionReplayKey(sponsor, ctx.sponsorship, {
      requestId: normalizeRequestId(payload.requestId),
      contributionId: normalizeRequestId(payload.contributionId)
    });
    const amount = positiveWhole(payload.amount);
    // A retried contribution replays its memo: the cash was already reserved.
    if (amount && !contributionContextError(ctx) && cachedSponsoredContribution(this, replayKey, amount)) {
      return { success: true, sponsorship: this.summarySponsoredPurchase() };
    }
    const check = contributionCheck(this, sponsor, ctx, payload);
    if (check.stale) this.cancelSponsoredPurchase();
    if (check.error) return { success: false, error: check.error };
    sponsor!.cash -= amount;
    const existing = ctx.sponsorship!.contributions.find(entry => entry.sponsorId === sponsor!.id);
    if (existing) existing.amount += amount;
    else ctx.sponsorship!.contributions.push({ sponsorId: sponsor!.id, sponsorName: sponsor!.nickname, amount });
    rememberSponsoredContribution(this, replayKey, ctx.sponsorship!, sponsor!, amount);
    this.feedMessage(`${sponsor!.nickname} reserved $${amount} toward ${ctx.tile!.name}.`);
    return { success: true, sponsorship: this.summarySponsoredPurchase() };
  },

  withdrawSponsoredPurchase(socketId) {
    const sponsor = this.getPlayerBySocket(socketId);
    const sponsorship = this.pendingSponsoredPurchase;
    if (!sponsor || !sponsorship) return { success: false, error: 'That sponsorship is no longer available.' };
    const index = sponsorship.contributions.findIndex(entry => entry.sponsorId === sponsor.id);
    if (index < 0) return { success: false, error: 'You have no contribution in this sponsorship.' };
    const [entry] = sponsorship.contributions.splice(index, 1);
    sponsor.cash += entry.amount;
    forgetSponsoredContribution(this, sponsorship.id, sponsor.id);
    this.feedMessage(`${sponsor.nickname} withdrew their sponsorship.`);
    return { success: true, sponsorship: this.summarySponsoredPurchase() };
  },

  acceptSponsoredPurchase(socketId, payload = {}) {
    if (!this.started) return { success: false, error: 'The game is not running.' };
    if (!playerFinanceEnabled(this)) return { success: false, error: FINANCE_DISABLED_ERROR };
    const buyer = this.getPlayerBySocket(socketId);
    const requestId = normalizeRequestId(payload.requestId);
    const replayKey = sponsoredPurchaseReplayKey(buyer, requestId);
    if (this.pendingSponsoredPurchase && this.pendingSponsoredPurchase.rulesVersion !== CONTRACT_RULES_VERSION) return { success: false, error: LEGACY_PENDING_ERROR };
    const sponsorshipId = this.pendingSponsoredPurchase?.id || null;
    const cached = cachedSponsoredPurchase(this, replayKey, sponsorshipId);
    if (cached) return cached.rulesVersion === CONTRACT_RULES_VERSION ? cached as Accepted | Failure : { success: false, error: LEGACY_PENDING_ERROR };
    const setup = prepareSponsoredAcceptance(this, buyer);
    if (setup.error) return { success: false, error: setup.error };
    const { ctx, check } = setup;
    const { total } = check!;
    const { excess } = settlementTotals(buyer!, ctx!.tile, total);
    const contributions = copyContributions(this);
    const rollback = captureSponsoredRollback(this, buyer!, ctx!.tile, check!.contributions);
    buyer!.cash += total - excess;
    this.pendingSponsoredPurchase = null;
    const settled = settleSponsoredPurchaseAtomically({ game: this, buyer: buyer!, ctx: ctx!, contributions: check!.contributions, rollback, total, excess });
    if (!settled) {
      return { success: false, error: 'Sponsored purchase failed; contributions remain reserved.' };
    }
    refundSponsoredExcess({ game: this, buyer: buyer!, contributions, total, excess });
    this.feedMessage(`${buyer!.nickname} completed a sponsored purchase of ${ctx!.tile.name}.`);
    const result: Accepted = { success: true, purchased: true, contributionTotal: total, rulesVersion: CONTRACT_RULES_VERSION };
    rememberSponsoredResult(this, replayKey, sponsorshipId, result);
    return result;
  },

  declineSponsoredPurchase(socketId) {
    const buyer = this.getPlayerBySocket(socketId);
    if (!buyer || !this.pendingSponsoredPurchase || this.pendingSponsoredPurchase.buyerId !== buyer.id) {
      return { success: false, error: 'Only the sponsored buyer can cancel this request.' };
    }
    this.cancelSponsoredPurchase();
    this.feedMessage(`${buyer.nickname} canceled the sponsorship request.`);
    return { success: true, canceled: true };
  },

  cancelSponsoredPurchase() {
    const sponsorship = this.pendingSponsoredPurchase;
    if (!sponsorship) return false;
    sponsorship.contributions.forEach(entry => {
      const sponsor = this.getPlayerById(entry.sponsorId);
      // Same parity as refundSponsorContribution: a bankrupt sponsor's estate
      // was already settled, so re-crediting it would create cash.
      if (sponsor && !sponsor.bankrupt) sponsor.cash += entry.amount;
    });
    this.pendingSponsoredPurchase = null;
    return true;
  },

  clearSponsoredPurchaseForPlayer(playerId) {
    const sponsorship = this.pendingSponsoredPurchase;
    if (!sponsorship) return false;
    if (sponsorship.buyerId === playerId) return this.cancelSponsoredPurchase();
    const index = sponsorship.contributions.findIndex(entry => entry.sponsorId === playerId);
    if (index < 0) return false;
    const [entry] = sponsorship.contributions.splice(index, 1);
    const sponsor = this.getPlayerById(playerId);
    if (sponsor && !sponsor.bankrupt) sponsor.cash += entry.amount;
    forgetSponsoredContribution(this, sponsorship.id, playerId);
    return true;
  },

  summarySponsoredPurchase() {
    const ctx = sponsorshipApiContext(this);
    if (!ctx.sponsorship) return null;
    if (!ctx.buyer) return null;
    if (!ctx.tile) return null;
    return sponsorshipSummary(this, ctx as OpenContext);
  },
};

function sponsorshipSummary(game: Game, ctx: OpenContext) {
  const { sponsorship, buyer, tile } = ctx;
  const contributions = sponsorship.contributions.map(entry => ({
    sponsorId: entry.sponsorId,
    sponsorName: sponsorNameFor(game, entry),
    amount: Math.max(0, Math.floor(Number(entry.amount) || 0))
  }));
  const total = contributions.reduce((sum, entry) => sum + entry.amount, 0);
  return {
    id: sponsorship.id,
    mode: sponsorship.mode || 'gift',
    rulesVersion: sponsorship.rulesVersion,
    rentShareVersion: sponsorship.rentShareVersion,
    durationRounds: sponsorship.durationRounds,
    sharePct: sponsorshipSharePct(sponsorship),
    requestId: sponsorship.requestId || null,
    buyerId: buyer.id,
    buyerName: buyer.nickname,
    tileIndex: tile.index,
    tileName: tile.name,
    price: tile.price,
    buyerCash: Math.max(0, Math.floor(Number(buyer.cash) || 0)),
    totalContributed: total,
    amountNeeded: Math.max(0, tile.price! - buyer.cash - total),
    contributions,
    createdAt: sponsorship.createdAt
  };
}

function sponsorNameFor(game: Game, entry: Contribution) {
  if (entry.sponsorName) return entry.sponsorName;
  const sponsor = game.getPlayerById(entry.sponsorId);
  if (sponsor?.nickname) return sponsor.nickname;
  return 'PLAYER';
}

function sponsorshipSharePct(sponsorship: SponsorEscrow) {
  if (sponsorship.mode !== 'equity') return null;
  return sponsorship.sharePct;
}

export { sponsorshipApi };

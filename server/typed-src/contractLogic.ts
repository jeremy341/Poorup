// Player-contract rules: proposal guards, term drafting, negotiation, accept and decline settlement, and repayments.
// Round-by-round due and expiry processing lives in contractLifecycle.js. Pure: it only mutates the GameState it is handed, so the rules stay testable.
// The strings stay pinned by server/contracts-market.test.js.
import crypto from 'crypto';
import { playerLoanInterest } from '../../public/clientFinanceRules.js';
import { playerFinanceEnabled } from './financeRules.js';
import { collateralQuoteFor, stampCollateralAgreement, usesCollateralCredit } from './collateralSettlement.js';
import { CONTRACT_RULES_VERSION, RENT_SHARE_VERSION, FINANCE_DISABLED_ERROR, LEGACY_PENDING_ERROR, isRentShareContract, rentShareDeedType, newContractTermsError, deedHasShareInterest } from './rentShareRules.js';
import { contractSettlementRejection } from './bankruptcyLogic.js';
import { normalizeRequestId } from '../requestId.js';
import { AUCTION_COMMITTED_CASH_ERROR } from './auctionApi.js';
import { isLivePlayer } from './playerPresence.js';
import { ACTIVE_CONTRACT_STATUSES, pledgeBlocksEquityEligibility, settleRecipientParkedDebt } from './contractGuards.js';
import { defaultCollateralIndices } from './contractLifecycle.js';
import { equityShareContractLive } from './contractSummary.js';

import type { LifecycleGame, LifecycleContract, LifecyclePlayer } from './contractLifecycle.js';
import type { ContractGuardGame } from './contractGuards.js';
import type { ContractOffer } from './rentShareRules.js';

type SeatId = LifecyclePlayer['id'];
type ContractId = LifecycleContract['id'];
type NegotiationSeatId = SeatId | null;
type ContractKind = 'loan' | 'equity';
type EditableOffer = ContractOffer & {
  contractId?: unknown;
  toPlayerId?: unknown;
  fromPlayerId?: unknown;
  amount?: unknown;
  requestId?: unknown;
  premiumRate?: unknown;
  conversionShare?: unknown;
  collateralTileIndex?: unknown;
  collateralTileIndices?: unknown;
  propertyIndex?: unknown;
  equityShare?: unknown;
  sharePct?: unknown;
  price?: unknown;
};
type DraftTerms = { fromPlayer: ContractPlayer; toPlayer: ContractPlayer; kind: ContractKind; amount: number; premiumRate: number; durationRounds: number };
type EquityShare = { holderId: SeatId; share: number; contractId: ContractId; control?: string; rentShareVersion?: number };
type ContractTile = NonNullable<ReturnType<LifecycleGame['getTile']>> & { index: number; price?: number; equityShares?: EquityShare[] };
type MaybeTile = ContractTile | null | undefined;
type ContractPlayer = LifecyclePlayer & { disconnected?: boolean; isBot?: boolean; botDealActionsThisTurn?: number; playerContractIds: ContractId[] };
type MaybePlayer = ContractPlayer | null | undefined;
type ContractNegotiation<Id extends NegotiationSeatId> = { fromPlayerId?: Id; toPlayerId?: Id; lastProposerId?: Id; counterDepth?: unknown };

type ContractRecord = Omit<LifecycleContract, 'dueRound' | 'cureRound' | 'conversionShare' | 'equityShare'> & {
  amount: number;
  dueRound?: number;
  cureRound?: number;
  conversionShare?: number;
  equityShare?: number;
  fromPlayerId?: NegotiationSeatId;
  toPlayerId?: NegotiationSeatId;
  lastProposerId?: NegotiationSeatId;
  counterDepth?: number;
  premiumRate?: number;
  durationRounds?: number;
  permanent?: boolean;
  createdAt?: number;
  createdRound?: number;
  acceptedRound?: number;
  terminatedRound?: number;
  paidRound?: number;
  rulesVersion?: number;
  rentShareVersion?: number;
  equityControl?: string;
  requestId?: string;
  sourceContractId?: ContractId;
  transferredFromContractId?: ContractId;
  transferSharePct?: number;
  transferPrice?: number;
  collateralCreditQuotes?: { tileIndex: number; value: number }[];
};
type DraftContract = ContractRecord & { premiumRate: number; durationRounds: number };
type EquityTransfer = ContractRecord & { kind: 'equity-transfer'; transferSharePct: number; transferPrice: number };
type LoanContract = ContractRecord & { remaining: number };
type MaybeContract = ContractRecord | null | undefined;
type ContractFailure = { success: false; error: string; contract?: never; transfer?: never };
type ContractSuccess = { success: true; contract?: ContractRecord; transfer?: EquityTransfer; accepted?: boolean; countered?: boolean; adjusted?: boolean };
type ContractResult = ContractSuccess | ContractFailure;
type ContractAdjustmentValidation = ContractFailure | { success: true; editor: ContractPlayer; current: ContractRecord };
type ResponseMemo = { rulesVersion: number; contractId: unknown; result: ContractSuccess };
// The replay store may also return the terminal REQUEST_ID_EXPIRED refusal
// and is shared with the socket cancellation namespace.
type ReplayEntry = (ContractResult & Partial<ResponseMemo>) | ResponseMemo;
type ReplayStore = Pick<Map<string, ReplayEntry>, 'size' | 'get' | 'set' | 'delete' | 'keys'>;

interface ContractGame extends ContractGuardGame {
  started?: boolean;
  settings?: { playerFinance?: unknown } | null;
  roundNumber: number;
  auction?: unknown;
  pendingPurchaseOffer?: unknown;
  pendingSponsoredPurchase?: unknown;
  pendingTrade?: unknown;
  pendingPlayerContract: ContractRecord | null;
  tiles?: ContractTile[];
  playerContracts: ContractRecord[];
  contractTransactions: ReplayStore;
  getPlayerBySocket(id: string): MaybePlayer;
  getPlayerById(id: unknown): MaybePlayer;
  getTile(index: number | string | null | undefined): MaybeTile;
  playerContractById(id: unknown): MaybeContract;
  hasLoanBackedCash(player: ContractPlayer): boolean;
  spendableCash(player: ContractPlayer): number;
  isTradeableTile(tile: ContractTile): boolean;
  applyPropertyOwnershipChange: LifecycleGame['applyPropertyOwnershipChange'];
  trySettlePendingPayment(): void;
  feedMessage(message: string): void;
}

type TermError = { error:
  | 'Choose two active players.'
  | 'Collateral must be an unencumbered deed owned by the borrower.'
  | 'Enter a valid share amount.'
  | 'Enter a whole-dollar transfer price.'
  | 'Loan-backed cash cannot fund equity transfers.'
  | 'Temporary rent shares cannot be resold or transferred.'
  | 'That equity share has expired.'
  | 'That equity share is no longer available.'
  | 'That property cannot transfer equity right now.'
  | 'That property has no remaining equity to transfer.'
  | 'The buyer does not have enough cash for that transfer.'
  | 'The property owner cannot buy equity in their own deed.'
  | 'The property owner is no longer available.'
  | 'You do not own that equity share.'
};
type TransferCheck = { error?: never; source: ContractRecord; tile: ContractTile; entry: EquityShare } | (TermError & { source?: never; tile?: never; entry?: never });
// Each successful validator fills the selection fields needed by its successors.
type TransferValidatorInput = { game: ContractGame; seller: MaybePlayer; buyer: MaybePlayer; sourceContractId: unknown; sharePct: number; price: number;
  source?: ContractRecord; tile?: ContractTile; entry?: EquityShare; sourceShare?: number };
type TransferSettlement = { game: ContractGame; transfer: EquityTransfer; seller: ContractPlayer; buyer: ContractPlayer; owner: ContractPlayer;
  source: ContractRecord; tile: ContractTile; entry: EquityShare };
type SourceShareKey = 'equityShare' | 'conversionShare';
type TransferBeforeArgs = Omit<TransferSettlement, 'transfer' | 'owner'> & { owner: MaybePlayer; sourceShareKey: SourceShareKey };
type TransferBefore = ReturnType<typeof equityTransferSnapshot>;
type FundedBefore = ReturnType<typeof fundedContractSnapshot>;
type NegotiationArgs = { game: ContractGame; current: ContractRecord; offer: EditableOffer; actor: ContractPlayer; negotiationType: 'counter' | 'adjust' };

const CONTRACT_KINDS = new Set(['loan', 'equity']);
// A finished match owns no contracts: endGame closes the table, clears pending offers, and leaves contracts and equity shares behind.
// Every contract verb refuses once the game is not running, before the replay cache, so a retried request cannot
// resurrect a closed table.
const GAME_NOT_RUNNING_ERROR = 'The game is not running.';
// A funded contract that cannot be committed leaves the table exactly as it
// was: no cash moved, no contract booked, the offer still open.
const CONTRACT_ACTIVATION_FAILED = 'The contract could not be activated; no cash moved.';
const TABLE_OBLIGATION_FIELDS = [
  'auction',
  'pendingPurchaseOffer',
  'pendingSponsoredPurchase',
  'pendingTrade',
  'pendingPlayerContract'
] as const;
const MAX_CONTRACT_REPLAYS = 1_000;

export { normalizeRequestId } from '../requestId.js';
export { processContracts, settleEquityShares } from './contractLifecycle.js';
export { equityShareContractLive, playerContractSummary } from './contractSummary.js';

function activeSeat(player: ContractPlayer): boolean {
  if (player.bankrupt) return false;
  if (player.disconnected) return false;
  return true;
}

function isPairOfActivePlayers(fromPlayer: MaybePlayer, toPlayer: MaybePlayer): fromPlayer is ContractPlayer {
  if (!fromPlayer) return false;
  if (!toPlayer) return false;
  if (fromPlayer.id === toPlayer.id) return false;
  if (!activeSeat(fromPlayer)) return false;
  return activeSeat(toPlayer);
}

function tableObligationOpen(game: ContractGame): boolean {
  return TABLE_OBLIGATION_FIELDS.some(field => Boolean(game[field]));
}

function lenderCanFund(lender: ContractPlayer, amount: number): boolean {
  if (!Number.isInteger(amount)) return false;
  if (amount < 1) return false;
  return lender.cash >= amount;
}

// A match that is not running owns no contracts. Every contract verb returns the same rejection before reading the request,
// so a closed table cannot be reopened, and a retried request cannot replay its way past the guard.
function contractVerbRejection(game: ContractGame | null | undefined): ContractFailure | null {
  if (game?.started) return null;
  return { success: false, error: GAME_NOT_RUNNING_ERROR };
}

// Guard order and wording are pinned by server/contracts-market.test.js.
function contractProposalRejection(game: ContractGame, fromPlayer: MaybePlayer, toPlayer: MaybePlayer, amount: number): ContractFailure | null {
  if (!isPairOfActivePlayers(fromPlayer, toPlayer)) return { success: false, error: 'Choose two active players.' };
  if (tableObligationOpen(game)) return { success: false, error: 'Resolve the current table obligation first.' };
  if (!lenderCanFund(fromPlayer, amount)) return { success: false, error: 'The lender does not have enough cash for that offer.' };
  if (game.hasLoanBackedCash(fromPlayer)) return { success: false, error: 'Loan-backed cash cannot be used for player contracts.' };
  return null;
}

function normalizeContractOffer(offer: EditableOffer) {
  return {
    kind: CONTRACT_KINDS.has(String(offer.kind)) ? String(offer.kind) as ContractKind : 'loan' as const,
    amount: Math.floor(Number(offer.amount)),
    requestId: normalizeRequestId(offer.requestId),
    durationRounds: Math.max(1, Math.min(20, Math.floor(Number(offer.durationRounds) || 3))),
    premiumRate: Math.max(0, Math.min(100, Number(offer.premiumRate) || 0)),
    conversionShare: Math.max(5, Math.min(100, Math.floor(Number(offer.conversionShare) || 25)))
  };
}

function transactionKey(prefix: string, playerId: SeatId | undefined, requestId: string | null): string | null {
  if (!requestId) return null;
  return `${playerId}:${prefix}:${requestId}`;
}

function memoizedResult(game: ContractGame, key: string | null): ContractResult | undefined {
  if (!key) return undefined;
  return game.contractTransactions.get(key) as ContractResult | undefined;
}

function memoizeSuccess<T extends ContractResult>(game: ContractGame, key: string | null, result: T): T {
  if (!key) return result;
  if (!result.success) return result;
  game.contractTransactions.set(key, result);
  while (game.contractTransactions.size > MAX_CONTRACT_REPLAYS) {
    game.contractTransactions.delete(game.contractTransactions.keys().next().value!);
  }
  return result;
}

function draftContract(game: ContractGame, terms: DraftTerms): DraftContract {
  return {
    id: 'contract_' + crypto.randomUUID(),
    rulesVersion: CONTRACT_RULES_VERSION,
    kind: terms.kind,
    fromPlayerId: terms.fromPlayer.id,
    toPlayerId: terms.toPlayer.id,
    amount: terms.amount,
    premiumRate: terms.premiumRate,
    durationRounds: terms.durationRounds,
    createdRound: game.roundNumber,
    createdAt: Date.now(),
    status: 'pending',
    counterDepth: 0,
    collateralTileIndex: null,
    collateralTileIndices: [],
    equityShare: 0,
    equityControl: 'passive',
    conversionShare: 0
  };
}

function suppliedCollateralIndices(offer: EditableOffer): unknown[] | null {
  if (offer.collateralTileIndices != null && !Array.isArray(offer.collateralTileIndices)) return null;
  if (Array.isArray(offer.collateralTileIndices)) return offer.collateralTileIndices;
  if (offer.collateralTileIndex == null) return [];
  return [offer.collateralTileIndex];
}

function normalizedCollateralIndices(game: ContractGame, supplied: unknown[]): number[] | null {
  const indices: number[] = [];
  for (const value of supplied) {
    const index = Number(value);
    if (!Number.isInteger(index) || !game.getTile(index)) return null;
    if (indices.includes(index)) continue;
    indices.push(index);
  }
  return indices;
}

function collateralIndicesForOffer(game: ContractGame, offer: EditableOffer): number[] | null {
  const supplied = suppliedCollateralIndices(offer);
  if (!supplied) return null;
  const maximum = Math.min(Array.isArray(game.tiles) ? game.tiles.length : 0, 52);
  if (supplied.length > maximum) return null;
  return normalizedCollateralIndices(game, supplied);
}

function validateTransferPlayers(context: TransferValidatorInput): TermError | null {
  if (isPairOfActivePlayers(context.seller, context.buyer)) return null;
  return { error: 'Choose two active players.' };
}

// The deed owner already books 100% of rent on the tile; buying their own
// deed's equity would pay the seller twice for the same rent and permanently
// lock the tile against trades and mortgages via its equityShares entry.
function validateTransferBuyerNotOwner(context: TransferValidatorInput): TermError | null {
  if (context.buyer!.id === context.tile!.ownerId) {
    return { error: 'The property owner cannot buy equity in their own deed.' };
  }
  return null;
}

function resolveTransferSource(context: TransferValidatorInput): TermError | null {
  const source = context.game.playerContractById(context.sourceContractId);
  if (!source) return { error: 'That equity share is no longer available.' };
  if (!['equity', 'hybrid'].includes(source.kind)) return { error: 'That equity share is no longer available.' };
  if (!equityShareContractLive(source)) return { error: 'That equity share is no longer available.' };
  if (isRentShareContract(source)) return { error: 'Temporary rent shares cannot be resold or transferred.' };
  context.source = source;
  return null;
}

function transferSourceExpired(context: TransferValidatorInput): boolean {
  const { game, source } = context as TransferValidatorInput & { source: ContractRecord };
  if (source.kind !== 'equity') return false;
  if (source.permanent || !source.expiresRound) return false;
  return game.roundNumber >= source.expiresRound;
}

function resolveTransferTile(context: TransferValidatorInput): TermError | null {
  const tile = context.game.getTile(Number(context.source!.propertyIndex));
  if (!tile) return { error: 'That property cannot transfer equity right now.' };
  if (tile.ownerId !== context.source!.toPlayerId) return { error: 'That property cannot transfer equity right now.' };
  if (tile.type !== 'property') return { error: 'That property cannot transfer equity right now.' };
  if (tile.mortgaged) return { error: 'That property cannot transfer equity right now.' };
  if (Number(tile.houseCount) > 0) return { error: 'That property cannot transfer equity right now.' };
  context.tile = tile;
  return null;
}

function verifiedEquityShareEntry(source: ContractRecord, tile: ContractTile, seller: ContractPlayer): { error?: never; sourceShare: number; entry: EquityShare } | (TermError & { sourceShare?: never; entry?: never }) {
  const sourceShare = Number(source.equityShare || source.conversionShare);
  const entry = (tile.equityShares || []).find(item => item.contractId === source.id && item.holderId === seller.id);
  if (!entry) return { error: 'That equity share is no longer available.' };
  if (!Number.isFinite(sourceShare)) return { error: 'That equity share is no longer available.' };
  if (Number(entry.share) !== sourceShare) return { error: 'That equity share is no longer available.' };
  return { sourceShare, entry };
}

function resolveTransferEntry(context: TransferValidatorInput): TermError | null {
  const { game, seller, source, tile } = context as TransferValidatorInput & Pick<TransferSettlement, 'seller' | 'source' | 'tile'>;
  if (source.fromPlayerId !== seller.id) return { error: 'You do not own that equity share.' };
  const owner = game.getPlayerById(source.toPlayerId)!;
  if (!activeSeat(owner!)) return { error: 'The property owner is no longer available.' };
  const verifiedEntry = verifiedEquityShareEntry(source, tile, seller);
  if (verifiedEntry.error) return verifiedEntry;
  const { sourceShare, entry } = verifiedEntry;
  context.sourceShare = sourceShare;
  context.entry = entry;
  return null;
}

function equityTransferCapacityError(context: TransferValidatorInput): TermError | null {
  const shares = context.tile!.equityShares || [];
  const buyerShare = shares.filter(item => item.holderId === context.buyer!.id)
    .reduce((sum, item) => sum + Math.max(0, Number(item.share) || 0), 0);
  const totalShare = shares.reduce((sum, item) => sum + Math.max(0, Number(item.share) || 0), 0);
  if (buyerShare + context.sharePct > 100) return { error: 'That property has no remaining equity to transfer.' };
  if (totalShare > 100) return { error: 'That property has no remaining equity to transfer.' };
  return null;
}

function equityTransferContext(context: TransferValidatorInput): TransferCheck {
  const validators = [
    validateTransferPlayers,
    resolveTransferSource,
    validateTransferExpiry,
    resolveTransferTile,
    resolveTransferEntry,
    validateTransferBuyerNotOwner,
    validateTransferAmount,
    equityTransferCapacityError,
    validateTransferBuyerCash,
    validateTransferBuyerTaint,
  ];
  for (const validate of validators) {
    const result = validate(context);
    if (result) return result;
  }
  return { source: context.source!, tile: context.tile!, entry: context.entry! };
}

function validateTransferExpiry(context: TransferValidatorInput): TermError | null {
  if (transferSourceExpired(context)) return { error: 'That equity share has expired.' };
  return null;
}

function validateTransferAmount(context: TransferValidatorInput): TermError | null {
  if (!Number.isInteger(context.sharePct)) return { error: 'Enter a valid share amount.' };
  if (context.sharePct < 5 || context.sharePct > context.sourceShare!) return { error: 'Enter a valid share amount.' };
  if (!Number.isInteger(context.price) || context.price < 1) return { error: 'Enter a whole-dollar transfer price.' };
  return null;
}

function validateTransferBuyerCash(context: TransferValidatorInput): TermError | null {
  if (context.buyer!.cash < context.price) return { error: 'The buyer does not have enough cash for that transfer.' };
  return null;
}

// Equity transfers are player contracts in every other sense (kind 'equity-transfer', pendingPlayerContract obligation, settlement guards).
// The documented loan-taint scope "casino, contract, and market guards" covers them, so loan-backed cash must not fund the purchase.
// Checked at proposal, counters and acceptance, because settleEquityTransfer re-runs this validator list.
function validateTransferBuyerTaint(context: TransferValidatorInput): TermError | null {
  if (context.game.hasLoanBackedCash?.(context.buyer!)) {
    return { error: 'Loan-backed cash cannot fund equity transfers.' };
  }
  return null;
}

export function proposeEquityShareTransfer(game: ContractGame, socketId: string, offer: EditableOffer = {}): ContractResult {
  const startedRejection = contractVerbRejection(game);
  if (startedRejection) return startedRejection;
  if (!playerFinanceEnabled(game)) return { success: false, error: FINANCE_DISABLED_ERROR };
  const seller = game.getPlayerBySocket(socketId);
  const buyer = game.getPlayerById(offer.toPlayerId)!;
  if (!seller || seller.id !== offer.fromPlayerId) return { success: false, error: 'Choose a valid equity seller.' };
  const key = transactionKey('equity-transfer', seller.id, normalizeRequestId(offer.requestId));
  const cached = memoizedResult(game, key);
  if (cached) return cached.transfer?.rulesVersion === CONTRACT_RULES_VERSION ? cached : { success: false, error: LEGACY_PENDING_ERROR };
  if (tableObligationOpen(game)) return { success: false, error: 'Resolve the current table obligation first.' };
  const sharePct = Math.floor(Number(offer.sharePct));
  const price = Math.floor(Number(offer.price));
  const ctx = equityTransferContext({ game, seller, buyer, sourceContractId: offer.contractId, sharePct, price });
  if (ctx.error) return { success: false, error: ctx.error };
  const transfer: EquityTransfer = {
    id: 'contract_' + crypto.randomUUID(), rulesVersion: CONTRACT_RULES_VERSION, kind: 'equity-transfer',
    fromPlayerId: seller.id, toPlayerId: buyer.id, propertyIndex: ctx.tile.index,
    sourceContractId: ctx.source.id, transferSharePct: sharePct, transferPrice: price,
    amount: price, equityShare: sharePct, equityControl: 'passive',
    permanent: ctx.source.permanent === true, expiresRound: ctx.source.expiresRound ?? null,
    requestId: normalizeRequestId(offer.requestId),
    createdRound: game.roundNumber, createdAt: Date.now(), status: 'pending', counterDepth: 0, lastProposerId: seller.id
  };
  game.pendingPlayerContract = transfer;
  return memoizeSuccess(game, key, { success: true, transfer });
}

function equityTransferOffer(game: ContractGame, current: ContractRecord, offer: EditableOffer = {}, counteredBy: SeatId): ContractResult {
  const seller = game.getPlayerById(current.fromPlayerId);
  const buyer = game.getPlayerById(current.toPlayerId);
  const sharePct = Math.floor(Number(offer.sharePct ?? current.transferSharePct));
  const price = Math.floor(Number(offer.price ?? current.transferPrice));
  const ctx = equityTransferContext({ game, seller, buyer, sourceContractId: current.sourceContractId, sharePct, price });
  if (ctx.error) return { success: false, error: ctx.error };
  const next = {
    ...current, transferSharePct: sharePct, equityShare: sharePct,
    transferPrice: price, amount: price,
    counterDepth: Math.min(2, (Number(current.counterDepth) || 0) + 1),
    createdAt: Date.now(),
    lastProposerId: counteredBy
  };
  game.pendingPlayerContract = next;
  return { success: true, countered: true, contract: next };
}

// An unanswered offer gates trades, the market, the casino and bank credit for
// the whole table, so it lapses after a fixed window (the contract twin of
// tradeApi.expireStaleTrade). Returns true when it expired.
export function expireStaleContract(game: ContractGame, nowMs: number, ttlMs: number): boolean {
  const contract = game.pendingPlayerContract;
  if (!contract) return false;
  const created = Number(contract.createdAt);
  if (!Number.isFinite(created)) return false;
  if (nowMs - created < ttlMs) return false;
  game.pendingPlayerContract = null;
  game.feedMessage('A pending player contract offer expired.');
  return true;
}

function staleContractOffer(offer: EditableOffer, current: ContractRecord): ContractFailure | null {
  if (!offer.contractId || offer.contractId === current.id) return null;
  return { success: false, error: 'That contract offer is no longer current.' };
}

function contractAtNegotiationLimit(current: ContractRecord): boolean {
  return Number(current.counterDepth) >= 2;
}

function negotiationLimitRejection(): ContractFailure {
  return { success: false, error: 'This contract has reached its negotiation limit.' };
}

function adjustEquityTransfer(game: ContractGame, current: ContractRecord, offer: EditableOffer, editor: ContractPlayer): ContractResult {
  if (contractAtNegotiationLimit(current)) return negotiationLimitRejection();
  const result = equityTransferOffer(game, current, offer, editor.id);
  if (!result.success) return result;
  return { ...result, countered: undefined, adjusted: true };
}

function negotiatedContractTerms({ game, current, offer, actor, negotiationType }: NegotiationArgs): ContractResult {
  const lender = game.getPlayerById(current.fromPlayerId)!;
  const borrower = game.getPlayerById(current.toPlayerId)!;
  const merged = { ...current, ...offer };
  const termError = newContractTermsError(merged);
  if (termError) return { success: false, error: termError };
  const normalized = normalizeContractOffer(merged);
  const rejection = contractProposalRejectionWithoutTurn(game, lender, borrower, normalized.amount);
  if (rejection) return rejection;
  const contract = draftContract(game, {
    fromPlayer: lender,
    toPlayer: borrower,
    kind: normalized.kind,
    amount: normalized.amount,
    premiumRate: normalized.premiumRate,
    durationRounds: normalized.durationRounds
  });
  const buildTerms = TERM_BUILDERS[normalized.kind] || equityDraftTerms;
  const previousPending = game.pendingPlayerContract;
  game.pendingPlayerContract = null;
  let terms;
  try {
    terms = buildTerms(game, contract, { ...current, ...offer }, borrower);
  } finally {
    game.pendingPlayerContract = previousPending;
  }
  if (terms) return terms;
  contract.counterDepth = Math.min(2, (Number(current.counterDepth) || 0) + 1);
  // Whoever authored the surviving terms is the last proposer, so the decision passes to the other seat. Without this the
  // responder falls back to counterDepth parity, which points back at the editor when one seat negotiates twice in a row,
  // and the author could accept their own terms.
  contract.lastProposerId = actor.id;
  game.pendingPlayerContract = contract;
  game.feedMessage(actor.nickname + (negotiationType === 'counter' ? ' negotiated the ' : ' adjusted the ')
    + normalized.kind + ' contract terms.');
  if (negotiationType === 'counter') return { success: true, countered: true, contract };
  return { success: true, adjusted: true, contract };
}

function equityTransferSourceShareKey(source: ContractRecord): SourceShareKey {
  if (source.kind !== 'hybrid') return 'equityShare';
  if (source.status === 'converted' || source.equityShare == null) return 'conversionShare';
  return 'equityShare';
}

function equityTransferSnapshot({ game, seller, buyer, owner, source, tile, entry, sourceShareKey }: TransferBeforeArgs) {
  return {
    sellerCash: seller.cash,
    buyerCash: buyer.cash,
    sourceShare: source[sourceShareKey],
    sourceStatus: source.status,
    sourceTerminatedRound: source.terminatedRound,
    sourceEntryShare: entry.share,
    pending: game.pendingPlayerContract,
    contracts: [...game.playerContracts],
    sellerIds: [...seller.playerContractIds],
    buyerIds: [...buyer.playerContractIds],
    shares: [...tile.equityShares!],
    ownerIds: [...(owner?.playerContractIds || [])],
  };
}

function terminateEmptySourceShare({ game, source, tile, entry, sourceShareKey }: Pick<TransferBeforeArgs, 'game' | 'source' | 'tile' | 'entry' | 'sourceShareKey'>): void {
  if (source[sourceShareKey] !== 0) return;
  source.status = 'terminated';
  source.terminatedRound = game.roundNumber;
  tile.equityShares = tile.equityShares!.filter(item => item !== entry);
}

function createTransferredEquityContract({ game, transfer, buyer, source, tile }: Pick<TransferSettlement, 'game' | 'transfer' | 'buyer' | 'source' | 'tile'>): ContractRecord {
  return {
    id: 'contract_' + crypto.randomUUID(), kind: 'equity',
    fromPlayerId: buyer.id, toPlayerId: source.toPlayerId, amount: transfer.transferPrice,
    propertyIndex: tile.index, equityShare: transfer.transferSharePct, equityControl: 'passive',
    permanent: source.permanent === true, expiresRound: source.expiresRound ?? null,
    durationRounds: source.durationRounds, createdRound: game.roundNumber,
    acceptedRound: game.roundNumber, status: 'active', transferredFromContractId: source.id,
  };
}

function applyEquityTransferSettlement({ game, transfer, seller, buyer, owner, source, tile, entry }: TransferSettlement): ContractRecord {
  const sourceShareKey = equityTransferSourceShareKey(source);
  buyer.cash -= transfer.transferPrice;
  seller.cash += transfer.transferPrice;
  source[sourceShareKey]! -= transfer.transferSharePct;
  entry.share -= transfer.transferSharePct;
  terminateEmptySourceShare({ game, source, tile, entry, sourceShareKey });
  const contract = createTransferredEquityContract({ game, transfer, buyer, source, tile });
  game.playerContracts.push(contract);
  buyer.playerContractIds.push(contract.id);
  owner.playerContractIds.push(contract.id);
  tile.equityShares!.push({ holderId: buyer.id, share: transfer.transferSharePct, contractId: contract.id, control: 'passive' });
  game.pendingPlayerContract = null;
  game.feedMessage(`${seller.nickname} transferred ${transfer.transferSharePct}% equity to ${buyer.nickname} for $${transfer.transferPrice}.`);
  // The seller's share of the price can be the missing piece of the seller's
  // own parked debt, so the inflow retries that claim like every other
  // contract inflow does.
  settleRecipientParkedDebt(game, seller);
  return contract;
}

function restoreSourceTermination(source: ContractRecord, before: TransferBefore): void {
  source.status = before.sourceStatus;
  if (before.sourceTerminatedRound === undefined) delete source.terminatedRound;
  else source.terminatedRound = before.sourceTerminatedRound;
}

function restoreEquityTransferState({ game, seller, buyer, owner, source, tile, entry, sourceShareKey, before }: TransferBeforeArgs & { before: TransferBefore }): void {
  seller.cash = before.sellerCash;
  buyer.cash = before.buyerCash;
  source[sourceShareKey] = before.sourceShare;
  restoreSourceTermination(source, before);
  entry.share = before.sourceEntryShare;
  game.pendingPlayerContract = before.pending;
  game.playerContracts = before.contracts;
  seller.playerContractIds = before.sellerIds;
  buyer.playerContractIds = before.buyerIds;
  if (owner) owner.playerContractIds = before.ownerIds;
  tile.equityShares = before.shares;
}

function settleEquityTransfer(game: ContractGame, transfer: EquityTransfer): ContractResult {
  const seller = game.getPlayerById(transfer.fromPlayerId)!;
  const buyer = game.getPlayerById(transfer.toPlayerId)!;
  const check = equityTransferContext({
    game,
    seller,
    buyer,
    sourceContractId: transfer.sourceContractId,
    sharePct: transfer.transferSharePct,
    price: transfer.transferPrice,
  });
  if (check.error) return { success: false, error: check.error };
  const { source, tile, entry } = check;
  const owner = game.getPlayerById(source.toPlayerId)!;
  const sourceShareKey = equityTransferSourceShareKey(source);
  const before = equityTransferSnapshot({ game, seller, buyer, owner, source, tile, entry, sourceShareKey });
  try {
    const contract = applyEquityTransferSettlement({ game, transfer, seller, buyer, owner, source, tile, entry });
    return { success: true, accepted: true, contract };
  } catch (error) {
    restoreEquityTransferState({ game, seller, buyer, owner, source, tile, entry, sourceShareKey, before });
    return { success: false, error: 'Equity transfer failed; no assets moved.' };
  }
}

function collateralIsBorrowerDeed(game: ContractGame, collateral: MaybeTile, borrower: ContractPlayer): boolean {
  return Boolean(collateral && collateral.ownerId === borrower.id && !collateral.mortgaged && game.isTradeableTile(collateral));
}

function setContractCollateral(contract: ContractRecord, collateralIndices: number[]): void {
  contract.collateralTileIndices = collateralIndices;
  contract.collateralTileIndex = collateralIndices[0] ?? null;
}

function validateCollateralBasket(game: ContractGame, offer: EditableOffer, borrower: ContractPlayer): { error?: never; indices: number[] } | (TermError & { indices?: never }) {
  const indices = collateralIndicesForOffer(game, offer);
  if (!indices) return { error: 'Collateral must be an unencumbered deed owned by the borrower.' };
  for (const index of indices) {
    if (!collateralIsBorrowerDeed(game, game.getTile(index), borrower)) {
      return { error: 'Collateral must be an unencumbered deed owned by the borrower.' };
    }
  }
  return { indices };
}

// Term builders mutate the draft contract and return null, or return the
// rejection when the loan/equity specifics are invalid.
function loanDraftTerms(game: ContractGame, contract: DraftContract, offer: EditableOffer, borrower: ContractPlayer): ContractFailure | null {
  const basket = validateCollateralBasket(game, offer, borrower);
  if (basket.error) return { success: false, error: basket.error };
  contract.totalDue = contract.amount + playerLoanInterest(contract.amount, contract.premiumRate);
  contract.remaining = contract.totalDue;
  contract.dueRound = game.roundNumber + contract.durationRounds;
  contract.cureRound = contract.dueRound + 1;
  setContractCollateral(contract, basket.indices);
  stampCollateralAgreement(game, contract, basket.indices);
  return null;
}

function rentSharePropertyError(game: ContractGame, contract: ContractRecord, owner: MaybePlayer, ignoredContractId: ContractId | null = null): string | null {
  const property = game.getTile(Number(contract.propertyIndex));
  if (!property) return 'Rent shares need an unmortgaged deed owned by the recipient.';
  if (!rentShareDeedType(property)) return 'Rent shares need an unmortgaged deed owned by the recipient.';
  if (property.ownerId !== owner?.id) return 'Rent shares need an unmortgaged deed owned by the recipient.';
  if (property.mortgaged) return 'Rent shares need an unmortgaged deed owned by the recipient.';
  if (game.isLoanCollateral(owner, property)) return 'Rent shares need an unencumbered deed owned by the recipient.';
  const hasBlockingPledge = (game.playerContracts || []).some(candidate => candidate.id !== ignoredContractId
    && pledgeBlocksEquityEligibility(candidate, owner!, property));
  if (hasBlockingPledge) return 'Rent shares need an unencumbered deed owned by the recipient.';
  if (deedHasShareInterest(game, property, ignoredContractId)) return 'A deed may have only one rent-share investor.';
  return null;
}

function equityDraftTerms(game: ContractGame, contract: DraftContract, offer: EditableOffer, recipient: ContractPlayer): ContractFailure | null {
  const error = newContractTermsError({ ...offer, kind: 'equity' });
  if (error) return { success: false, error };
  contract.propertyIndex = Number(offer.propertyIndex);
  const propertyError = rentSharePropertyError(game, contract, recipient);
  if (propertyError) return { success: false, error: propertyError };
  contract.rentShareVersion = RENT_SHARE_VERSION;
  contract.equityShare = Math.max(5, Math.min(100, Math.floor(Number(offer.equityShare) || 5)));
  contract.equityControl = 'passive';
  contract.permanent = false;
  contract.expiresRound = game.roundNumber + contract.durationRounds;
  return null;
}

const TERM_BUILDERS = {
  loan: loanDraftTerms,
  equity: equityDraftTerms
};

function currentContractReceipt(cached: NonNullable<ReturnType<typeof memoizedResult>>): ContractResult {
  return cached.contract?.rulesVersion === CONTRACT_RULES_VERSION ? cached : { success: false, error: LEGACY_PENDING_ERROR };
}

export function proposeContract(game: ContractGame, socketId: string, offer: EditableOffer = {}): ContractResult {
  const entryRejection = contractOfferEntryRejection(game);
  if (entryRejection) return entryRejection;
  const termError = newContractTermsError(offer);
  if (termError) return { success: false, error: termError };
  const fromPlayer = game.getPlayerBySocket(socketId)!;
  const toPlayer = game.getPlayerById(offer.toPlayerId)!;
  const normalized = normalizeContractOffer(offer);
  const key = transactionKey('contract', fromPlayer?.id, normalized.requestId);
  const cached = memoizedResult(game, key);
  if (cached) return currentContractReceipt(cached);
  const rejection = contractProposalRejection(game, fromPlayer, toPlayer, normalized.amount);
  if (rejection) return rejection;
  const contract = draftContract(game, {
    fromPlayer,
    toPlayer,
    kind: normalized.kind,
    amount: normalized.amount,
    premiumRate: normalized.premiumRate,
    durationRounds: normalized.durationRounds
  });
  const buildTerms = TERM_BUILDERS[normalized.kind] || equityDraftTerms;
  const terms = buildTerms(game, contract, offer, toPlayer);
  if (terms) return terms;
  game.pendingPlayerContract = contract;
  if (fromPlayer.isBot) fromPlayer.botDealActionsThisTurn = (fromPlayer.botDealActionsThisTurn || 0) + 1;
  game.feedMessage(fromPlayer.nickname + ' sent a ' + normalized.kind + ' contract to ' + toPlayer.nickname + '.');
  return memoizeSuccess(game, key, { success: true, contract });
}

// A negotiation keeps the offer's lender and borrower, replaces only unaccepted terms, and transfers no cash until the lender accepts.
// It is off-turn for the borrower because it answers an already-open table obligation; the lender-funding guards still run.
export function counterContract(game: ContractGame, socketId: string, offer: EditableOffer = {}): ContractResult {
  const entryRejection = contractOfferEntryRejection(game);
  if (entryRejection) return entryRejection;
  const responder = game.getPlayerBySocket(socketId)!;
  const current = game.pendingPlayerContract;
  if (isLegacyContractAdjustment(current, offer)) return { success: false, error: LEGACY_PENDING_ERROR };
  if (!responseTargetMatches(responder, current)) {
    return { success: false, error: 'Only the receiving player can negotiate this contract.' };
  }
  const staleOffer = staleContractOffer(offer, current);
  if (staleOffer) return staleOffer;
  if (contractAtNegotiationLimit(current)) return negotiationLimitRejection();
  if (current.kind === 'equity-transfer') return equityTransferOffer(game, current, offer, responder.id);
  return negotiatedContractTerms({ game, current, offer, actor: responder, negotiationType: 'counter' });
}

function contractOfferEntryRejection(game: ContractGame): ContractFailure | null {
  const startedRejection = contractVerbRejection(game);
  if (startedRejection) return startedRejection;
  if (!playerFinanceEnabled(game)) return { success: false, error: FINANCE_DISABLED_ERROR };
  return null;
}

function isLegacyContractAdjustment(current: ContractRecord | null | undefined, offer: EditableOffer): boolean {
  if (!current) return false;
  if (current.rulesVersion === CONTRACT_RULES_VERSION) return false;
  if (current.kind !== 'loan') return true;
  if (offer.kind == null) return false;
  return offer.kind !== 'loan';
}

function validateContractAdjustmentRequest(game: ContractGame, socketId: string, offer: EditableOffer): ContractAdjustmentValidation {
  const editor = game.getPlayerBySocket(socketId);
  const current = game.pendingPlayerContract;
  if (isLegacyContractAdjustment(current, offer)) return { success: false, error: LEGACY_PENDING_ERROR };
  if (!editor) return { success: false, error: 'Only the sending player can adjust this contract.' };
  if (!current) return { success: false, error: 'Only the sending player can adjust this contract.' };
  if (contractLastProposerId(current) !== editor.id) return { success: false, error: 'Only the sending player can adjust this contract.' };
  const staleOffer = staleContractOffer(offer, current);
  if (staleOffer) return staleOffer;
  return { success: true, editor, current };
}

function applyContractAdjustment(game: ContractGame, current: ContractRecord, offer: EditableOffer, editor: ContractPlayer): ContractResult {
  if (current.kind === 'equity-transfer') return adjustEquityTransfer(game, current, offer, editor);
  if (contractAtNegotiationLimit(current)) return negotiationLimitRejection();
  return negotiatedContractTerms({ game, current, offer, actor: editor, negotiationType: 'adjust' });
}

export function adjustContract(game: ContractGame, socketId: string, offer: EditableOffer = {}): ContractResult {
  const entryRejection = contractOfferEntryRejection(game);
  if (entryRejection) return entryRejection;
  const validation = validateContractAdjustmentRequest(game, socketId, offer);
  if (!validation.success) return validation;
  return applyContractAdjustment(game, validation.current, offer, validation.editor);
}

function contractProposalRejectionWithoutTurn(game: ContractGame, fromPlayer: MaybePlayer, toPlayer: MaybePlayer, amount: number): ContractFailure | null {
  if (!isPairOfActivePlayers(fromPlayer, toPlayer)) return { success: false, error: 'Choose two active players.' };
  const otherObligationOpen = TABLE_OBLIGATION_FIELDS
    .filter(field => field !== 'pendingPlayerContract')
    .some(field => Boolean(game[field]));
  if (otherObligationOpen) return { success: false, error: 'Resolve the current table obligation first.' };
  if (!lenderCanFund(fromPlayer, amount)) return { success: false, error: 'The lender does not have enough cash for that offer.' };
  if (game.hasLoanBackedCash(fromPlayer)) return { success: false, error: 'Loan-backed cash cannot be used for player contracts.' };
  return null;
}

function responseTargetMatches(player: MaybePlayer, contract: MaybeContract): contract is ContractRecord {
  if (!player) return false;
  if (!contract) return false;
  return contractResponderId(contract) === player.id;
}

// Authoritative negotiation identity: whoever holds lastProposerId acted
// last, so the seat awaiting a decision is contractResponderId. Exported for
// the socket relay layer, which must route offers to the awaiting seat.
export function contractLastProposerId<Id extends NegotiationSeatId>(contract?: ContractNegotiation<Id> | null): Id | undefined {
  if (contract?.lastProposerId) return contract.lastProposerId;
  const depth = Math.max(0, Math.floor(Number(contract?.counterDepth) || 0));
  return depth % 2 === 0 ? contract?.fromPlayerId : contract?.toPlayerId;
}

export function contractResponderId<Id extends NegotiationSeatId>(contract?: ContractNegotiation<Id> | null): Id | undefined {
  return contractLastProposerId(contract) === contract?.fromPlayerId ? contract?.toPlayerId : contract?.fromPlayerId;
}

function lenderCanStillFund(lender: MaybePlayer, contract: ContractRecord): lender is ContractPlayer {
  if (!lender) return false;
  if (lender.bankrupt) return false;
  if (lender.disconnected) return false;
  return lender.cash >= contract.amount;
}

function recordEquityShare(game: ContractGame, contract: ContractRecord, lender: ContractPlayer): void {
  const property = game.getTile(contract.propertyIndex)!;
  const holders = Array.isArray(property.equityShares) ? property.equityShares : [];
  property.equityShares = [...holders, {
    holderId: lender.id,
    share: contract.equityShare!,
    contractId: contract.id,
    control: contract.equityControl,
    rentShareVersion: contract.rentShareVersion
  }];
}

// Terms are drafted when the offer is made, but a pending offer can sit through
// several rounds. The term a player agrees to is its length, so the due, cure
// and expiry rounds restart from the round of acceptance.
function anchorTermsToAcceptance(game: ContractGame, contract: ContractRecord): void {
  const duration = Number(contract.durationRounds);
  if (!Number.isFinite(duration) || duration < 1) return;
  if (contract.kind === 'loan' || contract.kind === 'hybrid') {
    contract.dueRound = game.roundNumber + duration;
    contract.cureRound = contract.dueRound + 1;
  }
  if (contract.kind === 'equity' && contract.expiresRound != null) contract.expiresRound = game.roundNumber + duration;
}

// Funding a contract moves cash, books the contract, records the equity share and clears the pending offer. A throw in any of
// those steps must not leave the table half-committed, so the touched state is captured first and restored on failure.
function fundedContractSnapshot(game: ContractGame, contract: ContractRecord, lender: ContractPlayer, player: ContractPlayer) {
  const property = contract.kind === 'equity' ? game.getTile(contract.propertyIndex) : null;
  return {
    terms: structuredClone(contract),
    lenderCash: lender.cash,
    playerCash: player.cash,
    lenderIds: Array.isArray(lender.playerContractIds) ? lender.playerContractIds.slice() : [],
    playerIds: Array.isArray(player.playerContractIds) ? player.playerContractIds.slice() : [],
    contracts: Array.isArray(game.playerContracts) ? game.playerContracts.slice() : [],
    pendingPlayerContract: game.pendingPlayerContract,
    property,
    propertyShares: property && Array.isArray(property.equityShares) ? property.equityShares.slice() : property?.equityShares
  };
}

function restoreFundedContract(game: ContractGame, contract: ContractRecord, lender: ContractPlayer, player: ContractPlayer, before: FundedBefore): void {
  lender.cash = before.lenderCash;
  player.cash = before.playerCash;
  lender.playerContractIds = before.lenderIds.slice();
  player.playerContractIds = before.playerIds.slice();
  game.playerContracts = before.contracts.slice();
  game.pendingPlayerContract = before.pendingPlayerContract;
  for (const key of Object.keys(contract) as (keyof ContractRecord)[]) delete (contract as Partial<ContractRecord>)[key];
  Object.assign(contract, before.terms);
  if (before.property) {
    if (before.propertyShares === undefined) delete before.property.equityShares;
    else before.property.equityShares = before.propertyShares;
  }
}

// Returns false when the activation could not be committed; the table is then
// exactly as it was and the offer is still open.
function activateFundedContract(game: ContractGame, contract: ContractRecord, lender: ContractPlayer, player: ContractPlayer): boolean {
  const before = fundedContractSnapshot(game, contract, lender, player);
  try {
    anchorTermsToAcceptance(game, contract);
    if (contract.kind === 'equity') recordEquityShare(game, contract, lender);
    lender.cash -= contract.amount;
    player.cash += contract.amount;
    contract.status = 'active';
    contract.acceptedRound = game.roundNumber;
    game.playerContracts.push(contract);
    lender.playerContractIds.push(contract.id);
    player.playerContractIds.push(contract.id);
    game.feedMessage(lender.nickname + ' and ' + player.nickname + ' activated a ' + contract.kind + ' contract.');
    // The pending offer is cleared only after the commit succeeded, so a
    // failed activation leaves the table obligation open.
    game.pendingPlayerContract = null;
    return true;
  } catch (error) {
    restoreFundedContract(game, contract, lender, player, before);
    return false;
  }
}

function signingParties(game: ContractGame, player: MaybePlayer, contract: ContractRecord):
  { lender: ContractPlayer; borrower: ContractPlayer } | ContractFailure {
  const lender = game.getPlayerById(contract.fromPlayerId);
  if (!lenderCanStillFund(lender, contract)) {
    game.pendingPlayerContract = null;
    return { success: false, error: 'The lender can no longer fund that contract.' };
  }
  if (game.hasLoanBackedCash(lender)) {
    game.pendingPlayerContract = null;
    return { success: false, error: 'Loan-backed cash cannot be used for player contracts.' };
  }
  if (game.spendableCash(lender) < contract.amount) return { success: false, error: AUCTION_COMMITTED_CASH_ERROR };
  if (!isLivePlayer(player)) {
    game.pendingPlayerContract = null;
    return { success: false, error: 'The contract can no longer be accepted.' };
  }
  return { lender, borrower: player! };
}

function acceptanceTermsRejection(game: ContractGame, player: ContractPlayer, contract: ContractRecord): ContractFailure | null {
  const termError = newContractTermsError(contract);
  if (termError) return { success: false, error: termError };
  if (isRentShareContract(contract)) {
    const error = rentSharePropertyError(game, contract, player, contract.id);
    if (error) return { success: false, error };
  }
  if (contract.kind === 'loan' && (!usesCollateralCredit(contract)
    || JSON.stringify(contract.collateralCreditQuotes) !== JSON.stringify(collateralQuoteFor(game, defaultCollateralIndices(contract))))) {
    return { success: false, error: 'The collateral quote changed; rebuild this loan offer.' };
  }
  // The legacy lifecycle seam treats round fields as materialized. A draft can
  // reach this pledge check before all round fields exist; it only reads the pledge.
  const settlementRejection = isRentShareContract(contract) ? null
    : contractSettlementRejection(game as LifecycleGame & Pick<ContractGame, 'isTradeableTile'>, player, contract as LifecycleContract);
  return settlementRejection;
}

function acceptContract(game: ContractGame, player: MaybePlayer, contract: ContractRecord): ContractResult {
  const parties = signingParties(game, player, contract);
  if ('error' in parties) return parties;
  const { lender, borrower } = parties;
  const rejection = acceptanceTermsRejection(game, borrower, contract);
  if (rejection) return rejection;
  if (!activateFundedContract(game, contract, lender, borrower)) {
    return { success: false, error: CONTRACT_ACTIVATION_FAILED };
  }
  // Same rescue rule as a bank loan: the borrower's new cash settles a parked debt.
  if (game.pendingPayment?.playerId === borrower.id) game.trySettlePendingPayment();
  return { success: true, accepted: true, contract };
}

function declineContract(game: ContractGame, player: ContractPlayer): ContractResult {
  game.pendingPlayerContract = null;
  game.feedMessage(player.nickname + ' declined the player contract.');
  return { success: true, accepted: false };
}

function contractResponseKey(playerId: SeatId | undefined, requestId: unknown): string | null {
  return transactionKey('contract-response', playerId, requestId ? normalizeRequestId(requestId) : null);
}

// A response memo records the contract it settled. A bare requestId is not an identity: reusing one against a different contract
// replayed the earlier result, reported success for an obligation still open, and stranded it ("Resolve the current table obligation first.").
// A memo replays only for the contract it settled (named by the request or pending now), or for a request naming no contract while none is pending.
function contractResponseMemoResult(
  entry: NonNullable<ReturnType<ContractGame['contractTransactions']['get']>>,
  game: ContractGame,
  contractId: unknown,
  requireCurrentRules: boolean
): ContractResult | null {
  const targetContractId = contractId || game.pendingPlayerContract?.id || null;
  if (targetContractId !== null && targetContractId !== (entry.contractId || null)) return null;
  if (requireCurrentRules && entry.rulesVersion !== CONTRACT_RULES_VERSION) return { success: false, error: LEGACY_PENDING_ERROR };
  return entry.result || null;
}

function contractResponseMemo(game: ContractGame, playerId: SeatId | undefined, requestId: unknown, contractId: unknown, requireCurrentRules = false): ContractResult | null {
  const key = contractResponseKey(playerId, requestId);
  if (!key) return null;
  const entry = game.contractTransactions.get(key);
  if (!entry) return null;
  return contractResponseMemoResult(entry, game, contractId, requireCurrentRules);
}

function memoizeContractResponse(game: ContractGame, playerId: SeatId | undefined, requestId: unknown, contractId: unknown, result: ContractResult): ContractResult {
  const key = contractResponseKey(playerId, requestId);
  if (!key) return result;
  if (!result.success) return result;
  game.contractTransactions.set(key, { rulesVersion: CONTRACT_RULES_VERSION, contractId: contractId || null, result });
  while (game.contractTransactions.size > MAX_CONTRACT_REPLAYS) {
    game.contractTransactions.delete(game.contractTransactions.keys().next().value!);
  }
  return result;
}

function isLegacyPendingContract(contract: MaybeContract): boolean {
  if (!contract) return false;
  if (contract.rulesVersion !== CONTRACT_RULES_VERSION) return true;
  if (contract.kind !== 'equity') return false;
  return !isRentShareContract(contract);
}

function contractResponseRejection(game: ContractGame, accept: unknown): ContractFailure | null {
  const startedRejection = contractVerbRejection(game);
  if (startedRejection || !accept) return startedRejection;
  if (!playerFinanceEnabled(game)) return { success: false, error: FINANCE_DISABLED_ERROR };
  if (isLegacyPendingContract(game.pendingPlayerContract)) return { success: false, error: LEGACY_PENDING_ERROR };
  return null;
}

function pendingResponseContract(game: ContractGame, player: MaybePlayer, contractId: unknown): ContractRecord | null {
  const contract = game.pendingPlayerContract;
  if (contractId && contract?.id !== contractId) return null;
  return responseTargetMatches(player, contract) ? contract : null;
}

function cashReservedForTransfer(game: ContractGame, borrower: MaybePlayer, transfer: EquityTransfer): boolean {
  // A raw shortfall must reach the settlement validator's own error.
  if (!borrower) return false;
  return borrower.cash >= transfer.transferPrice && game.spendableCash(borrower) < transfer.transferPrice;
}

function settleTransferResponse(game: ContractGame, contract: EquityTransfer): ContractResult {
  const result = settleEquityTransfer(game, contract);
  if (!result.success && game.pendingPlayerContract === contract) game.pendingPlayerContract = null;
  return result;
}

function completeContractResponse(game: ContractGame, player: MaybePlayer, contract: ContractRecord, accept: unknown, requestId: unknown): ContractResult {
  const settledContractId = contract.id;
  const borrower = game.getPlayerById(contract.toPlayerId);
  if (accept && contract.kind === 'equity-transfer') {
    const transfer = contract as EquityTransfer;
    // A reserve refusal keeps the offer open and does not memoize a response.
    if (cashReservedForTransfer(game, borrower, transfer)) return { success: false, error: AUCTION_COMMITTED_CASH_ERROR };
    const result = settleTransferResponse(game, transfer);
    return memoizeContractResponse(game, player?.id, requestId, settledContractId, result);
  }
  const result = accept ? acceptContract(game, borrower, contract) : declineContract(game, player!);
  return memoizeContractResponse(game, player?.id, requestId, settledContractId, result);
}

export function respondContract(game: ContractGame, socketId: string, accept: unknown, requestId: unknown = null, contractId: unknown = null): ContractResult {
  const rejection = contractResponseRejection(game, accept);
  if (rejection) return rejection;
  const player = game.getPlayerBySocket(socketId);
  const cached = contractResponseMemo(game, player?.id, requestId, contractId, Boolean(accept));
  if (cached) return cached;
  const contract = pendingResponseContract(game, player, contractId);
  if (!contract) return { success: false, error: 'No matching player contract was found.' };
  return completeContractResponse(game, player, contract, accept, requestId);
}

// A hybrid note repays like a loan until it converts; conversion ends the
// debt leg, so converted contracts are never repayable.
function repayableDebtKind(contract: ContractRecord): boolean {
  if (contract.kind === 'loan') return true;
  return contract.kind === 'hybrid';
}

function repayableLoan(contract: MaybeContract, borrower: MaybePlayer): contract is LoanContract {
  if (!borrower) return false;
  if (!contract) return false;
  if (!repayableDebtKind(contract)) return false;
  if (contract.toPlayerId !== borrower.id) return false;
  return ACTIVE_CONTRACT_STATUSES.includes(contract.status);
}

function repaymentAmount(contract: LoanContract, amount: unknown): number {
  const requested = amount == null ? contract.remaining : Math.floor(Number(amount));
  return Math.min(Math.max(0, requested), contract.remaining);
}

function repaymentCashRejection(game: ContractGame, borrower: ContractPlayer, payment: number): ContractFailure | null {
  if (!payment) return { success: false, error: 'You do not have enough cash for that repayment.' };
  if (borrower.cash < payment) return { success: false, error: 'You do not have enough cash for that repayment.' };
  if (game.spendableCash(borrower) < payment) return { success: false, error: AUCTION_COMMITTED_CASH_ERROR };
  return null;
}

export function repayContract(game: ContractGame, socketId: string, payload: Pick<EditableOffer, 'contractId' | 'amount' | 'requestId'> = {}): ContractResult {
  const startedRejection = contractVerbRejection(game);
  if (startedRejection) return startedRejection;
  const { contractId, amount, requestId } = payload;
  const borrower = game.getPlayerBySocket(socketId)!;
  const key = transactionKey('contract-repay', borrower?.id, requestId ? normalizeRequestId(requestId) : null);
  const cached = memoizedResult(game, key);
  if (cached) return cached;
  const contract = game.playerContractById(contractId);
  if (!repayableLoan(contract, borrower)) return { success: false, error: 'That loan is not available to repay.' };
  const lender = game.getPlayerById(contract.fromPlayerId);
  if (!lender) return { success: false, error: 'That loan is no longer available to repay.' };
  // Loan-backed cash cannot fund a player contract, and it cannot pay one
  // either: the proposal and the acceptance both refuse a loan-backed
  // lender, so a repayment has to refuse the same cash for the same reason.
  if (game.hasLoanBackedCash?.(borrower)) {
    return { success: false, error: 'Loan-backed cash cannot be used for player contracts.' };
  }
  const payment = repaymentAmount(contract, amount);
  const rejection = repaymentCashRejection(game, borrower, payment);
  if (rejection) return rejection;
  const result = settleLoanRepayment(game, contract, borrower, payment, lender);
  return memoizeSuccess(game, key, result);
}

function settleLoanRepayment(game: ContractGame, contract: LoanContract, borrower: ContractPlayer, payment: number, lender: MaybePlayer = null): ContractResult {
  borrower.cash -= payment;
  if (lender) lender.cash += payment;
  contract.remaining -= payment;
  if (contract.remaining <= 0) {
    contract.remaining = 0;
    contract.status = 'paid';
    contract.paidRound = game.roundNumber;
  }
  game.feedMessage(borrower.nickname + ' repaid $' + payment + ' on a player loan.');
  // The repayment can be the missing piece of the lender's own parked debt.
  if (lender) settleRecipientParkedDebt(game, lender);
  return { success: true, contract };
}

import { collateralCreditPlan, usesCollateralCredit, settleCollateralAtomically, recordCollateralCredit, type CollateralPlan } from './collateralSettlement.js';
import type { LifecycleContract, LifecycleGame, LifecyclePlayer, DefaultOptions } from './contractLifecycle.js';
import type { LoanGame, LoanPlayer, BankLoan } from './loanLogic.js';

// Settlement rules for bankruptcy, debt claims, and the obligations a
// quitting or eliminated seat must not leave behind. Pure module: it only
// mutates the GameState it is handed, so the rules stay testable in isolation.

type SeatId = string | number;
type AnySeat = { id: SeatId; nickname: string };
type MaybeLifecyclePlayer = LifecyclePlayer | null | undefined;
type DeedIndex = number | string;
type Deed = NonNullable<ReturnType<LifecycleGame['getTile']>>;
type MaybeDeed = Deed | null | undefined;
type Failure = { success: false; error: string };
type Payment<TId> = { playerId?: TId | null; creditorId?: TId | null; amountRemaining?: number };
type QueuedPayment<TId> = { payment?: Payment<TId> | null };
type TradeReference = { fromPlayerId?: SeatId | null; toPlayerId?: SeatId | null };
type TurnOptions = { allowExtraRoll?: boolean };

interface SeatDebtGame<T extends AnySeat> {
  pendingPayment?: Payment<T['id']> | null;
  pendingPaymentQueue?: (QueuedPayment<T['id']> | null | undefined)[] | null;
  getPlayerById(id: T['id']): T | null | undefined;
  feedMessage(message: string): void;
}

interface SeatExitGame extends SeatDebtGame<LifecyclePlayer> {
  pendingPurchaseOffer?: { playerId?: SeatId | null } | null;
  pendingPaymentTurnOptions?: TurnOptions | null;
  pendingTrade?: TradeReference | null;
  pendingPlayerContract?: TradeReference | null;
  hasRolled?: boolean;
  currentPlayerId?: SeatId | null;
  clearSponsoredPurchaseForPlayer?(playerId: SeatId): void;
  removeQueuedPaymentsForPlayer?(playerId: SeatId): void;
  clearPendingPayment(): void;
  resolveTurnAfterAction(options: TurnOptions): unknown;
}

export interface DefaultClaim {
  id: string;
  contractId: SeatId;
  lenderId: SeatId | null;
  borrowerId: SeatId | null;
  principal: number;
  remaining: number;
  collateralTileIndex: DeedIndex | null;
  collateralTileIndices?: DeedIndex[];
  reason: string;
  status: 'open' | 'settled' | 'written-off';
  createdRound: number;
  writtenOffRound?: number;
  settledRound?: number;
  collateralCreditApplied?: number;
  defaultedPrincipal?: number;
}

export interface DefaultContractFields {
  amount?: number;
  totalDue?: number;
  remaining?: number;
  defaultedPrincipal?: number;
  defaultReason?: string;
  defaultedRound?: number;
  defaultClaimId?: string;
  residualDebt?: number;
  residualWrittenOff?: number;
  unrecordedDefault?: boolean;
}

type RecheckGame = LifecycleGame & { isTradeableTile(tile: Deed): boolean };
type ClaimSettlement = { success: true; contractId: SeatId; paid: number; remaining: number; status: DefaultClaim['status'] };
type EquityShare = { contractId: SeatId; holderId: SeatId; share: unknown };

function involvesPlayer(obligation: TradeReference, playerId: SeatId): boolean {
  if (obligation.fromPlayerId === playerId) return true;
  return obligation.toPlayerId === playerId;
}

function deedStillHeldBy(deed: MaybeDeed, playerId: SeatId): boolean {
  if (!deed) return false;
  if (deed.ownerId !== playerId) return false;
  if (deed.mortgaged) return false;
  return !(deed.houseCount > 0);
}

function rejectContract(game: LifecycleGame, error: string): Failure {
  game.pendingPlayerContract = null;
  return { success: false, error };
}

function loanCollateralIndices(contract: LifecycleContract): DeedIndex[] {
  if (Array.isArray(contract.collateralTileIndices) && contract.collateralTileIndices.length) {
    return contract.collateralTileIndices;
  }
  return contract.collateralTileIndex == null ? [] : [contract.collateralTileIndex];
}

// The proposal validated the whole basket, so settlement must re-validate it the same way.
// The singular collateralTileIndex is only a legacy alias, so checking it alone lets later deeds
// through already sold or mortgaged. A plain loan and the funded leg of a hybrid are both secured by the basket.
function pledgedCollateralRejection(game: RecheckGame, player: LifecyclePlayer, contract: LifecycleContract): Failure | null {
  const indices = loanCollateralIndices(contract);
  if (!indices.length) return null;
  for (const index of indices) {
    const collateral = game.getTile(Number(index));
    if (!deedStillHeldBy(collateral, player.id) || collateral!.mortgaged || !game.isTradeableTile(collateral!)) {
      return rejectContract(game, 'The loan collateral is no longer available.');
    }
  }
  return null;
}

function loanCollateralRejection(game: RecheckGame, player: LifecyclePlayer, contract: LifecycleContract): Failure | null {
  if (contract.kind !== 'loan') return null;
  return pledgedCollateralRejection(game, player, contract);
}

function propertyShareRejection(game: LifecycleGame, player: LifecyclePlayer, contract: LifecycleContract, share: number): Failure | null {
  const property = game.getTile(contract.propertyIndex);
  if (!deedStillHeldBy(property, player.id)) return rejectContract(game, 'The equity property is no longer available.');
  const shares = Array.isArray(property!.equityShares) ? property!.equityShares : [];
  const materializedIds = new Set(shares.map(entry => entry?.contractId).filter(Boolean));
  const existingShare = shares.reduce((sum, entry) => {
    const value = Number(entry?.share);
    return sum + (Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : 0);
  }, 0);
  const pendingContracts = (game.playerContracts || []).reduce((sum, candidate) => {
    if (candidate.id === contract.id || materializedIds.has(candidate.id)) return sum;
    if (Number(candidate.propertyIndex) !== Number(property!.index)) return sum;
    if (!['active', 'due', 'converted'].includes(candidate.status)) return sum;
    if (!['equity', 'hybrid'].includes(candidate.kind)) return sum;
    return sum + (Number(candidate.equityShare || candidate.conversionShare) || 0);
  }, 0);
  if (existingShare + pendingContracts + share > 100) return rejectContract(game, 'The property has no remaining equity.');
  return null;
}

function equityContractRejection(game: LifecycleGame, player: LifecyclePlayer, contract: LifecycleContract): Failure | null {
  return propertyShareRejection(game, player, contract, contract.equityShare as number);
}

function hybridContractRejection(game: RecheckGame, player: LifecyclePlayer, contract: LifecycleContract): Failure | null {
  // A hybrid note is a funded loan until it converts: the loan leg is secured
  // by the pledged basket, the equity leg by the conversion target. Both were
  // validated at proposal, so both must still stand at acceptance.
  return pledgedCollateralRejection(game, player, contract)
    || propertyShareRejection(game, player, contract, contract.conversionShare);
}

// Re-validate contract security at settlement time: pledged deeds can be
// sold, mortgaged, or lost between proposal and acceptance, and the payer
// must not fund against vanished security.
export function contractSettlementRejection(game: RecheckGame, player: LifecyclePlayer, contract: LifecycleContract): Failure | null {
  if (contract.kind === 'equity') return equityContractRejection(game, player, contract);
  if (contract.kind === 'hybrid') return hybridContractRejection(game, player, contract);
  return loanCollateralRejection(game, player, contract);
}

// Bankruptcy is the player's decision, not the server's verdict. These are
// the only three ways the table can refuse a voluntary exit.
export function bankruptcyRefusal(game: { started?: boolean }, player: { bankrupt?: boolean; disconnected?: boolean } | null | undefined): Failure | null {
  if (!player) return { success: false, error: 'Player not found.' };
  if (!game.started) return { success: false, error: 'The game has not started.' };
  if (player.bankrupt) return { success: false, error: 'That player is already out of the game.' };
  if (player.disconnected) return { success: false, error: 'That player is unavailable right now.' };
  return null;
}

// Every claim a seat owes, in table order: the head first, then the queue.
function debtsOwedBy<TId extends SeatId>(game: { pendingPayment?: Payment<TId> | null; pendingPaymentQueue?: (QueuedPayment<TId> | null | undefined)[] | null }, playerId: TId): Payment<TId>[] {
  const debts: Payment<TId>[] = [];
  if (game.pendingPayment?.playerId === playerId) debts.push(game.pendingPayment);
  (game.pendingPaymentQueue || []).forEach(entry => {
    if (entry?.payment?.playerId === playerId) debts.push(entry.payment);
  });
  return debts;
}

// Who is owed the settlement debt (creditor null means the bank), and whether the seat owes anything
// at all (no debt means a voluntary retirement). A queued claim settles like the head: its creditor is
// the one the estate passes to.
export function outstandingDebtFor<T extends AnySeat>(game: SeatDebtGame<T>, player: T): { owes: boolean; creditor: T | null | undefined } {
  const [debt] = debtsOwedBy(game, player.id);
  if (!debt) return { owes: false, creditor: null };
  const creditor = debt.creditorId ? game.getPlayerById(debt.creditorId) : null;
  return { owes: true, creditor };
}

// A departing debtor's queued claims leave the queue with its estate. The first claim owed to the
// estate's creditor is paid by the estate; every other claim the seat owes is written off in the feed,
// so none leaves the queue unannounced. The caller clears the head claim, since each exit settles it differently.
export function settleQueuedDebtsOf<T extends AnySeat>(game: SeatDebtGame<T>, player: T, estateCreditor: T | null = null): void {
  const queue = Array.isArray(game.pendingPaymentQueue) ? game.pendingPaymentQueue : [];
  const owed = queue.filter((entry): entry is { payment: Payment<T['id']> } => entry?.payment?.playerId === player.id);
  if (!owed.length) return;
  const estateId = estateCreditor ? estateCreditor.id : null;
  // When the seat also owns the head, the estate's claim is the head, not a
  // queued one.
  const estateClaim = game.pendingPayment?.playerId === player.id
    ? -1
    : owed.findIndex(entry => (entry.payment.creditorId ?? null) === estateId);
  game.pendingPaymentQueue = queue.filter(entry => entry?.payment?.playerId !== player.id);
  owed.forEach((entry, index) => {
    if (index === estateClaim) return;
    const { amountRemaining, creditorId } = entry.payment;
    const creditor = creditorId ? game.getPlayerById(creditorId) : null;
    game.feedMessage(`${player.nickname}'s $${amountRemaining} debt to ${creditor ? creditor.nickname : 'the bank'} was written off.`);
  });
}

// A quitting seat must not leave obligations held by it blocking the rest
// of the table (pending offers gate trades, market, and casino).
const QUIT_OBLIGATIONS = [
  { key: 'pendingTrade', suffix: 'A pending trade was cancelled.' },
  { key: 'pendingPlayerContract', suffix: 'A pending contract was cancelled.' }
] as const;

// `estateCreditor` is the creditor the seat's estate settles to (null = the
// bank or no debt), as reported by outstandingDebtFor.
export function clearQuitObligations(game: SeatExitGame, player: LifecyclePlayer, estateCreditor: MaybeLifecyclePlayer = null): void {
  game.clearSponsoredPurchaseForPlayer?.(player.id);
  // The seat's own claims settle before the head is touched: clearing the
  // head promotes the next queued claim, which must never be this seat's.
  settleQueuedDebtsOf(game, player, estateCreditor);
  game.removeQueuedPaymentsForPlayer?.(player.id);
  if (game.pendingPurchaseOffer?.playerId === player.id) game.pendingPurchaseOffer = null;
  // A pending payment cannot keep running after either side exits. The debtor's cash is handled by the
  // bankruptcy caller first; this clear only removes the now-unresolvable table gate. Keep it silent so the
  // existing bankruptcy announcement stays the first user-facing result.
  const pendingPayment = game.pendingPayment;
  if (pendingPayment && (pendingPayment.playerId === player.id || pendingPayment.creditorId === player.id)) {
    // A staying debtor who rolled onto this debt resumes its roll when the debt
    // goes (mirrors collectPendingPayment): the continuation only ever ran from
    // the payment, so without it the turn stays wedged at "Resolve your roll".
    const turnOptions = game.pendingPaymentTurnOptions || {};
    const resumesRoll = pendingPayment.playerId !== player.id
      && game.hasRolled && pendingPayment.playerId === game.currentPlayerId;
    game.clearPendingPayment();
    if (resumesRoll) game.resolveTurnAfterAction(turnOptions);
  }
  QUIT_OBLIGATIONS.forEach(({ key, suffix }) => {
    const obligation = game[key];
    if (!obligation) return;
    if (!involvesPlayer(obligation, player.id)) return;
    game[key] = null;
    game.feedMessage(`${player.nickname} left the table. ${suffix}`);
  });
}

function canSeizeLoanCollateral(borrower: MaybeLifecyclePlayer, lender: MaybeLifecyclePlayer, collateral: MaybeDeed): boolean {
  if (!borrower) return false;
  if (borrower.bankrupt) return false;
  if (!lender) return false;
  return collateral?.ownerId === borrower.id;
}

// A past-due player loan seizes collateral still held by the borrower (never from a bankrupt seat),
// marks the pledge lost, files the lender's claim and closes the contract. Every default reaches this seam,
// so it is also where the claim ledger collects matured claims. The claim just filed is skipped until the next round.
export function handlePlayerLoanDefault(game: LifecycleGame, contract: LifecycleContract, options: DefaultOptions = {}): void | boolean {
  if (usesCollateralCredit(contract)) return defaultPlayerLoanWithCredit(game, contract, options);
  const { reason = 'loan-default' } = options;
  const borrower = game.getPlayerById(contract.toPlayerId);
  const lender = game.getPlayerById(contract.fromPlayerId);
  const collateral = contract.collateralTileIndex == null ? null : game.getTile(contract.collateralTileIndex);
  if (canSeizeLoanCollateral(borrower, lender, collateral)) game.applyPropertyOwnershipChange(borrower!, lender!, collateral!);
  if (borrower) {
    if (contract.collateralTileIndex != null) borrower.collateralLost = true;
  }
  const principal = Math.max(0, Math.floor(Number(contract.remaining ?? contract.totalDue ?? contract.amount) || 0));
  // Keep the unpaid principal as a server-side claim even when no collateral
  // remains. Marking only a terminal status would destroy the lender's
  // recovery path on failed hybrid conversion.
  contract.defaultedPrincipal = principal;
  contract.defaultReason = reason;
  contract.unsecuredDefault = contract.collateralTileIndex == null;
  recordDefaultClaim(game, contract, principal);
  contract.status = 'defaulted';
  contract.defaultedRound = game.roundNumber;
  game.feedMessage((borrower?.nickname || 'PLAYER') + ' defaulted on a player loan.');
  settleDefaultClaims(game);
}

function defaultPlayerLoanWithCredit(game: LifecycleGame, contract: LifecycleContract, { reason = 'loan-default', allowBankruptCollateral = false }: DefaultOptions = {}): boolean {
  if (!['active', 'due'].includes(contract.status)) return false;
  const borrower = game.getPlayerById(contract.toPlayerId);
  const lender = game.getPlayerById(contract.fromPlayerId);
  if (borrower?.bankrupt && !allowBankruptCollateral) return false;
  const outstanding = Math.max(0, Math.floor(Number(contract.remaining ?? contract.totalDue ?? contract.amount) || 0));
  const plan = collateralCreditPlan(game, lender && !lender.bankrupt ? borrower : null, contract, outstanding, { allowBankruptCollateral });
  // A live debtor can retry next round. A legally departing seat cannot, so
  // its residual is retained as an explicit write-off even without ledger room.
  if (plan.remaining > 0 && !allowBankruptCollateral && !canRecordDefaultClaim(game, contract)) return false;
  return settleCollateralAtomically(game, contract, () => {
    for (const index of plan.seizedTileIndices) game.applyPropertyOwnershipChange(borrower!, lender!, game.getTile(index)!);
    if (plan.seizedTileIndices.length) borrower!.collateralLost = true;
    recordCollateralCredit(contract, plan, game.roundNumber);
    contract.defaultReason = reason;
    if (plan.remaining > 0) recordResidualClaim(game, contract, plan, { allowBankruptCollateral });
    game.feedMessage(`${borrower?.nickname || 'PLAYER'} defaulted on a player loan. Collateral credit: $${plan.credit}; residual debt: $${plan.remaining}.`);
    if (allowBankruptCollateral && plan.remaining > 0) game.feedMessage(`The $${plan.remaining} residual player-loan debt was written off on exit.`);
    if (!allowBankruptCollateral) settleDefaultClaims(game);
  });
}

function recordResidualClaim(game: LifecycleGame, contract: LifecycleContract, plan: CollateralPlan, { allowBankruptCollateral }: DefaultOptions): void {
  const claim = recordDefaultClaim(game, contract, plan.remaining);
  if (!claim && !allowBankruptCollateral) throw new Error('The residual claim could not be recorded.');
  if (claim) stampResidualClaim(claim, plan, { allowBankruptCollateral }, game.roundNumber);
  if (!allowBankruptCollateral) return;
  contract.residualWrittenOff = plan.remaining;
  if (!claim) contract.unrecordedDefault = true;
}

function stampResidualClaim(claim: DefaultClaim, plan: CollateralPlan, { allowBankruptCollateral }: DefaultOptions, roundNumber: number): void {
  claim.collateralTileIndex = plan.seizedTileIndices[0] ?? null;
  claim.collateralTileIndices = plan.seizedTileIndices.slice();
  claim.collateralCreditApplied = plan.credit;
  claim.defaultedPrincipal = plan.outstanding;
  if (!allowBankruptCollateral) return;
  claim.status = 'written-off';
  claim.writtenOffRound = roundNumber;
}

const DEFAULT_CLAIM_LIMIT = 200;

// The ledger cap keeps saved games bounded, but an open claim is a lender's
// live recovery record. Only terminal history may be evicted to make room.
function trimTerminalDefaultClaims(claims: DefaultClaim[], limit: number): void {
  for (let index = 0; index < claims.length && claims.length > limit;) {
    if (claims[index].status === 'open') {
      index += 1;
      continue;
    }
    claims.splice(index, 1);
  }
}

// Defaults are kept in a server-owned claim ledger, not only as fields on a terminal contract. This
// gives unsecured hybrids a deterministic recovery path without minting cash or exposing claims publicly.
// True when recordDefaultClaim would succeed now: the contract has a claim, a slot is free, or a terminal claim can be trimmed.
export function canRecordDefaultClaim(game: LifecycleGame, contract: LifecycleContract): boolean {
  const claims = game.defaultClaims || [];
  if (claims.some(claim => claim.contractId === contract.id)) return true;
  if (claims.length < DEFAULT_CLAIM_LIMIT) return true;
  return claims.some(claim => claim.status !== 'open');
}

export function recordDefaultClaim(game: LifecycleGame, contract: LifecycleContract, principal: unknown = 0): DefaultClaim | null {
  game.defaultClaims ||= [];
  const existing = game.defaultClaims.find(claim => claim.contractId === contract.id);
  if (existing) return existing;
  const claim: DefaultClaim = {
    id: `claim_${String(contract.id || '').slice(0, 80)}`,
    contractId: contract.id,
    lenderId: contract.fromPlayerId || null,
    borrowerId: contract.toPlayerId || null,
    principal: Math.max(0, Math.floor(Number(principal) || 0)),
    remaining: Math.max(0, Math.floor(Number(principal) || 0)),
    collateralTileIndex: contract.collateralTileIndex ?? null,
    reason: String(contract.defaultReason || 'loan-default').slice(0, 80),
    status: 'open',
    createdRound: Math.max(0, Math.floor(Number(game.roundNumber) || 0))
  };
  if (game.defaultClaims.length >= DEFAULT_CLAIM_LIMIT) {
    trimTerminalDefaultClaims(game.defaultClaims, DEFAULT_CLAIM_LIMIT - 1);
  }
  // Every retained entry is still open: reject the new claim rather than
  // erasing a lender's live recovery record.
  if (game.defaultClaims.length >= DEFAULT_CLAIM_LIMIT) return null;
  game.defaultClaims.push(claim);
  contract.defaultClaimId = claim.id;
  return claim;
}

export function settleDefaultClaim(game: LifecycleGame, contractId: SeatId, amount: unknown = null): ClaimSettlement | Failure {
  const claim = (game.defaultClaims || []).find(candidate => candidate.contractId === contractId && candidate.status === 'open');
  if (!claim) return { success: false, error: 'That default claim is no longer open.' };
  const borrower = game.getPlayerById?.(claim.borrowerId);
  const lender = game.getPlayerById?.(claim.lenderId);
  if (!borrower || !lender || borrower.bankrupt || lender.bankrupt) return { success: false, error: 'That default claim cannot be settled.' };
  const hasRequestedAmount = amount !== null && amount !== undefined;
  const requested = hasRequestedAmount ? Number(amount) : claim.remaining;
  if (!Number.isFinite(requested) || requested <= 0) return { success: false, error: 'Default-claim repayment must be a positive whole amount.' };
  const payment = Math.min(claim.remaining, Math.floor(requested));
  // Only free cash pays a claim: the leading bid of an open auction is
  // reserved, and a seat that still owes a parked debt needs every dollar for it.
  const free = typeof game.spendableCash === 'function' ? Number(game.spendableCash(borrower)) : Number(borrower.cash);
  if (!payment || free < payment) return { success: false, error: 'You do not have enough cash to settle the default claim.' };
  if (debtsOwedBy(game, borrower.id).length) return { success: false, error: 'Settle your pending payment before a default claim.' };
  borrower.cash -= payment;
  lender.cash += payment;
  claim.remaining -= payment;
  const contract = (game.playerContracts || []).find(candidate => candidate.id === contractId);
  if (usesCollateralCredit(contract)) {
    contract!.remaining = claim.remaining;
    contract!.residualDebt = claim.remaining;
  }
  if (claim.remaining <= 0) {
    claim.remaining = 0;
    claim.status = 'settled';
    claim.settledRound = Math.max(0, Math.floor(Number(game.roundNumber) || 0));
  }
  game.feedMessage?.(`${borrower.nickname || 'Player'} paid $${payment} toward a default claim.`);
  return { success: true, contractId, paid: payment, remaining: claim.remaining, status: claim.status };
}

// The deterministic recovery path the ledger promises, and the only production caller of settleDefaultClaim. The two debt beats
// sweep it: the contract default path and the bankruptcy ladder. Claims are paid oldest first, only from the round after filing, and only in full,
// so a claim cannot push a survivor into bankruptcy. Claims whose borrower or lender has left stay open as the write-off record.
export function settleDefaultClaims(game: LifecycleGame): number {
  const round = Math.max(0, Math.floor(Number(game.roundNumber) || 0));
  const matured = (game.defaultClaims || []).filter(claim => claim.status === 'open' && Number(claim.createdRound) < round);
  return matured.reduce((settled, claim) => {
    const result = settleDefaultClaim(game, claim.contractId);
    return result.success ? settled + 1 : settled;
  }, 0);
}

// Both sides of a maturing player loan hear about it in the feed.
export function announceLoanDue(game: LifecycleGame, contract: LifecycleContract, borrower: LifecyclePlayer): void {
  borrower.loanWarningSeen = true;
  game.feedMessage(borrower.nickname + ' owes $' + contract.remaining + ' on a player loan.');
  const lender = game.getPlayerById(contract.fromPlayerId);
  if (!lender) return;
  game.feedMessage(lender.nickname + ' is owed $' + contract.remaining + ' by ' + borrower.nickname + '.');
}

// Share percentages are clamped to 5-100 at proposal, but stored tiles can predate that, so a non-finite or non-positive share
// must never reach the cash arithmetic as NaN. Equity stays payable while its contract is live (an active agreement, or a converted hybrid still earning).
// Mirrors equityShareContractLive in contractLogic.js, kept local because that module imports this one.
function equityShareContractLive(contract: LifecycleContract): boolean {
  if (contract.status === 'active') return true;
  return contract.status === 'converted';
}

function payableEquityContract(game: LifecycleGame, share: EquityShare): LifecycleContract | null {
  const contract = game.playerContractById(share.contractId);
  if (!contract) return null;
  if (!equityShareContractLive(contract)) return null;
  return contract;
}

function payableEquityHolder(game: LifecycleGame, share: EquityShare): LifecyclePlayer | null {
  const holder = game.getPlayerById(share.holderId);
  if (!holder) return null;
  if (holder.bankrupt) return null;
  return holder;
}

export function equitySharePayable(game: LifecycleGame, share: EquityShare) {
  const contract = payableEquityContract(game, share);
  if (!contract) return null;
  const holder = payableEquityHolder(game, share);
  if (!holder) return null;
  const sharePct = Number(share.share);
  if (!Number.isFinite(sharePct)) return null;
  if (sharePct <= 0) return null;
  return { contract, holder, sharePct: Math.min(100, sharePct) };
}

export function resolveUnsecuredBankDefault(game: LoanGame, player: LoanPlayer, loan: BankLoan): void {
  game.feedMessage(`${player.nickname} defaulted on an unsecured bank loan.`);
  const owed = Math.max(0, Math.floor(Number(loan.remaining) || 0));
  if (owed <= 0) return;
  if (player.cash >= owed) {
    player.cash -= owed;
    game.feedMessage(`${player.nickname} paid the bank $${owed} on default.`);
    return;
  }
  game.openDebtSettlement({
    player,
    creditor: null,
    amount: owed,
    message: 'The bank calls in a defaulted loan.',
    turnOptions: {},
    hooks: {}
  });
}

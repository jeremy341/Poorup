// Round-by-round contract processing: loan due dates and defaults (with collateral seizure), hybrid conversion, equity expiry,
// and the rent-share payouts equity holders receive.
import { usesCollateralCredit } from './collateralSettlement.js';
import { isRentShareContract } from './rentShareRules.js';
import { announceLoanDue, canRecordDefaultClaim, equitySharePayable, handlePlayerLoanDefault, type DefaultClaim, type DefaultContractFields } from './bankruptcyLogic.js';
import type { CollateralContract, CollateralPlayer } from './contractCollateral.js';
import { equityCapReached, isEquityEligibleProperty, settleRecipientParkedDebt, type ContractGuardGame, type EquityProperty } from './contractGuards.js';

type SeatId = string | number;
type OptionalSeatId = SeatId | null | undefined;
type DeedIndex = number | string;

interface EquityShare {
  holderId: SeatId;
  share: number;
  contractId: SeatId;
  control?: string;
}

export interface LifecycleContract extends CollateralContract, DefaultContractFields {
  id: SeatId;
  fromPlayerId?: OptionalSeatId;
  propertyIndex?: DeedIndex | null;
  collateralTileIndices?: DeedIndex[] | null;
  collateralTileIndex?: DeedIndex | null;
  collateralCreditVersion?: unknown;
  cureRound: number;
  dueRound: number;
  expiresRound?: number | null;
  conversionShare: number;
  convertedRound?: number;
  unpaidRentShare?: number;
  rentCollected?: number;
  unsecuredDefault?: boolean;
}

export interface LifecyclePlayer extends CollateralPlayer {
  id: SeatId;
  nickname: string;
  cash: number;
  bankrupt?: boolean;
  collateralLost?: boolean;
  loanWarningSeen?: boolean;
  rentCollected?: number;
}

interface Deed extends EquityProperty {
  name?: string;
  equityShares?: EquityShare[];
}

export interface LifecycleGame extends ContractGuardGame {
  roundNumber: number;
  playerContracts: LifecycleContract[];
  defaultClaims?: DefaultClaim[] | null;
  pendingPayment?: { playerId?: OptionalSeatId; creditorId?: OptionalSeatId; amountRemaining?: number } | null;
  pendingPaymentQueue?: { payment?: { playerId?: OptionalSeatId; creditorId?: OptionalSeatId; amountRemaining?: number } | null }[] | null;
  spendableCash?(player: LifecyclePlayer): number;
  getTile(index: DeedIndex | null | undefined): Deed | null | undefined;
  getPlayerById(id: OptionalSeatId): LifecyclePlayer | null | undefined;
  playerContractById(id: SeatId): LifecycleContract | null | undefined;
  applyPropertyOwnershipChange(borrower: LifecyclePlayer, lender: LifecyclePlayer, deed: Deed): unknown;
  feedMessage(message: string): void;
  creditRentTo?(holder: LifecyclePlayer, payer: LifecyclePlayer, amount: number): void;
}

export interface DefaultOptions { reason?: string; allowBankruptCollateral?: boolean }

function equityContractExpired(game: LifecycleGame, contract: LifecycleContract): boolean {
  if (contract.kind !== 'equity') return false;
  if (contract.status !== 'active') return false;
  if (!contract.expiresRound) return false;
  return game.roundNumber >= contract.expiresRound;
}

export function expireEquityContract(game: LifecycleGame, contract: LifecycleContract): boolean {
  if (!equityContractExpired(game, contract)) return false;
  const property = game.getTile(contract.propertyIndex);
  if (property) {
    const shares = Array.isArray(property.equityShares) ? property.equityShares : [];
    const entry = shares.find(item => item.contractId === contract.id);
    // A carried unpaidRentShare is real money the holder earned but the owner
    // could not pay. On expiry the share is stripped, so settle it explicitly
    // as a written-off line item: silently dropping it would strand the
    // balance with no record.
    const carried = Math.max(0, Math.floor(Number(contract.unpaidRentShare) || 0));
    if (carried > 0) {
      const holder = entry ? game.getPlayerById(entry.holderId) : null;
      game.feedMessage(`${holder ? holder.nickname : 'A shareholder'}'s rent share on ${property.name || 'a property'} expired with $${carried} unpaid — written off.`);
      contract.unpaidRentShare = 0;
    }
    property.equityShares = shares.filter(item => item.contractId !== contract.id);
  }
  contract.status = 'expired';
  return true;
}

function handleDueLoanContract(game: LifecycleGame, contract: LifecycleContract): void {
  if (game.roundNumber <= contract.cureRound) return;
  defaultPlayerLoanWithBasket(game, contract);
}

function defaultPlayerLoanWithBasket(game: LifecycleGame, contract: LifecycleContract, options: DefaultOptions = {}): void {
  if (usesCollateralCredit(contract)) {
    handlePlayerLoanDefault(game, contract, options);
    return;
  }
  // A default without a recovery claim would seize collateral and close the loan with nothing for the lender to collect. When the
  // claim ledger is full, change nothing and leave the contract due; the next round retries once a slot frees up.
  if (!canRecordDefaultClaim(game, contract)) return;
  const borrower = game.getPlayerById(contract.toPlayerId);
  const lender = game.getPlayerById(contract.fromPlayerId);
  const indices = defaultCollateralIndices(contract);
  defaultPlayerLoanBalance(game, contract, options);
  seizeDefaultCollateral(game, borrower, lender, indices);
  recordCollateralLoss(borrower, indices);
  recordDefaultClaimCollateral(game, contract, indices);
}

export function defaultCollateralIndices(contract: Pick<LifecycleContract, 'collateralTileIndex' | 'collateralTileIndices'>): DeedIndex[] {
  if (Array.isArray(contract.collateralTileIndices) && contract.collateralTileIndices.length) return contract.collateralTileIndices;
  if (contract.collateralTileIndex == null) return [];
  return [contract.collateralTileIndex];
}

function defaultPlayerLoanBalance(game: LifecycleGame, contract: LifecycleContract, options: DefaultOptions): void {
  const first = contract.collateralTileIndex;
  contract.collateralTileIndex = null;
  handlePlayerLoanDefault(game, contract, options);
  contract.collateralTileIndex = first;
}

function seizeDefaultCollateral(game: LifecycleGame, borrower: LifecyclePlayer | null | undefined, lender: LifecyclePlayer | null | undefined, indices: DeedIndex[]): void {
  if (!borrower) return;
  if (borrower.bankrupt) return;
  if (!lender) return;
  for (const index of indices) {
    const deed = game.getTile(Number(index));
    if (deed?.ownerId === borrower.id) game.applyPropertyOwnershipChange(borrower, lender, deed);
  }
}

function recordCollateralLoss(borrower: LifecyclePlayer | null | undefined, indices: DeedIndex[]): void {
  if (!borrower) return;
  if (!indices.length) return;
  borrower.collateralLost = true;
}

function recordDefaultClaimCollateral(game: LifecycleGame, contract: LifecycleContract, indices: DeedIndex[]): void {
  contract.collateralTileIndices = indices.slice();
  contract.unsecuredDefault = indices.length === 0;
  const claim = (game.defaultClaims || []).find(entry => entry.contractId === contract.id);
  if (!claim) return;
  claim.collateralTileIndex = indices[0] ?? null;
  claim.collateralTileIndices = indices.slice();
}

function handleActiveLoanContract(game: LifecycleGame, contract: LifecycleContract): void {
  if (game.roundNumber < contract.dueRound) return;
  contract.status = 'due';
  const borrower = game.getPlayerById(contract.toPlayerId);
  if (borrower) announceLoanDue(game, contract, borrower);
}

function advanceLoanContract(game: LifecycleGame, contract: LifecycleContract): void {
  if (contract.kind !== 'loan') return;
  if (contract.status === 'active') {
    handleActiveLoanContract(game, contract);
    return;
  }
  if (contract.status === 'due') handleDueLoanContract(game, contract);
}

function hybridConversionEligible(game: LifecycleGame, contract: LifecycleContract): boolean {
  const borrower = game.getPlayerById(contract.toPlayerId);
  if (!borrower) return false;
  const property = game.getTile(contract.propertyIndex);
  if (!property || !isEquityEligibleProperty(game, property, borrower.id, contract.id)) return false;
  return !equityCapReached(property, contract.conversionShare, game, contract.id);
}

function recordHybridConversion(game: LifecycleGame, contract: LifecycleContract, lender: LifecyclePlayer): void {
  // The synchronous eligibility check confirmed this conversion deed.
  const property = game.getTile(contract.propertyIndex)!;
  const holders = Array.isArray(property.equityShares) ? property.equityShares : [];
  property.equityShares = [...holders, {
    holderId: lender.id,
    share: contract.conversionShare,
    contractId: contract.id,
    control: 'passive'
  }];
}

// A hybrid note converts instead of seizing: past the cure turn the lender takes the agreed equity share and interest stops.
// If the conversion target is gone (sold, mortgaged, built on, or full), the note falls back to the plain loan-default path.
function convertHybridContract(game: LifecycleGame, contract: LifecycleContract): void {
  if (!hybridConversionEligible(game, contract)) {
    defaultPlayerLoanWithBasket(game, contract, { reason: 'conversion-unavailable' });
    return;
  }
  const lender = game.getPlayerById(contract.fromPlayerId);
  if (!lender) {
    defaultPlayerLoanWithBasket(game, contract, { reason: 'conversion-lender-unavailable' });
    return;
  }
  const borrower = game.getPlayerById(contract.toPlayerId);
  recordHybridConversion(game, contract, lender);
  contract.status = 'converted';
  contract.convertedRound = game.roundNumber;
  game.feedMessage((lender?.nickname || 'PLAYER') + ' converted a hybrid note into ' + contract.conversionShare + '% equity from ' + (borrower?.nickname || 'PLAYER') + '.');
}

function handleDueHybridContract(game: LifecycleGame, contract: LifecycleContract): void {
  if (game.roundNumber <= contract.cureRound) return;
  convertHybridContract(game, contract);
}

function advanceHybridContract(game: LifecycleGame, contract: LifecycleContract): void {
  if (contract.status === 'active') {
    handleActiveLoanContract(game, contract);
    return;
  }
  if (contract.status === 'due') handleDueHybridContract(game, contract);
}

function processContract(game: LifecycleGame, contract: LifecycleContract): void {
  if (expireEquityContract(game, contract)) return;
  if (contract.kind === 'hybrid') {
    advanceHybridContract(game, contract);
    return;
  }
  advanceLoanContract(game, contract);
}

export function processContracts(game: LifecycleGame): void {
  game.playerContracts.forEach(contract => processContract(game, contract));
}

function expireRentShareContractsOnTile(game: LifecycleGame, tile: Deed | null | undefined): void {
  for (const contract of game.playerContracts || []) {
    if (isRentShareContract(contract) && Number(contract.propertyIndex) === Number(tile?.index)) expireEquityContract(game, contract);
  }
}

function settleEquityShareEntries(game: LifecycleGame, owner: LifecyclePlayer, shares: EquityShare[], amountPaid: number, payer: LifecyclePlayer | null): LifecyclePlayer[] {
  let unallocated = 100;
  const paid: LifecyclePlayer[] = [];
  for (const share of shares) {
    const payable = equitySharePayable(game, share);
    if (!payable) continue;
    const sharePct = Math.min(payable.sharePct, Math.max(0, unallocated));
    if (sharePct <= 0) continue;
    unallocated -= sharePct;
    const holder = settleEquityPayout({ game, owner, share, amountPaid, payer, effectiveSharePct: sharePct });
    if (holder) paid.push(holder);
  }
  return paid;
}

export function settleEquityShares(game: LifecycleGame, tile: Deed | null | undefined, owner: LifecyclePlayer | null | undefined, amountPaid: number, payer: LifecyclePlayer | null = null): void {
  // Expiry takes effect at the recorded round even before the round sweep runs.
  expireRentShareContractsOnTile(game, tile);
  if (!Array.isArray(tile?.equityShares) || !tile.equityShares.length) return;
  if (!owner || owner.bankrupt || amountPaid <= 0) return;
  // The shares of one deed can never add up to more than 100% of its rent: a stale or hand-edited tile would otherwise pay out
  // more than was collected. Each entry is paid from the rent still unallocated, so one deed's payouts never exceed its rent.
  const paid = settleEquityShareEntries(game, owner, tile.equityShares, amountPaid, payer);
  // The parked-debt retry waits until the loop is over: settling it from
  // inside the loop would re-enter settlePendingEquityShares and pay the
  // same shares twice for one rent.
  paid.forEach(holder => settleRecipientParkedDebt(game, holder));
}

// The owner's cash is the only source of a share payout, so the owner can be short. The unpaid part is carried on the contract
// as unpaidRentShare and paid from the next rent that tile collects, rather than voiding rent the holder already earned. The payout
// stays clamped to the owner's cash, so no cash is minted, and the carry is an integer like every other balance.
//
// Rent is scored to whoever keeps the money: the owner had already been credited the full rent, so a part-sold deed scored the
// holder zero. Both sides go through the player-level rent facts, so the holder can reach maxRentPayersInRound.
interface EquityPayoutContext {
  game: LifecycleGame;
  owner: LifecyclePlayer;
  share: EquityShare;
  amountPaid: number;
  payer: LifecyclePlayer | null;
  effectiveSharePct?: number | null;
}

function creditEquityPayout(game: LifecycleGame, owner: LifecyclePlayer, holder: LifecyclePlayer, payer: LifecyclePlayer | null, payout: number): void {
  if (payer && typeof game.creditRentTo === 'function') {
    game.creditRentTo(holder, payer, payout);
  } else {
    // No identified payer (a direct internal settle): still book the rent so
    // the holder is not scored at zero, just without the payer bookkeeping.
    holder.cash += payout;
    holder.rentCollected = (holder.rentCollected || 0) + payout;
  }
  owner.rentCollected = Math.max(0, (owner.rentCollected || 0) - payout);
}

function updateEquityPayoutCarry(contract: LifecycleContract, owed: number, payout: number): void {
  const stillOwed = owed - payout;
  if (stillOwed > 0) contract.unpaidRentShare = stillOwed;
  else if (contract.unpaidRentShare) contract.unpaidRentShare = 0;
}

function settleEquityPayout({ game, owner, share, amountPaid, payer, effectiveSharePct = null }: EquityPayoutContext): LifecyclePlayer | null {
  const payable = equitySharePayable(game, share);
  if (!payable) return null;
  const sharePct = effectiveSharePct == null ? payable.sharePct : effectiveSharePct;
  const carried = Math.max(0, Math.floor(Number(payable.contract.unpaidRentShare) || 0));
  const earned = Math.max(0, Math.floor(amountPaid * (sharePct / 100)));
  const owed = carried + earned;
  const payout = Math.min(Math.max(0, owner.cash), owed);
  if (payout > 0) {
    owner.cash -= payout;
    creditEquityPayout(game, owner, payable.holder, payer, payout);
    payable.contract.rentCollected = (payable.contract.rentCollected || 0) + payout;
  }
  updateEquityPayoutCarry(payable.contract, owed, payout);
  return payout > 0 ? payable.holder : null;
}
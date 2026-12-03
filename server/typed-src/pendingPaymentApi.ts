// GameState authority for pending debt, queued claims, settlement and the associated rent facts.
type SeatId = string | number;
type PendingSeatId = SeatId | null | undefined;
type DebtTileIndex = number | string;

interface DebtPlayer {
  id: SeatId;
  nickname: string;
  cash: number;
  zeroCashReached?: boolean;
  bankrupt?: boolean;
  disconnected?: boolean;
  inDebt?: boolean;
  rentCollected?: number;
  rentPayerIds?: Set<SeatId>;
  rentPayersThisRound?: Set<SeatId>;
  maxRentPayersInRound?: number;
}
type MaybePlayer = DebtPlayer | null | undefined;

interface EquityTile {
  index: DebtTileIndex;
}
interface DefaultedLoan {
  remaining?: number;
  residualDebt?: number;
}
interface DebtFlowOptions {
  allowExtraRoll?: boolean;
}
interface DebtHooks {
  kind?: 'vacation-pool' | 'equity-rent' | 'defaulted-bank-loan';
  equityTileIndex?: DebtTileIndex | null;
  equityOwnerId?: PendingSeatId;
  loan?: DefaultedLoan | null;
  collateralCredit?: boolean;
  /** In-process test observers only; checkpointed hooks are data. */
  onPaid?(amount: number): void;
}
interface DebtRequest {
  player?: MaybePlayer;
  creditor?: MaybePlayer;
  amount: number;
  message: string;
  turnOptions?: DebtFlowOptions;
  hooks?: DebtHooks;
}
type PayableDebt = DebtRequest & { player: DebtPlayer };
interface PendingClaim {
  playerId: SeatId;
  creditorId?: PendingSeatId;
  amountRemaining: number;
  reason?: string;
  equityTileIndex?: DebtTileIndex | null;
  equityOwnerId?: PendingSeatId;
}
interface QueuedClaim {
  payment: PendingClaim;
  hooks?: DebtHooks | null;
  turnOptions?: DebtFlowOptions | null;
}

interface DebtGame {
  players: DebtPlayer[];
  started: boolean;
  currentPlayerId: PendingSeatId;
  hasRolled: boolean;
  vacationPool: number;
  pendingPayment: PendingClaim | null;
  pendingPaymentQueue?: QueuedClaim[] | null;
  pendingPaymentHooks?: DebtHooks | null;
  pendingPaymentTurnOptions?: DebtFlowOptions | null;
  collectingPendingPayment?: boolean;
  collectingOwnedDebts?: boolean;
  getTile(index: DebtTileIndex | null | undefined): EquityTile | null | undefined;
  getPlayerById(id: PendingSeatId): MaybePlayer;
  feedMessage(message: string): void;
  settleEquityShares(tile: EquityTile | null | undefined, owner: MaybePlayer, amount: number, payer: MaybePlayer): void;
  resolveTurnAfterAction(options?: DebtFlowOptions): unknown;
  handleBankruptcy(debtor: DebtPlayer, creditor: MaybePlayer): {success?: boolean} | void;
  pendingDebtAmountFor(id: PendingSeatId): number;
  payDebtInFull(debt: PayableDebt): void;
  openDebtSettlement(debt: PayableDebt): void;
  creditRentTo(creditor: MaybePlayer, payer: DebtPlayer, amount: number): void;
  applyDebtPaymentHook(hooks: DebtHooks | null | undefined, amount: number, payer: MaybePlayer): void;
  tenderPartialDebt(player: DebtPlayer, creditor: MaybePlayer, partial: number, hooks: DebtHooks): void;
  setHeadClaim(claim: PendingClaim, hooks: DebtHooks, turnOptions: DebtFlowOptions): void;
  syncDebtFlags(): void;
  recordRentReceipt(creditor: DebtPlayer, payer: DebtPlayer, amount: number): void;
  pendingPaymentReadyFor(creditor: DebtPlayer): boolean;
  trySettlePendingPayment(): boolean;
  graceDebtorCanCoverPending(player: MaybePlayer): boolean;
  collectOwnedDebts(player: MaybePlayer): boolean;
  pendingPayerCanSettle(player: MaybePlayer): boolean;
  resolveUnsettleablePendingPayment(debtor: MaybePlayer): void;
  clearPendingPayment(activateNext?: boolean): boolean;
  collectPendingPayment(player: MaybePlayer): boolean;
  creditSettledDebt(amount: number, player: DebtPlayer): void;
  settlePendingEquityShares(amount: number): void;
  settlePendingHooks(amount: number): void;
}

function hasDebtPlayer(debt: DebtRequest): debt is PayableDebt {
  return Boolean(debt.player);
}

function settleEquityRent(game: DebtGame, hooks: DebtHooks, amount: number, payer: MaybePlayer): void {
  const tile = game.getTile(hooks.equityTileIndex);
  const owner = game.getPlayerById(hooks.equityOwnerId);
  if (tile && owner) game.settleEquityShares(tile, owner, amount, payer);
}

function settleDefaultedLoan(hooks: DebtHooks, amount: number): void {
  const loan = hooks.loan;
  if (!loan) return;
  const paid = Math.max(0, Math.floor(Number(amount) || 0));
  loan.remaining = Math.max(0, (Number(loan.remaining) || 0) - paid);
  if (hooks.collateralCredit) loan.residualDebt = loan.remaining;
}

export const pendingPaymentApi = {
  // Every claim a seat still owes: the head plus anything queued behind it.
  // Named apart from propertyApi.pendingDebtFor(player): that helper is mixed
  // onto GameState.prototype and would shadow a same-named method here.
  pendingDebtAmountFor(this: DebtGame, playerId: PendingSeatId): number {
    if (!playerId) return 0;
    let owed = this.pendingPayment?.playerId === playerId
      ? Math.max(0, Number(this.pendingPayment.amountRemaining) || 0)
      : 0;
    (Array.isArray(this.pendingPaymentQueue) ? this.pendingPaymentQueue : []).forEach(entry => {
      if (entry?.payment?.playerId === playerId) owed += Math.max(0, Number(entry.payment.amountRemaining) || 0);
    });
    return owed;
  },

  hasPendingDebt(this: DebtGame, playerId: PendingSeatId): boolean {
    return this.pendingDebtAmountFor(playerId) > 0;
  },

  // inDebt mirrors the head and queued claims so subsystems that read the
  // player flag stay in lockstep with the claim ledger.
  syncDebtFlags(this: DebtGame): void {
    this.players.forEach(player => {
      player.inDebt = !player.bankrupt && this.pendingDebtAmountFor(player.id) > 0;
    });
  },

  // Collects debt.amount from debt.player for debt.creditor (null = the bank), then lets the turn carry on.
  // Shape: { player, creditor, amount, message, turnOptions, hooks: { kind, equityTileIndex, equityOwnerId } }.
  chargePlayer(this: DebtGame, debt: DebtRequest): void {
    // Nothing to collect from a missing payer or a non-debt: the turn just resolves normally.
    if (!hasDebtPlayer(debt) || debt.amount <= 0) {
      this.resolveTurnAfterAction(debt.turnOptions);
      return;
    }
    if (debt.player.cash >= debt.amount) {
      this.payDebtInFull(debt);
      return;
    }
    this.openDebtSettlement(debt);
  },

  applyDebtPaymentHook(this: DebtGame, hooks: DebtHooks | null | undefined, amount: number, payer: MaybePlayer): void {
    switch (hooks?.kind) {
      case 'vacation-pool':
        this.vacationPool += amount;
        break;
      case 'equity-rent':
        settleEquityRent(this, hooks, amount, payer);
        break;
      case 'defaulted-bank-loan':
        settleDefaultedLoan(hooks, amount);
        break;
    }
    // Injected observers remain useful to in-process engine tests; production
    // hooks are data descriptors, never closures in a committed checkpoint.
    if (typeof hooks?.onPaid === 'function') hooks.onPaid(amount);
  },

  payDebtInFull(this: DebtGame, debt: PayableDebt): void {
    const { player, creditor, amount, message, turnOptions = {}, hooks = {} } = debt;
    player.cash -= amount;
    if (player.cash === 0) player.zeroCashReached = true;
    this.creditRentTo(creditor, player, amount);
    this.feedMessage(message);
    this.applyDebtPaymentHook(hooks, amount, player);
    this.resolveTurnAfterAction(turnOptions);
  },

  // Shortfall path: whatever cash remains is tendered first, then the rest
  // of the debt parks in pendingPayment for the mortgage/sell/bankruptcy
  // mini-game to resolve.
  openDebtSettlement(this: DebtGame, debt: PayableDebt): void {
    const { player, creditor, amount, message, turnOptions = {}, hooks = {} } = debt;
    const partial = player.cash;
    if (partial > 0) {
      this.tenderPartialDebt(player, creditor, partial, hooks);
    }
    const remaining = amount - partial;
    const claim = {
      playerId: player.id,
      creditorId: creditor ? creditor.id : null,
      amountRemaining: remaining,
      reason: message,
      equityTileIndex: hooks.equityTileIndex ?? null,
      equityOwnerId: hooks.equityOwnerId ?? null
    };
    if (!this.pendingPayment) {
      this.setHeadClaim(claim, hooks, turnOptions);
      this.syncDebtFlags();
      this.feedMessage(`${player.nickname} owes $${remaining}. Mortgage or sell buildings to raise funds, or declare bankruptcy.`);
      return;
    }
    // Round processing can mature several independent debts at once. Keep the existing table gate and queue
    // later claims instead of silently overwriting the first debtor.
    this.pendingPaymentQueue ||= [];
    // The active roller must never wait behind another seat's claim: the settle flow reads the head, so
    // promote the roller's claim and requeue the one it displaces.
    const rollerOutranksHead = claim.playerId === this.currentPlayerId && this.pendingPayment.playerId !== claim.playerId;
    if (rollerOutranksHead) {
      this.pendingPaymentQueue.unshift({
        payment: this.pendingPayment,
        hooks: this.pendingPaymentHooks,
        turnOptions: this.pendingPaymentTurnOptions
      });
      this.setHeadClaim(claim, hooks, turnOptions);
      this.syncDebtFlags();
      this.feedMessage(`${player.nickname} owes $${remaining}; the payment takes priority over the queued debt.`);
      return;
    }
    this.pendingPaymentQueue.push({ payment: claim, hooks, turnOptions });
    this.syncDebtFlags();
    this.feedMessage(`${player.nickname} owes $${remaining}; the payment is queued behind the current debt.`);
  },

  // Makes a claim the one the table is waiting on, with the hooks and turn options to replay when it is paid.
  setHeadClaim(this: DebtGame, claim: PendingClaim, hooks: DebtHooks, turnOptions: DebtFlowOptions): void {
    this.pendingPayment = claim;
    this.pendingPaymentHooks = hooks;
    this.pendingPaymentTurnOptions = turnOptions;
  },

  tenderPartialDebt(this: DebtGame, player: DebtPlayer, creditor: MaybePlayer, partial: number, hooks: DebtHooks): void {
    player.cash = 0;
    player.zeroCashReached = true;
    this.creditRentTo(creditor, player, partial);
    this.feedMessage(`${player.nickname} paid $${partial} toward the debt.`);
    this.applyDebtPaymentHook(hooks, partial, player);
  },

  // A rent credit touches cash, the collection total, the payer sets and their running per-round max. Bank debts (null creditor)
  // skip it, as do bankrupt creditors: tile rent treats a bankrupt owner as vacant, so an in-flight debt never enriches one.
  // The payer still settles; the money simply has nowhere to go.
  creditRentTo(this: DebtGame, creditor: MaybePlayer, payer: DebtPlayer, amount: number): void {
    if (!creditor || creditor.bankrupt) return;
    creditor.cash += amount;
    this.recordRentReceipt(creditor, payer, amount);
    if (this.pendingPaymentReadyFor(creditor)) {
      this.trySettlePendingPayment();
    }
  },

  recordRentReceipt(this: DebtGame, creditor: DebtPlayer, payer: DebtPlayer, amount: number): void {
    creditor.rentCollected = (creditor.rentCollected || 0) + amount;
    creditor.rentPayerIds ||= new Set();
    creditor.rentPayerIds.add(payer.id);
    creditor.rentPayersThisRound ||= new Set();
    creditor.rentPayersThisRound.add(payer.id);
    creditor.maxRentPayersInRound = Math.max(creditor.maxRentPayersInRound || 0, creditor.rentPayersThisRound.size);
  },

  pendingPaymentReadyFor(this: DebtGame, creditor: DebtPlayer): boolean {
    return this.pendingPayment?.playerId === creditor.id
      && creditor.cash >= this.pendingPayment.amountRemaining
      && !this.collectingPendingPayment
      && !this.collectingOwnedDebts;
  },

  trySettlePendingPayment(this: DebtGame): boolean {
    if (this.collectingPendingPayment || this.collectingOwnedDebts) return false;
    if (!this.pendingPayment) return false;
    const player = this.getPlayerById(this.pendingPayment.playerId);
    // A debtor inside its reconnect grace that can cover the debt pays only the
    // debt; another seat's action must not hand over its whole estate.
    if (this.graceDebtorCanCoverPending(player)) {
      return this.collectOwnedDebts(player);
    }
    if (!this.pendingPayerCanSettle(player)) {
      this.resolveUnsettleablePendingPayment(player);
      return false;
    }
    return this.collectOwnedDebts(player);
  },

  graceDebtorCanCoverPending(this: DebtGame, player: MaybePlayer): boolean {
    return !!player?.disconnected && !player.bankrupt && player.cash >= this.pendingPayment!.amountRemaining;
  },

  // Debts never evaporate: a present-but-unsettleable debtor goes
  // through bankruptcy (assets to creditor); a removed seat simply
  // clears like before, its deeds already forfeited on the way out.
  resolveUnsettleablePendingPayment(this: DebtGame, debtor: MaybePlayer): void {
    const pending = this.pendingPayment!;
    const creditor = pending.creditorId ? this.getPlayerById(pending.creditorId) : null;
    if (debtor && !debtor.bankrupt) {
      const result = this.handleBankruptcy(debtor, creditor);
      if (result?.success === false) return;
    } else this.clearPendingPayment();
  },

  // Pays the head debt, then drains any promoted head already covered by its
  // payer's cash. Each pass removes one claim, so queue order is preserved and
  // the pass terminates. The outer guard keeps credit hooks from re-entering.
  collectOwnedDebts(this: DebtGame, player: MaybePlayer): boolean {
    if (this.collectingOwnedDebts) return false;
    this.collectingOwnedDebts = true;
    try {
      if (!this.collectPendingPayment(player)) return false;
      while (this.pendingPayment) {
        const nextPayer = this.getPlayerById(this.pendingPayment.playerId);
        if (!nextPayer || nextPayer.bankrupt || nextPayer.cash < this.pendingPayment.amountRemaining) break;
        if (!this.collectPendingPayment(nextPayer)) break;
      }
      return true;
    } finally {
      this.collectingOwnedDebts = false;
    }
  },

  // Pays the parked debt in full from the debtor's cash. The live settle path reaches it through trySettlePendingPayment;
  // the AFK and expiry path calls it directly, since a seat still in reconnect grace can cover its debt, and that payment
  // must not turn into a whole-estate bankruptcy.
  collectPendingPayment(this: DebtGame, player: MaybePlayer): boolean {
    if (!this.pendingPayment || !player || player.bankrupt) return false;
    // Re-entrancy guard: collecting the head claim can credit a recipient (an equity rent share paid to the seat that owes the rent),
    // and that inflow retries the claim being collected right now. The retry must not collect the same rent twice, and it must not
    // clear the claim under the collection still running.
    if (this.collectingPendingPayment) return false;
    if (player.cash < this.pendingPayment.amountRemaining) {
      return false;
    }
    const amount = this.pendingPayment.amountRemaining;
    this.collectingPendingPayment = true;
    try {
      player.cash -= amount;
      this.creditSettledDebt(amount, player);
      this.settlePendingEquityShares(amount);
      this.settlePendingHooks(amount);
    } finally {
      this.collectingPendingPayment = false;
    }
    this.feedMessage(`${player.nickname} paid the remaining $${amount}.`);
    const turnOptions = this.pendingPaymentTurnOptions || {};
    // Only the seat that landed on the debt resolves its roll. An off-turn
    // debtor (a bank-loan default during round processing) or a seat that has
    // not rolled yet settles without marking the current roll as landed.
    const resolvesRoll = this.hasRolled && player.id === this.currentPlayerId;
    this.clearPendingPayment();
    if (resolvesRoll) this.resolveTurnAfterAction(turnOptions);
    return true;
  },

  pendingPayerCanSettle(this: DebtGame, player: MaybePlayer): boolean {
    if (!player) return false;
    if (player.bankrupt) return false;
    return !player.disconnected;
  },

  clearPendingPayment(this: DebtGame, activateNext = true): boolean {
    const shouldActivateNext = activateNext && this.started;
    this.pendingPayment = null;
    this.pendingPaymentTurnOptions = null;
    this.pendingPaymentHooks = null;
    const next = shouldActivateNext ? this.pendingPaymentQueue?.shift() : null;
    if (next) {
      this.pendingPayment = next.payment;
      this.pendingPaymentHooks = next.hooks;
      this.pendingPaymentTurnOptions = next.turnOptions;
    }
    this.syncDebtFlags();
    if (next && !this.collectingOwnedDebts && this.pendingPayment) {
      const nextPayer = this.getPlayerById(this.pendingPayment.playerId);
      if (nextPayer && !nextPayer.bankrupt && nextPayer.cash >= this.pendingPayment.amountRemaining) {
        this.trySettlePendingPayment();
      }
    }
    return Boolean(next);
  },

  // Forgiveness only: a claim owed TO a departing seat ends with it. The
  // claims the seat owes settle against its estate (settleQueuedDebtsOf), so
  // they are never dropped here.
  removeQueuedPaymentsForPlayer(this: DebtGame, playerId: PendingSeatId): void {
    if (!playerId || !Array.isArray(this.pendingPaymentQueue)) return;
    this.pendingPaymentQueue = this.pendingPaymentQueue.filter(entry => entry?.payment?.creditorId !== playerId);
    this.syncDebtFlags();
  },

  // The remainder path replays the debt hooks exactly once. Equity debts replay through their stored indexes in
  // settlePendingEquityShares, so the generic hook runs only for non-equity debts. Partial payments
  // already ran the hook for their share via tenderPartialDebt.
  settlePendingHooks(this: DebtGame, amount: number): void {
    if (this.pendingPayment!.equityTileIndex != null) return;
    this.applyDebtPaymentHook(this.pendingPaymentHooks, amount, this.getPlayerById(this.pendingPayment!.playerId));
  },

  // Settling the parked debt credits the creditor through the same rent-fact
  // path as a direct collection.
  creditSettledDebt(this: DebtGame, amount: number, player: DebtPlayer): void {
    const creditorId = this.pendingPayment!.creditorId;
    if (!creditorId) return;
    const creditor = this.getPlayerById(creditorId);
    this.creditRentTo(creditor, player, amount);
  },

  settlePendingEquityShares(this: DebtGame, amount: number): void {
    const pending = this.pendingPayment!;
    if (pending.equityTileIndex == null) return;
    const equityTile = this.getTile(pending.equityTileIndex);
    const equityOwner = this.getPlayerById(pending.equityOwnerId);
    // pendingPayment.playerId is the seat that owes the rent, so the parked
    // (partial-payment) path books the same rent facts as a direct collection.
    this.settleEquityShares(equityTile, equityOwner, amount, this.getPlayerById(pending.playerId));
  },

  transferMoney(this: DebtGame, from: MaybePlayer, to: MaybePlayer, amount: number, message: string): void {
    if (!from) return;
    if (!to) return;
    // NaN slips past `<= 0` and poisons both seats; Infinity mints money.
    if (!Number.isFinite(Number(amount)) || Number(amount) <= 0) return;
    from.cash -= amount;
    to.cash += amount;
    this.feedMessage(message);
  }
};

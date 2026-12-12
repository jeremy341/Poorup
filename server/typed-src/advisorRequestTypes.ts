import type {
  ActingBot, ActionResult, Candidate, DecisionContext, DispatchGame, DispatchRoom, Phase, RunnerKind, SeatId,
} from './botTurnDispatchTypes.js';

export type AdviceCandidate = Candidate & {
  score?: number; mandatory?: boolean; choiceId?: string; label?: string; risk?: number; itemAction?: 'use' | 'sell';
};
type Payment = {
  playerId?: SeatId;
  amountRemaining?: number;
  requestId?: string | number | null;
  queueId?: string | number | null;
};
type VoteChoice = { id?: string; label?: string; description?: string };
type VoteEvent = NonNullable<DispatchGame['globalEvent']> & {
  id?: string;
  choices?: readonly VoteChoice[] | null;
};
export type TradeOffer = NonNullable<DispatchGame['pendingTrade']> & {
  giveCash?: number;
  requestCash?: number;
  givePropertyIndexes?: readonly number[];
  requestPropertyIndexes?: readonly number[];
  counterDepth?: number;
};
export type ContractOffer = NonNullable<DispatchGame['pendingPlayerContract']> & {
  kind?: string;
  amount?: number;
  premiumRate?: number;
  durationRounds?: number;
  propertyIndex?: number | null;
  collateralTileIndex?: number | null;
  equityShare?: number;
  equityControl?: string | null;
  conversionShare?: number;
};
export type TradeCounter = Pick<TradeOffer, 'toPlayerId' | 'giveCash' | 'requestCash' | 'givePropertyIndexes' | 'requestPropertyIndexes' | 'counterDepth'>;
type ContractCounter = Omit<ContractOffer, 'id' | 'fromPlayerId' | 'toPlayerId'> & { contractId?: string; permanent: boolean };
type Sponsorship = NonNullable<DispatchGame['pendingSponsoredPurchase']> & { contributions?: readonly unknown[] | null };
type InventoryChoiceRow = { catalogId?: string; itemId?: string; name?: string; canUse?: boolean; canSell?: boolean };
export type BankLoanOffer = { available?: boolean; totalDue?: number | string; principal?: number | string; premium?: number | string };
type DebtProperty = { tile: { index: number; name?: string }; score: number };
type TileLookup = AdviceGame['getTile'];
export interface AdviceGame extends Omit<DispatchGame, 'players' | 'globalEvent' | 'pendingTrade' | 'pendingPlayerContract' | 'pendingPayment' | 'getBotCandidates'> {
  players?: readonly (ActingBot | null | undefined)[];
  globalEvent?: VoteEvent | null;
  pendingTrade?: TradeOffer | null;
  pendingPlayerContract?: ContractOffer | null;
  pendingPayment?: Payment | null;
  pendingSponsoredPurchase?: Sponsorship | null;
  currentPlayerId?: SeatId | null;
  getPlayerById(id: SeatId | undefined): ActingBot | null | undefined;
  summaryItems?(bot: ActingBot, viewerId: SeatId): readonly InventoryChoiceRow[] | null;
  getBankLoanOffer?(bot: ActingBot): BankLoanOffer | null;
  buildingSaleMultiplier?(): number | string;
  trySettlePendingPayment?(): unknown;
  pendingPaymentRequestId?: string | number | null;
  pendingPaymentQueueId?: string | number | null;
  getBotCandidates(bot: ActingBot, options: { expanded: true; parity: true; postRoll: boolean }): AdviceCandidate[];
}
export type AdviceRoom = Omit<DispatchRoom, 'game'> & {
  game: AdviceGame;
  voteGlobalEvent(actor: string, choiceId: string | undefined): ActionResult;
  counterTrade(actor: string, offer: unknown): ActionResult;
  respondToTrade(actor: string, options: { tradeId?: string; accept: boolean }): ActionResult;
  counterPlayerContract(actor: string, offer: unknown): ActionResult;
  respondPlayerContract(actor: string, accept: boolean, requestId?: null, contractId?: string): ActionResult;
};
export type Awaitable<T> = T | Promise<T>;
export type AdviceDecision = DecisionContext & {
  actionId?: string | null;
  provider?: string;
  fallback?: boolean;
  fallbackReason?: string | null;
  confidence?: number;
  reasonCode?: string;
  shadowEvaluation?: unknown;
};
export type AdviceResponse = AdviceDecision | null | undefined;
export type Advice = { chooseAction?(context: DecisionContext): Awaitable<AdviceResponse> };
export type RequestTrace = Record<string, unknown> & { reasonCode?: string; fallbackReason?: string | null; fallback?: boolean };
type AdviceResult = (NonNullable<ActionResult> & { evaluationTrace?: unknown; botDecision?: RequestTrace | null }) | null | undefined;
export type ChoiceRunner = (room: AdviceRoom, bot: ActingBot, game: AdviceGame, candidate: AdviceCandidate) => ActionResult;
export type TraceData = { decisionContext: DecisionContext; safeDecision: DecisionContext; phase: Phase };
export type ChoiceSelection = { currentCandidates: AdviceCandidate[]; selected: AdviceCandidate | null; usedFallback: boolean };
export type ChoiceSnapshot = {
  actingBotId: SeatId;
  gameStartedAt: number | null;
  offerIdentity: string | null;
  paymentIdentity: string | null;
  voteEvent: VoteEvent | null | undefined;
  voteIdentity: string | null;
  sponsorshipRequest: Sponsorship | null | undefined;
  sponsorshipIdentity: string | null;
};
export type TableSnapshot = {
  gameStartedAt: number | null;
  pendingTradeId: string | null;
  pendingContractId: string | null;
  pendingPaymentId: string | null;
  auctionActive: boolean;
};
export type ChoiceTurn = {
  room: AdviceRoom; bot: ActingBot; advisor?: Advice | null; decisionContext: DecisionContext; phase: Phase;
};
export type AdviceTurn = Omit<ChoiceTurn, 'decisionContext' | 'phase'> & { decisionContext?: DecisionContext; phase?: Phase };
export type ChoiceCheck = { game: AdviceGame; bot: ActingBot; phase: Phase; decision: AdviceResponse; candidates: AdviceCandidate[] };
export type RunChoiceCandidate = { room: AdviceRoom; bot: ActingBot; phase: Phase; decision: AdviceResponse; candidates: AdviceCandidate[]; trace: RequestTrace; evaluationTrace: unknown };
export type TryNextCandidate = Omit<RunChoiceCandidate, 'phase' | 'decision'> & { rejected: AdviceCandidate };

export interface AdvisorRequestDependencies {
  contractResponderId(offer: ContractOffer | null | undefined): SeatId | null;
  sponsorshipChoiceIdentity(game: AdviceGame, bot: ActingBot): string | null;
  isSponsorshipActor(game: AdviceGame, bot: ActingBot): boolean;
  classifyBotTurnPhase(game: AdviceGame, bot: ActingBot): Phase;
  getBotChoiceCandidates(game: AdviceGame, bot: ActingBot, phase: Phase): AdviceCandidate[];
  runPhase(phase: Phase, room: AdviceRoom, bot: ActingBot, game: AdviceGame): ActionResult;
  getChoiceRunner(phase: Phase): ChoiceRunner | undefined;
  candidateAction(candidate: AdviceCandidate, bot: ActingBot): { type: RunnerKind; candidate?: AdviceCandidate };
  runCandidate(kind: RunnerKind, room: AdviceRoom, bot: ActingBot, candidate: AdviceCandidate | undefined): ActionResult;
  deterministicChoice(context: DecisionContext): Awaitable<AdviceResponse>;
  splitEvaluationTrace(decision: AdviceResponse): { botDecision: DecisionContext; evaluationTrace: unknown };
  attachBotDecision(result: ActionResult, trace: DecisionContext, evaluationTrace: unknown): AdviceResult;
}

export type PhaseExecutor = (room: AdviceRoom, bot: ActingBot, game: AdviceGame) => AdviceResult;

export interface AdvisorChoiceDependencies {
  vetoTrade(game: AdviceGame, trade: TradeOffer, seatId: SeatId): { vetoed: boolean };
  nearMissTrade(trade: TradeOffer, getTile: TileLookup): boolean;
  shouldAcceptTrade(trade: TradeOffer, getTile: TileLookup, game: AdviceGame): boolean;
  counterTradeOfferOutcome(game: AdviceGame, bot: ActingBot, extraCash: number):
    { offer: TradeCounter; reason: null } | { offer: null; reason: 'no-trade' | 'unaffordable' | 'set-veto' };
  tradeCounterBlocked(game: AdviceGame): boolean;
  globalEventPolicyUtility(event: AdviceGame['globalEvent'], choice: VoteChoice, game: AdviceGame, bot: ActingBot): number;
  selectGlobalEventPolicy(event: AdviceGame['globalEvent'], game: AdviceGame, bot: ActingBot): VoteChoice | null;
  shouldAcceptPlayerContract(offer: ContractOffer, bot: ActingBot, lender: ActingBot | null | undefined, game: AdviceGame): boolean;
  lenderAcceptsCounter(game: AdviceGame, bot: ActingBot, offer: ContractOffer): boolean;
  counterContractOffer(game: AdviceGame, bot: ActingBot): ContractCounter | null;
  sponsorshipShortfall(game: AdviceGame, sponsorship: Sponsorship, cash: ActingBot['cash']): number;
  sponsorshipContributionAmount(game: AdviceGame, bot: ActingBot): number;
  runSponsorshipChoice: ChoiceRunner;
  runSponsorshipPhase: PhaseExecutor;
  debtMortgageCandidates(game: AdviceGame, bot: ActingBot): readonly DebtProperty[];
  debtSellCandidates(game: AdviceGame, bot: ActingBot): readonly DebtProperty[];
  attachBotDecision(result: ActionResult, trace: DecisionContext): AdviceResult;
  addGratitude(bot: ActingBot, playerId: SeatId | undefined): unknown;
  resolvePurchaseOffer(room: AdviceRoom, bot: ActingBot, result: ActionResult): ActionResult;
}

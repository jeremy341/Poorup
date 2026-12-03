import type { BotActor, BotTile, CandidateOptions } from './botApiTypes.js';

export type SeatId = BotActor['id'];
type Stake = { amount?: number; requestId: string };
type PropertyAction = 'build-house' | 'sell-house' | 'mortgage' | 'unmortgage';
type TradeOffer = { id?: string; toPlayerId?: SeatId; fromPlayerId?: SeatId };
type ContractOffer = TradeOffer & { counterDepth?: number };
type BotProposal = { id?: string; toPlayerId?: SeatId; pairKey?: string; completedBefore: number };
export type ActingBot = BotActor & {
  cash?: number;
  lastTradeProposal?: BotProposal | null;
  tradesCompleted?: number;
  shortDefaultDebt?: number;
};

export type Candidate = {
  id: string;
  kind: string;
  itemId?: string;
  text?: string;
  tileIndex?: number;
  tradeId?: string;
  contractId?: string;
  givePropertyIndexes?: readonly number[];
  requestPropertyIndexes?: readonly number[];
  instrumentId?: string;
  side?: string;
  quantity?: number;
  amount?: number;
  optionId?: string;
  color?: string;
  stake?: number;
  offer?: unknown;
  loanCount?: number;
  issuedRound?: number;
  dueRound?: number;
  remaining?: number;
};

export type Auction = {
  active?: boolean;
  highestBid?: number;
  highestBidderId?: SeatId | null;
  participants?: readonly SeatId[];
  propertyTile?: BotTile | null;
};
export type AuctionBid = {
  id: 'auction:bid';
  kind: 'auction-bid';
  amount: number | undefined;
  amountOptions: number[];
  minimumAmount: number;
  maximumAmount: number;
  parameterRanges: { amount: { type: 'integer'; minimum: number; maximum: number } };
  risk: number;
  score: number;
};
export type AuctionCandidate = AuctionBid | { id: 'auction:wait'; kind: 'auction-wait'; risk: number; score: number };
type PurchaseOffer = { playerId?: SeatId; tileIndex?: number };
export type BoardGame = {
  tiles?: readonly BotTile[];
  getGroupTiles?(group: string): readonly BotTile[];
};
export interface DispatchGame extends BoardGame {
  players: readonly ActingBot[];
  globalEvent?: { phase?: string; votes?: Record<string, unknown> } | null;
  pendingTrade?: TradeOffer | null;
  pendingPlayerContract?: ContractOffer | null;
  pendingSponsoredPurchase?: { buyerId?: SeatId } | null;
  pendingPayment?: { playerId?: SeatId } | null;
  pendingPurchaseOffer?: PurchaseOffer | null;
  auction?: Auction | null;
  hasRolled?: boolean;
  awaitingEndTurn?: boolean;
  botDecisionSequence?: number;
  roundNumber?: number;
  startedAt?: number;
  settings?: { botBrain?: string; botDifficulty?: string };
  getCurrentPlayer(): ActingBot | null | undefined;
  clearSponsoredPurchaseForPlayer?(player: SeatId): unknown;
  getBotCandidates?(bot: ActingBot, options: CandidateOptions): Candidate[];
  botItemCandidates?(bot: ActingBot): Candidate[];
  getTile(index: number | undefined): BotTile | null | undefined;
  requestPurchaseSponsorship(actor: string): ActionResult;
}

type PhaseTrace = {
  provider?: string;
  fallback?: boolean;
  fallbackReason?: string | null;
  candidateIds?: string[];
};
export type ActionResult = Readonly<{
  success?: boolean;
  error?: string;
  noEmit?: boolean;
  purchaseOffer?: PurchaseOffer | null;
  trade?: TradeOffer;
  botDecision?: PhaseTrace | null;
}> | null | undefined;

export interface DispatchRoom {
  roomCode?: string;
  game: DispatchGame;
  runBotAction(id: SeatId, call: (actor: string) => ActionResult): ActionResult;
  useItem(actor: string, value: { itemId?: string; requestId: string }): ActionResult;
  sellItem(actor: string, value: { itemId?: string; requestId: string }): ActionResult;
  payJailFine(actor: string): ActionResult;
  useJailFree(actor: string): ActionResult;
  endTurn(actor: string): ActionResult;
  rollDice(actor: string): ActionResult;
  declareBankruptcy(actor: string): ActionResult;
  cancelTrade(actor: string, value: { tradeId?: string }): ActionResult;
  proposeTrade(actor: string, candidate: Candidate): ActionResult;
  tradeMarket(actor: string, instrument: string | undefined, side: string | undefined, quantity: number | undefined, key: string): ActionResult;
  openMargin(actor: string, instrument: string | undefined, quantity: number | undefined, key: string): ActionResult;
  reduceMargin(actor: string, amount: number | undefined, key: string): ActionResult;
  openShort(actor: string, instrument: string | undefined, quantity: number | undefined, key: string): ActionResult;
  coverShort(actor: string, instrument: string | undefined, quantity: number | undefined, key: string): ActionResult;
  settleShortDefault(actor: string, amount: number | undefined, key: string): ActionResult;
  openOption(actor: string, candidate: Candidate): ActionResult;
  exerciseOption(actor: string, optionId: string | undefined): ActionResult;
  closePosition(actor: string, optionId: string | undefined): ActionResult;
  placeCasinoBet(actor: string, color: string | undefined, stake: number | undefined, key: string): ActionResult;
  proposePlayerContract(actor: string, offer: unknown): ActionResult;
  manageProperty(actor: string, value: { tileIndex?: number; action: PropertyAction }): ActionResult;
  repayBankLoan(actor: string, value: Stake): ActionResult;
  takeBankLoan(actor: string): ActionResult;
  repayPlayerContract(actor: string, value: Stake & { contractId?: string }): ActionResult;
  purchaseProperty(actor: string, tileIndex: number): ActionResult;
  declineProperty(actor: string, tileIndex: number): ActionResult;
}

export type RunnerKind =
  | 'item-use' | 'item-sell' | 'jail-fine' | 'jail-free' | 'chat' | 'purchase' | 'bankruptcy'
  | 'end-turn' | 'trade' | 'cancel-trade' | 'contract-propose' | 'market' | 'open-margin'
  | 'reduce-margin' | 'open-short' | 'cover-short' | 'settle-short-default' | 'open-option'
  | 'exercise-option' | 'close-position' | 'casino' | 'repay' | 'bank-repay' | 'build'
  | 'sell' | 'mortgage' | 'unmortgage' | 'loan' | 'roll';
export type CandidateRunner = (room: DispatchRoom, bot: ActingBot, candidate: Candidate) => ActionResult;
export type Phase = 'vote' | 'trade' | 'contract' | 'sponsorship' | 'payment' | 'auction' | 'end-turn' | 'pre-roll' | 'post-roll';
export type Advisor = {
  supportsChoicePhases?: boolean;
  supportsChoicePhase?(phase: Phase): boolean;
  chooseAction?(context: DecisionContext): Promise<AdvisorDecision | null> | AdvisorDecision | null;
};
export type DecisionContext = Readonly<Record<string, unknown>>;
export type AdvisorDecision = DecisionContext & {
  actionId?: string | null;
  parameters?: { amount?: unknown } | null;
  shadowEvaluation?: unknown;
};
export type PhaseArguments = {
  room: DispatchRoom; bot: ActingBot; advisor?: Advisor | null; decisionContext: DecisionContext; phase: Phase;
};
export type AuctionDecision = { shouldBid: boolean; minimum: number; maximum: number };

export interface DispatchDependencies {
  BOT_RULE_VERSION: string;
  AUCTION_BID_INCREMENTS: readonly [number, ...number[]];
  buildBotStrategicContext(game: DispatchGame, bot: ActingBot, phase: Phase, sequence: number): DecisionContext;
  tickLedger(bot: ActingBot, roundNumber: number | undefined): void;
  tradePairKey(id: SeatId | undefined, given: readonly number[] | undefined, requested: readonly number[] | undefined): string;
  isSponsorshipActor(game: DispatchGame, bot: ActingBot): boolean;
  findPendingCounterpart(game: DispatchGame): ActingBot | null | undefined;
  contractResponderId(offer: ContractOffer | null | undefined): SeatId | null;
  auctionWillingness(auction: Auction, bot: ActingBot, game: BoardGame | null): number;
  auctionLiquidityReserve(game: BoardGame | null, bot: ActingBot): number;
  auctionRaiseOptions(highest: number, max: number): number[];
  defaultAuctionRaise(highest: number, max: number): number | undefined;
  isAuctionRaise(highest: number, amount: number): boolean;
  shouldBuyWithPlan(game: DispatchGame, bot: ActingBot, tile: BotTile | null | undefined): boolean;
  shouldSeekSponsorship(game: DispatchGame, bot: ActingBot, tile: BotTile | null | undefined): boolean;
  recordDeclinedProposal(bot: ActingBot, game: DispatchGame): boolean;
  pruneStaleOwnDeal(room: DispatchRoom, bot: ActingBot, game: DispatchGame): boolean;
  executePhase(phase: Exclude<Phase, 'pre-roll' | 'post-roll'>, room: DispatchRoom, bot: ActingBot, game: DispatchGame): ActionResult;
  chooseActionSafely(advisor: Advisor | null | undefined, context: DecisionContext): Promise<AdvisorDecision | null | undefined>;
  runAdvisorChoicePhase(step: PhaseArguments): Promise<ActionResult> | ActionResult;
  runAdvisorTurn(step: PhaseArguments): Promise<ActionResult> | ActionResult;
}

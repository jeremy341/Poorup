// Fields the GameState bot adapter reads or mutates. The injected legacy
// strategy collectors retain ownership of their internals and payload extras.
type SeatId = string | number;

export type BotActor = {
  id: SeatId; socketId?: string | null; isBot?: boolean; bankrupt?: boolean; disconnected?: boolean;
};
export type BotAction<Result> = (actorId: string) => Result;
export type BotRejection = { success: false; error: string };
export type BotTile = {
  index: number; ownerId?: SeatId | null; group?: string | null; price?: number; houseCount?: number;
  rent?: number; mortgaged?: boolean;
};
export type BotLoan = { status: string; remaining: number; issuedRound?: number; dueRound?: number };
export type BotPlayer = BotActor & {
  cash: number; inJail?: boolean; jailTurns: number; jailFreeCards: number; properties?: readonly number[];
  bankLoan?: BotLoan | null; bankLoanCount?: number; casinoBetsThisRound?: number;
  buildActionsThisTurn?: number; marketActionsThisTurn?: number; grudge?: Record<string, number>;
};
export type JailPlayer = Pick<BotPlayer, 'id'> & Partial<Pick<BotPlayer, 'cash'>>;
export type JailGame = { players?: readonly Pick<BotPlayer, 'id'>[]; tiles?: readonly (BotTile | null | undefined)[] };
type ForecastTile = { group?: string | null; ownerSeat: string; houseCount?: number; rent?: number; mortgaged?: boolean };
export type BotCandidate = { id: string; kind: string; score: number; risk: number; tileIndex?: number; side?: string };
type TradeCandidate = BotCandidate & { strategicValue: number };
export type CandidateOptions = { postRoll?: boolean; expanded?: boolean; parity?: boolean };
export type PurchaseOffer = { playerId: SeatId; tileIndex: number };
export type BotTrade = { id: string; fromPlayerId: SeatId; createdRound?: number };
export type BotContract = { id: string; kind: string; status: string; toPlayerId: SeatId; remaining?: number };
type BotInventoryRow = { itemId: string; catalogId: string; canUse: boolean; canSell: boolean };
type BotLoanOffer = { available: false } | {
  available: true; principal: number; totalDue: number; premium: number; dueRound: number; cureRound: number;
  collateralTileIndex: number | null;
};
type BotSettings = { market?: boolean; casino?: boolean; startingCash?: number; botBrain?: string; botDifficulty?: string };
export type TraceInput = Readonly<Record<string, unknown>>;
type BotDecisionTrace = {
  botId: string | null; gameId: string | null; ruleVersion: string; sequence: number;
  phase: string; provider: string; fallback: boolean; success: boolean; fallbackReason: string | null;
  brain: string; difficulty: string; planningHorizon: number; strategicScore: number | null;
  actionId: string | null; confidence: number; reasonCode: string; latencyMs: number;
  candidateIds: string[]; shadowActionId: string | null; shadowConfidence: number | null; shadowProvider: string | null;
  shadowAgreement: boolean; shadowModel: string | null; recordedAt: string;
};

export interface BotGame {
  players: readonly BotPlayer[];
  tiles: readonly BotTile[];
  settings: BotSettings;
  currentPlayerId?: SeatId | null;
  hasRolled?: boolean;
  roundNumber?: number;
  consecutiveDoubles?: number;
  botDecisionSequence?: number;
  botDecisionTrace?: BotDecisionTrace[] | null;
  playerContracts?: readonly (BotContract | null | undefined)[];
  pendingPurchaseOffer?: PurchaseOffer | null;
  pendingTrade?: BotTrade | null;
  getPlayerById(id: SeatId): BotActor | null | undefined;
  getTile(index: number | undefined): BotTile | null | undefined;
  getGroupTiles(group: string): readonly BotTile[] | null | undefined;
  summaryItems?(player: BotPlayer, viewer: SeatId): BotInventoryRow[] | null | undefined;
  hasLoanBackedCash?(player: BotPlayer): boolean;
  globalEventIncludes?(id: 'debt-amnesty'): boolean;
  globalEventActive?(id: 'housing-bubble'): boolean;
  activeEventEffects?(): { propertyValueMultiplier?: number; buildingLimitPerTurn?: number };
  casinoLimits?(): { entryFee?: number };
  getBankLoanOffer(player: BotPlayer): BotLoanOffer;
  propertyOpenOfferRejection(tile: BotTile): unknown;
  propertyValueMultiplier?(): number;
  getPropertyHouseCost(tile: BotTile): number;
  buildingSaleMultiplier(): number;
  canSellFromTile(player: BotPlayer, tile: BotTile): boolean;
  canBuildOnTile(player: BotPlayer, tile: BotTile): boolean;
  canMortgageTile(player: BotPlayer, tile: BotTile): boolean;
  canUnmortgageTile(player: BotPlayer, tile: BotTile): boolean;
  botActionRejection(bot: BotActor | null | undefined, action: unknown): BotRejection | null;
  actAsBotSocket<Result>(bot: BotActor, action: BotAction<Result>): Result;
  botPostRollCandidates(player: BotPlayer, options: CandidateOptions): BotCandidate[];
  botItemCandidates(player: BotPlayer): BotCandidate[];
  botItemSaleCandidates(player: BotPlayer): BotCandidate[];
  botRepaymentCandidates(player: BotPlayer): BotCandidate[];
  botBankLoanRepaymentCandidates(player: BotPlayer): BotCandidate[];
  botMortgageCandidates(player: BotPlayer): BotCandidate[];
  botMortgageCandidateFor(tile: BotTile): BotCandidate;
  botSellCandidates(player: BotPlayer): BotCandidate[];
  botUnmortgageCandidates(player: BotPlayer): BotCandidate[];
  botBuildCandidates(player: BotPlayer): BotCandidate[];
  botBuildCandidateFor(tile: BotTile, player: BotPlayer): BotCandidate;
  botPendingTradeCancelCandidates(player: BotPlayer): BotCandidate[];
  botLoanCandidate(player: BotPlayer): BotCandidate[];
  botJailCandidates(player: BotPlayer): BotCandidate[];
  botGroupTradeCandidates(player: BotPlayer): TradeCandidate[];
  botGroupTradeCandidate(player: BotPlayer): BotCandidate[];
  botRichTradeCandidates(player: BotPlayer): BotCandidate[];
  botContractCandidates(player: BotPlayer): BotCandidate[];
  botMarketCandidates(player: BotPlayer): BotCandidate[];
  botMarketCandidate(player: BotPlayer): BotCandidate[];
  botMarketExpansionCandidates(player: BotPlayer): BotCandidate[];
  botCasinoCandidate(player: BotPlayer): BotCandidate[];
  botSocialCandidates(player: BotPlayer): BotCandidate[];
}

type Coalition = { pair: readonly SeatId[]; score: number; teaming: boolean };
type TradeAsk = { requestCash: number; score: number };
type TradeContext = { game: BotGame; player: BotPlayer; ask: TradeAsk };
type ContractContext = { game: BotGame; lenderCash: number; reserve: number };

// The JavaScript facade passes these collaborators unchanged. There are no
// new calls to the external advisor or access to provider credentials here.
export interface BotApiDependencies {
  JAIL_FINE: number;
  settlementDiscount(game: BotGame, loan: BotLoan): number;
  unmortgageCostFor(price: number | undefined, multiplier: number): number;
  developmentStage(board: readonly ForecastTile[]): 'early' | 'mid' | 'late';
  groupGainToThree(board: readonly ForecastTile[], group: string): { gainPerCircuit: number } | null;
  coalitionAgainst(game: BotGame, botId: SeatId): Coalition;
  tableBrain(game: BotGame, playerId: SeatId): { kingmaker?: { spoiler?: boolean } | null; rank: number };
  seatOf(game: JailGame, player: JailPlayer, playerId: SeatId | null | undefined): string;
  contractReserve(game: BotGame): number;
  buildDecisionTraceRecord(entry: TraceInput, settings: BotSettings): BotDecisionTrace;
  BOT_TRADE_ASK_DEFAULT: TradeAsk;
  canOfferTrade(game: BotGame, player: BotPlayer): boolean;
  tradeTiles(game: BotGame, player: BotPlayer): BotTile[];
  tradePartners(game: BotGame, player: BotPlayer, table: Coalition, grudges: BotPlayer['grudge']): BotPlayer[];
  collectGroupTradeCandidates(ctx: TradeContext, partner: BotPlayer, owned: BotTile[], out: TradeCandidate[]): void;
  richTradeCandidate(game: BotGame, player: BotPlayer, partner: BotPlayer, owned: BotTile[]): TradeCandidate[];
  canProposeContracts(game: BotGame, player: BotPlayer): boolean;
  contractTargets(game: BotGame, player: BotPlayer, table: Coalition, grudges: BotPlayer['grudge']): BotPlayer[];
  collectContractCandidates(ctx: ContractContext, target: BotPlayer, out: BotCandidate[]): void;
  engineTableObligationPending(game: BotGame): boolean;
  marketBuyCandidates(game: BotGame, player: BotPlayer): BotCandidate[];
  marketSellCandidates(game: BotGame, player: BotPlayer): BotCandidate[];
  marketTradingOpen(game: BotGame): boolean;
  marketExpansionCandidatesFor(game: BotGame, player: BotPlayer): BotCandidate[];
}

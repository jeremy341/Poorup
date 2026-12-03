// The isolated planner works on its provider-safe projection, never GameState.
// These are the fields scoring reads and the helpers' owned output contracts.
export type PlannerTile = {
  index: number;
  tileId?: string | null;
  type?: string;
  amount?: number;
  group?: string | null;
  ownerSeat?: string;
  price?: number;
  rent?: number;
  houseCount?: number;
  mortgaged?: boolean;
};

export type PlannerOpponent = { seat?: string; position?: number; inJail?: boolean; jailTurns?: number; bankrupt?: boolean; disconnected?: boolean };
export type PlannerMovementCard = {
  action: string;
  count?: number;
  tileId?: string | null;
  tileIndex?: number | null;
  steps?: number;
  multiplier?: number;
};
type PlannerCards = {
  surpriseCount?: number;
  treasureCount?: number;
  surpriseExpectedCash?: number;
  treasureExpectedCash?: number;
  surpriseMovement?: readonly PlannerMovementCard[];
  treasureMovement?: readonly PlannerMovementCard[];
};

type BankLoan = { status?: string; remaining?: number; dueRound?: number | null };
type Contract = { id?: string; kind: string; status: string; role?: string; remaining?: number; amount?: number; premiumRate?: number; durationRounds?: number };
type Position = { quantity?: number; averageCost?: number; realizedPnl?: number };
type PositionBook = Record<string, Position | null | undefined>;
type Option = {
  id?: string; status?: string; role?: string; instrumentId?: string; expiryRound?: number | null;
  strike?: number; side?: string; quantity?: number; reserveHeld?: number; exercised?: boolean;
};
type ShortPosition = { quantity?: number; entryQuote?: number; collateral?: number; borrowFee?: number };
type MarketExpansion = {
  margin?: { balance?: number; collateral?: number; maintenance?: number; positions?: PositionBook };
  shorts?: { positions?: Record<string, ShortPosition>; reservedCash?: number };
  options?: Option[];
  shortDefaultDebt?: number;
};
type MarketQuotes = Record<string, number>;
type QuoteHistory = readonly { round: number; eventId?: string | null; quotes: MarketQuotes }[];
type BotSnapshot = {
  cash?: number;
  position?: number;
  properties?: readonly PlannerTile[];
  marketPositions?: PositionBook;
  marketExpansion?: MarketExpansion;
  bankLoan?: BankLoan | null;
  contracts?: readonly Contract[];
  defaultClaims?: readonly unknown[];
  casino?: { net?: number };
  inJail?: boolean;
  jailTurns?: number;
  jailFreeCards?: number;
};
type EventEffects = {
  constructionBlocked?: boolean;
  airportCardsBlocked?: boolean;
  taxMultiplier?: number;
  tradingEnabled?: boolean;
  rentMultiplier?: number;
  buildingCostMultiplier?: number;
  buildingSaleMultiplier?: number;
  marketPriceMultiplier?: number;
  marketVolatility?: number;
};

export interface PlannerSnapshot {
  board?: readonly PlannerTile[];
  botState?: BotSnapshot;
  opponents?: readonly (PlannerOpponent | null | undefined)[];
  roundNumber?: number;
  activeEvent?: { id?: string; phase?: string; startedRound?: number } | null;
  marketQuotes?: MarketQuotes;
  marketQuoteHistory?: QuoteHistory;
  obligations?: { auction?: { highestBidderSeat?: string; highestBid?: number } | null };
  rulesDigest?: {
    purchaseReserve?: number;
    jailFine?: number;
    jailMaxTurns?: number;
    jailTileIndex?: number | null;
    noRentWhileInPrison?: boolean;
    startTileIndex?: number;
    passStartCash?: number;
    doubleGo?: boolean;
    cards?: PlannerCards;
    casino?: { entryFee?: number };
    market?: { borrowableUnits?: Readonly<Record<string, number>> };
    globalEvents?: { activeEffects?: EventEffects };
  };
}

export interface NetWorthState {
  cash: number;
  board: readonly PlannerTile[];
  contracts: readonly Contract[];
  marketPositions?: PositionBook;
  marketQuotes?: MarketQuotes;
  marketExpansion?: MarketExpansion;
  shortDefaultDebt?: number;
  bankLoan?: BankLoan | null;
}
export interface ProjectionState extends NetWorthState {
  position: number;
  properties: PlannerTile[];
  board: PlannerTile[];
  marketPositions: PositionBook;
  marketQuotes: MarketQuotes;
  marketExpansion: MarketExpansion;
  shortDefaultDebt: number;
  bankLoan: BankLoan | null;
  contracts: Contract[];
  casinoNet: number;
  inJail: boolean;
  jailTurns: number;
  jailFreeCards: number;
  expectedRent: number;
  expectedRisk: number;
  expectedCardDelta?: number;
  expectedCashFlow: number;
  expectedFine: number;
}
export type LandedState = ProjectionState & { expectedCardDelta: number };

export type PlannerCandidate = {
  id: string;
  kind: string;
  tileIndex?: number | null;
  risk?: number;
  side?: string;
  instrumentId?: string;
  quantity?: number;
  price?: number;
  cost?: number;
  proceeds?: number;
  principal?: number;
  totalDue?: number;
  dueRound?: number | null;
  stake?: number;
  giveCash?: number;
  requestCash?: number;
  toPlayerSeat?: string;
  givePropertyIndexes?: readonly (number | string)[];
  requestPropertyIndexes?: readonly (number | string)[];
  amount?: number;
  premium?: number;
  contractId?: string;
  optionId?: string;
  offer?: { kind: string; amount?: number; premiumRate?: number; durationRounds?: number } | null;
  fine?: number;
};
export type ProjectionStatus = 'projected' | 'neutral' | 'unsupported';
export type ScoringOptions = { difficulty?: string; seed?: string; rolloutBudget?: unknown };
export type ProjectionOptions = { seed: string; horizon: number; rolloutBudget: number; investmentRounds: number };
type MarketForecastInput = {
  instrumentId?: string;
  quote?: number;
  quantity?: number;
  side: string;
  history?: QuoteHistory;
  marketVolatility?: number;
  activeEventId?: string | null;
  activeEventStartedRound?: number;
  eventPriceMultiplier?: number;
};
type MarketForecast = { supported: false } | { supported: true; expectedMove: number; riskReserve: number };

export interface ScoringDependencies {
  PROPERTY_HOUSE_COST_BY_GROUP: Readonly<Record<string, number | undefined>>;
  forecastMarketOrder(input: MarketForecastInput): MarketForecast;
  leveragedHoldingCost(state: ProjectionState, reserveFor: (id: string, quantity: number) => number): number;
  leveragedNetWorth(state: NetWorthState): number;
  bestGainGroup(board: PlannerSnapshot['board']): { group: string } | null;
  dynamicReserve(board: PlannerSnapshot['board'], houseCost: number, snapshot: PlannerSnapshot): number;
  trafficPercent(group: PlannerTile['group']): number;
  ALLOWED_ROLLOUT_BUDGETS: ReadonlySet<number>;
  boardSignature(state: { board: readonly PlannerTile[] }): string;
  landingRent(snapshot: PlannerSnapshot, board: readonly PlannerTile[], tile: PlannerTile, diceTotal: number): number;
  tileFor(snapshot: PlannerSnapshot, index: number): PlannerTile | null | undefined;
  expectedLandingValue(snapshot: PlannerSnapshot, state: ProjectionState, horizon: number, options: ProjectionOptions): asserts state is LandedState;
  liveOpponents(snapshot: PlannerSnapshot): readonly unknown[];
  marketQuote(snapshot: PlannerSnapshot, instrumentId: string | undefined): number | null;
  applyCandidate(snapshot: PlannerSnapshot, state: ProjectionState, candidate: PlannerCandidate | null | undefined): ProjectionStatus;
}

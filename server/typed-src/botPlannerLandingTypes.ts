import type { PlannerMovementCard, PlannerOpponent, PlannerSnapshot, PlannerTile } from './botPlannerScoringTypes.js';

export type MovementCard = PlannerMovementCard & { grounded?: boolean };
export type MaybeTile = PlannerTile | null | undefined;
export type LandingBoard = readonly PlannerTile[];
export type LandingOptions = { seed?: string; rolloutBudget?: number };
export type LandingForecast = {
  expectedRisk: number;
  expectedCardDelta: number;
  expectedCashFlow: number;
  expectedRent: number;
  expectedFine: number;
};
export type LandingState = Partial<LandingForecast> & {
  cash: number;
  board: LandingBoard;
  position: number;
  inJail: boolean;
  jailTurns: number;
  jailFreeCards?: number;
};

export type ActorState = { position: number; inJail: boolean; jailTurns: number; probability: number };
export type ActorPositions = Map<string, ActorState>;
export type DiceRoll = { move: number | null; probability: number; isDouble: boolean };
export type DiceOptions = LandingOptions & { lockTurns?: number };
export type LandingTotals = { rent: number; risk: number; cardDelta: number; cashFlow: number; fine: number };
export type Landing = Omit<LandingTotals, 'fine'> & { landing: number; probability: number; inJail: boolean; jailTurns: number };
export type ActorOutcome = Omit<Landing, 'landing'> & { landing?: number; position: number; fine?: number };
export type CardOutcome = { landing: number; probability: number; card: MovementCard | null };
export type CardContext = { snapshot: PlannerSnapshot; card: MovementCard; landing: number; boardLength: number };
export type CardResolution = { landing: number | null | undefined; card: MovementCard };

export type LandingContext = {
  snapshot: PlannerSnapshot; state: LandingState; position: number; move: number; probability: number; boardLength: number;
};
export type CardRentContext = { snapshot: PlannerSnapshot; state: LandingState; tile: MaybeTile; move: number; card: MovementCard | null };
export type UtilityRiskContext = { snapshot: PlannerSnapshot; state: LandingState; destination: MaybeTile; move: number; card: MovementCard };
export type TurnContext = {
  snapshot: PlannerSnapshot; state: LandingState; options: LandingOptions; turn: number; boardLength: number; positions: ActorPositions;
};
export type OpponentTurnContext = TurnContext & { opponentIndex: number };
export type OpponentRentContext = {
  snapshot: PlannerSnapshot; state: LandingState; horizon: number; boardLength: number; options?: LandingOptions;
};
export type HorizonContext = OpponentRentContext & { opponent: PlannerOpponent; opponentIndex: number; options: LandingOptions };

type RentFacts = {
  tile?: Partial<PlannerTile>;
  hasFullSet?: boolean;
  doubleRent?: boolean;
  eventFactors?: readonly number[];
  rentCap?: number | null;
  diceTotal?: number;
  ownedRailroadCount?: number;
  ownedUtilityCount?: number;
};

export interface LandingDependencies {
  calculateRentFromFacts(facts: RentFacts): number;
  rentFactsFromSnapshot(snapshot: PlannerSnapshot, tile: MaybeTile, diceTotal: number): RentFacts;
  DICE_PAIRS: readonly { first: number; second: number }[];
  DICE_TOTALS: readonly (readonly [move: number, probability: number])[];
  ALLOWED_ROLLOUT_BUDGETS: ReadonlySet<number>;
  boardSignature(state: { board: LandingBoard }): string;
  expectedCardDelta(snapshot: PlannerSnapshot, tile: PlannerTile): number;
  landingRent(snapshot: PlannerSnapshot, board: LandingBoard, tile: PlannerTile, diceTotal: number): number;
  passStartValue(snapshot: PlannerSnapshot, position: number, move: number, boardLength: number): number;
  tileOwner(tile: MaybeTile): string;
}

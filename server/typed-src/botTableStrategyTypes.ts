import type { rentAtLevel } from '../botDevelopmentForecast.js';

export type SeatId = string | number;
export type Maybe<Value> = Value | null | undefined;
export type LiveSeat = { id: SeatId; bankrupt?: boolean; disconnected?: boolean };
export type LiveSeatGame<Seat extends LiveSeat = LiveSeat> = { players?: Maybe<readonly Maybe<Seat>[]> };

export type StrategyTile = NonNullable<Parameters<typeof rentAtLevel>[0]> & {
  index: number;
  ownerId?: Maybe<SeatId>;
};
export type BoardSurface = {
  tiles?: Maybe<readonly Maybe<StrategyTile>[]>;
  getGroupTiles?(group: string): Maybe<readonly StrategyTile[]>;
};
export type GroupProgress = { group: string; owned: number; total: number };
export type WinTarget = GroupProgress & { missing: number; missingIndexes: number[] };

type Ledger = Record<string, number>;
export type LedgerSeat = {
  id?: SeatId;
  ledgerRound?: number;
  gratitude?: Ledger | null;
  grudge?: Ledger | null;
  sponsoredBy?: Ledger | null;
  tradeCooldowns?: Ledger | null;
};
export type MindSeat = LiveSeat & {
  cash?: unknown;
  casinoNet?: unknown;
  lastVoteChoice?: string | null;
  coalitionTrade?: boolean;
};
type DealPair = { fromPlayerId?: Maybe<SeatId>; toPlayerId?: Maybe<SeatId> };
export type MindGame = BoardSurface & LiveSeatGame<MindSeat> & {
  settings?: { startingCash?: unknown } | null;
  pendingPayment?: { playerId?: Maybe<SeatId> } | null;
  playerContracts?: Maybe<readonly Maybe<DealPair & { status?: string }>[]>;
  pendingTrade?: DealPair | null;
  pendingSponsoredPurchase?: {
    buyerId?: Maybe<SeatId>;
    contributions?: Maybe<readonly { sponsorId?: Maybe<SeatId> }[]>;
  } | null;
  getPlayerById?(id: SeatId): Maybe<MindSeat>;
};

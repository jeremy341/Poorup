import type { CasinoResult } from "./clientCasinoTypes.js";
import type { FinanceContract, FinanceNumber, FinanceSnapshot } from "./clientFinanceTypes.js";
import type { CollateralCreditTerms } from "./clientFinanceRules.js";
import type { MARKET_LABELS } from "./clientMarketCatalog.js";

export type MarketInstrument = keyof typeof MARKET_LABELS;
export type RailTab = "holdings" | "deals" | "activity";
export type DealsFilter = "needs-you" | "active" | "outgoing";
export type ActivityMode = "indexes" | "predictions" | "casino";

export interface RailCreditOffer extends CollateralCreditTerms {
  readonly available?: boolean;
  readonly principal?: FinanceNumber;
  readonly premium?: FinanceNumber;
  readonly collateralName?: string | null;
  readonly dueRound?: FinanceNumber;
  readonly cureRound?: FinanceNumber;
  readonly severity?: string;
  readonly reason?: string;
}

export interface RailBankLoan extends CollateralCreditTerms {
  readonly status: string;
  readonly dueRound?: FinanceNumber;
  readonly cureRound?: FinanceNumber;
  readonly paidRound?: FinanceNumber;
  readonly collateralName?: string | null;
}

export interface RailItem {
  readonly itemId?: string;
  readonly quantity?: FinanceNumber;
}

export interface RailMarketPosition {
  readonly quantity?: FinanceNumber;
  readonly realizedPnl?: FinanceNumber;
}

export type RailPositions = Readonly<Partial<Record<MarketInstrument, RailMarketPosition | null>>>;
export type RailQuotes = Readonly<Partial<Record<MarketInstrument, FinanceNumber>>>;

export interface RailMarket {
  readonly enabled?: boolean;
  readonly complexity?: string;
  readonly round?: FinanceNumber;
  readonly quotes?: RailQuotes;
  readonly positions?: RailPositions;
  readonly margin?: { readonly balance?: FinanceNumber; readonly maintenance?: FinanceNumber } | null;
  readonly shorts?: {
    readonly reservedCash?: FinanceNumber;
    readonly positions?: Readonly<Record<string, RailMarketPosition | null>>;
  } | null;
  readonly options?: readonly { readonly status?: string }[];
}

interface RailPrediction {
  readonly title?: string;
  readonly market?: string;
  readonly status?: string;
  readonly lockRound?: FinanceNumber;
  readonly stake?: FinanceNumber;
}

export interface RailPlayer {
  readonly id: string;
  readonly serverId?: string;
  readonly name: string;
  readonly color?: string;
  readonly textColor: string;
  readonly avatarGrid?: readonly (readonly (string | number | null)[])[] | null;
  readonly visualCash?: FinanceNumber;
  readonly cash?: FinanceNumber;
  readonly bankrupt?: boolean;
  readonly spectating?: boolean;
  readonly bot?: boolean;
  readonly items?: readonly (RailItem | null)[] | Readonly<Record<string, RailItem | null>>;
  readonly bankLoan?: RailBankLoan | null;
  readonly bankLoanOffer?: RailCreditOffer | null;
  readonly marketPositions?: RailPositions;
}

export interface RailTrade {
  readonly id: string;
  readonly fromPlayerId?: string;
  readonly toPlayerId?: string;
  readonly fromPlayerName?: string;
  readonly toPlayerName?: string;
  readonly giveCash?: FinanceNumber;
  readonly requestCash?: FinanceNumber;
  readonly givePropertyIndexes?: readonly number[];
  readonly requestPropertyIndexes?: readonly number[];
  // Older direct offer notices precede the next normalized room snapshot.
  readonly from?: string;
  readonly to?: string;
  readonly giveDeeds?: readonly number[];
  readonly wantDeeds?: readonly number[];
  readonly wantCash?: FinanceNumber;
}

export type RailServerTile = FinanceSnapshot["serverTiles"][number];
export type RailDeal = FinanceContract | null | undefined;
export type RailSeatId = string | undefined;

export interface RailContractContext {
  readonly offer: RailDeal;
  readonly outgoing: FinanceContract | null;
  readonly active: readonly FinanceContract[];
  readonly localServerId: RailSeatId;
}

/** Narrow UI-only view of the existing room state. The room and its economy
 *  snapshots remain server-authoritative; only the panel preferences mutate. */
export interface RailState {
  tab?: string;
  dealsFilter?: string;
  activityMode?: string;
  financeBankOpen: boolean;
  readonly phase: string;
  readonly turnIndex: number;
  readonly settings: {
    readonly trading?: boolean;
    readonly bankLoans?: boolean;
    readonly playerFinance?: boolean;
  };
  readonly owners: FinanceSnapshot["owners"];
  readonly players: readonly RailPlayer[];
  readonly serverTiles?: readonly RailServerTile[];
  readonly playerContracts?: FinanceSnapshot["playerContracts"];
  readonly playerContractOffer?: FinanceContract | null;
  readonly offers?: readonly (RailTrade | null)[];
  readonly pendingTrade?: RailTrade | null;
  readonly economy?: {
    readonly casino?: { readonly enabled?: boolean; readonly lastResult?: CasinoResult | null } | null;
    readonly market?: RailMarket | null;
    readonly predictions?: readonly RailPrediction[] | null;
  };
  readonly economySnapshotStatus?: "unknown" | "fresh" | "stale";
}

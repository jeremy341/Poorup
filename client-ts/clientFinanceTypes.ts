import type { ContractKind, CollateralCreditTerms } from "./clientFinanceRules.js";

export type FinanceNumber = number | string | null;
export type FinanceKind = "loan" | "equity" | "hybrid" | "equity-transfer";
export type FinanceView = "builder" | "deal" | "negotiate";
export type NegotiationAction = "counter" | "adjust";

export interface ContractCollateral {
  readonly collateralTileIndices?: readonly FinanceNumber[];
  readonly collateralTileIndex?: FinanceNumber;
}

export interface FinanceContract extends ContractKind, CollateralCreditTerms, ContractCollateral {
  readonly id: string;
  readonly kind?: FinanceKind;
  readonly status?: string;
  readonly fromPlayerId?: string;
  readonly toPlayerId?: string;
  readonly fromPlayerName?: string;
  readonly toPlayerName?: string;
  readonly amount?: FinanceNumber;
  readonly principal?: FinanceNumber;
  readonly premiumRate?: FinanceNumber;
  readonly durationRounds?: FinanceNumber;
  readonly dueRound?: FinanceNumber;
  readonly cureRound?: FinanceNumber;
  readonly expiresRound?: FinanceNumber;
  readonly equityShare?: FinanceNumber;
  readonly transferSharePct?: FinanceNumber;
  readonly transferPrice?: FinanceNumber;
  readonly sourceContractId?: string;
  readonly equityControl?: string;
  readonly propertyIndex?: number | null;
  readonly conversionShare?: FinanceNumber;
  readonly rulesVersion?: FinanceNumber;
  readonly counterDepth?: FinanceNumber;
  readonly lastProposerId?: string;
}

export interface PendingFinanceContract extends FinanceContract { readonly kind: FinanceKind }

export interface EquityHolding {
  readonly holderId: string;
  readonly control?: string;
  readonly share?: FinanceNumber;
  readonly contractId?: string;
  readonly rentShareVersion?: FinanceNumber;
}

export interface FinanceSeat {
  readonly id: string;
  readonly serverId?: string;
  readonly name: string;
  readonly cash?: number;
  readonly color?: string;
  readonly bankLoan?: (ContractCollateral & { readonly status?: string }) | null;
}

export interface FinanceTile {
  readonly i: number;
  readonly name: string;
  readonly kind: string;
  readonly price?: number;
  readonly group?: string;
  readonly rent?: number;
}

export type FinanceDeed = FinanceTile & { readonly price: number };

export interface FinanceSnapshot {
  readonly settings: { readonly playerFinance?: boolean } | null;
  readonly players: readonly FinanceSeat[];
  readonly owners: Readonly<Partial<Record<number, string>>>;
  readonly mortgaged: Readonly<Partial<Record<number, boolean>>>;
  readonly houses: Readonly<Partial<Record<number | string, number>>>;
  readonly serverTiles: readonly {
    readonly index: FinanceNumber;
    readonly houseCount?: FinanceNumber;
    readonly equityShares?: readonly EquityHolding[];
    readonly propertyActions?: { readonly tradeDeed?: { readonly enabled?: boolean; readonly reason?: string } };
  }[];
  readonly roundNumber: number;
  readonly playerContracts?: { readonly pending?: PendingFinanceContract | null; readonly active?: readonly FinanceContract[] };
  playerContractOffer: PendingFinanceContract | null;
  negotiationContractId: string | null;
}

export interface FinanceSession {
  previewMode: FinanceKind;
  view: FinanceView;
  surfaceContractId: string | null;
  surfaceTileIndex: number | null;
  negotiationContractId: string | null;
  negotiationAction: NegotiationAction;
  repayStatus: { readonly contractId: string; readonly text: string } | null;
  negotiationDraft: {
    kind: FinanceKind;
    amount: string | number;
    premiumRate: string | number;
    durationRounds: string | number;
    propertyIndex: number | null;
    collateralTileIndices: number[];
    equityShare: number;
    transferSharePct: number;
    transferPrice: number;
  };
  previewDraft: {
    recipientId: string | null;
    collateralTileIndices: number[];
    /** Old clients may still have the single-deed draft field. */
    collateralTileIndex?: FinanceNumber;
    propertyIndex: string | number;
    amount: number;
    loanRate: number | string;
    loanDuration: number | string;
    equityShare: number;
    equityDuration: number;
  };
}

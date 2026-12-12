import type { FinanceTile } from "./clientFinanceTypes.js";

export type DeedTile = FinanceTile;

export interface RentSchedule {
  readonly base: number;
  readonly rents: readonly number[];
  readonly housePrice: number;
}

export type ManagePropertyAction = "build-house" | "sell-house" | "mortgage" | "unmortgage";

export interface DeedAffordance {
  readonly enabled: boolean;
  readonly reason?: string;
  readonly cost?: number;
}

export interface DeedProjection {
  readonly index: number | string;
  readonly name?: string;
  readonly price?: number | null;
  readonly currentRent?: number | null;
  readonly houseCost?: number | string | null;
  readonly houseCount?: number | string | null;
  readonly propertyActions?: {
    readonly buildHouse?: DeedAffordance;
    readonly sellHouse?: DeedAffordance;
    readonly tradeDeed?: DeedAffordance;
    readonly mortgage?: DeedAffordance;
    readonly unmortgage?: DeedAffordance;
  };
}

export interface DeedState {
  readonly owners: Readonly<Partial<Record<number, string>>>;
  readonly mortgaged: Readonly<Partial<Record<number, boolean>>>;
  readonly houses: Readonly<Partial<Record<number, number>>>;
  readonly serverTiles: readonly DeedProjection[];
  readonly players: readonly { readonly cash: number }[];
  deedDetail: number | null;
}

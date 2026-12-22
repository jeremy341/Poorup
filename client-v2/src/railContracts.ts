// View models for the right-rail panels drawn outside Holdings. Every string is
// display-ready: both renderers print the same projection.
import type { PixelFace } from './contracts';

export type DealsFilter = 'needs-you' | 'active' | 'outgoing';

export interface DealsPlayerRow {
  readonly id: string;
  readonly name: string;
  readonly textColor: string;
  readonly avatar: PixelFace;
  readonly detail: string;
  readonly canTrade: boolean;
}

export type DealsDirectory =
  | { readonly kind: 'note'; readonly note: string }
  | { readonly kind: 'players'; readonly available: string; readonly rows: readonly DealsPlayerRow[] };

// A collapsed offer or trade, a live contract row, or a held share.
export type DealItem =
  | {
    readonly kind: 'card';
    readonly key: string;
    readonly view: string;
    readonly className: string;
    readonly title: string;
    readonly detail: string;
    readonly action: string;
  }
  | {
    readonly kind: 'contract';
    readonly key: string;
    readonly id: string;
    readonly title: string;
    readonly detail: string;
    readonly repayMax: number | null;
  }
  | {
    readonly kind: 'share';
    readonly key: string;
    readonly title: string;
    readonly detail: string;
    readonly viewId: string | null;
  };

export interface DealGroup {
  readonly label: string | null;
  readonly items: readonly DealItem[];
}

export type BankAction =
  | { readonly kind: 'repay'; readonly remaining: number; readonly disabled: boolean }
  | { readonly kind: 'review'; readonly label: string; readonly disabled: boolean }
  | { readonly kind: 'unavailable'; readonly reason: string };

export interface BankCreditModel {
  readonly open: boolean;
  readonly tone: 'red' | 'g300';
  readonly status: string;
  readonly metrics: readonly (readonly [label: string, value: string])[];
  readonly copy: string;
  readonly action: BankAction | null;
}

export interface DealsModel {
  readonly kind: 'deals';
  readonly filter: DealsFilter;
  readonly directory: DealsDirectory | null;
  readonly summary: string;
  /** Groups drawn above the zone box (the incoming trade on NEEDS YOU). */
  readonly lead: readonly DealGroup[];
  readonly zone: { readonly heading: string; readonly empty: string; readonly groups: readonly DealGroup[] };
  readonly canSend: boolean;
  readonly bank: BankCreditModel | null;
}

export type ActivityMode = 'indexes' | 'predictions' | 'casino';

export interface MarketIndexRow {
  readonly id: string;
  readonly label: string;
  readonly holding: string;
  readonly quote: string;
}

export interface PredictionRow {
  readonly title: string;
  readonly detail: string;
  readonly stake: string;
}

export type ActivityContent =
  | { readonly kind: 'market-off' | 'predictions-quiet' | 'casino-off' }
  | {
    readonly kind: 'market';
    readonly round: number;
    readonly complexity: string;
    readonly expansion: string;
    readonly marginBalance: string;
    readonly marginMaintenance: string;
    readonly reservedCash: string;
    readonly shortQuantity: number;
    readonly openOptions: number;
    readonly rows: readonly MarketIndexRow[];
  }
  | { readonly kind: 'predictions'; readonly rows: readonly PredictionRow[] }
  | { readonly kind: 'casino'; readonly result: string };

export interface ActivityModel {
  readonly kind: 'activity';
  readonly mode: ActivityMode;
  readonly status: 'stale' | 'fresh' | null;
  readonly content: ActivityContent;
}

// A new `revision` rebuilds the Deals panel instead of patching it.
export type RailPanelModel =
  | ActivityModel
  | (DealsModel & { readonly revision: number })
  | { readonly kind: 'spectator'; readonly name: string };

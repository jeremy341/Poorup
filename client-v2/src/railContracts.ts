// View models for the right-rail panels drawn outside Holdings. Every string is
// display-ready: both renderers print the same projection.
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

export type RailPanelModel = ActivityModel | { readonly kind: 'spectator'; readonly name: string };

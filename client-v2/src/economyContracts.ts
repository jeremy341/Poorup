import type { PixelFace } from './contracts';

export interface HoldingDeed {
  readonly index: number;
  readonly name: string;
  readonly mortgaged: boolean;
  readonly color: string;
  readonly meta: { readonly kind: 'bad' | 'good'; readonly text: string } | null;
}

export interface HoldingsModel {
  readonly cash: string;
  readonly itemQuantity: number;
  readonly deeds: readonly HoldingDeed[];
  readonly tradePartners: readonly {
    readonly id: string;
    readonly name: string;
    readonly textColor: string;
    readonly avatar: PixelFace;
  }[];
}

export type WalletTab = 'account' | 'items';
export type WalletItemAction = 'use' | 'sell';

export interface ItemAction {
  readonly action: WalletItemAction;
  readonly title: string;
  readonly available: boolean;
  readonly pending: boolean;
  readonly reason: string;
}

export interface WalletItemView {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly value: string;
  readonly glyph: 'prison-key' | 'parlor-bond' | 'silver-keepsake' | '';
  readonly maturity: string;
  readonly note: string;
  readonly selected: boolean;
  readonly actions: readonly ItemAction[];
}

export interface WalletAccountView {
  readonly enabled: boolean;
  readonly tier: number;
  readonly name: string;
  readonly cashback: string;
  readonly rebate: string;
  readonly next: {
    readonly title: string;
    readonly rebate: string;
    readonly price: string;
    readonly available: boolean;
    readonly reason: string;
  } | null;
  readonly ledger: readonly {
    readonly title: string;
    readonly amount: string;
    readonly credit: boolean;
  }[];
}

export interface WalletModel {
  readonly view: WalletTab;
  readonly items: readonly WalletItemView[];
  readonly selected: WalletItemView | null;
  readonly status: string;
  readonly rewardsEnabled: boolean;
  readonly account: WalletAccountView;
  readonly cash: string;
  readonly reserved: string;
  readonly upgrading: boolean;
  onClose(): void;
  onTab(tab: WalletTab): void;
  onSelect(id: string): void;
  onItem(action: WalletItemAction, id: string): void;
  onUpgrade(): void;
}

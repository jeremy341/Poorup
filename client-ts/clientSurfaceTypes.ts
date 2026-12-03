export interface SurfaceState {
  readonly phase: string;
  readonly auction?: { readonly active?: boolean } | null;
  readonly settings?: { readonly auction?: boolean } | null;
  readonly pendingBuyTile?: number | null;
  readonly pendingDebt?: unknown;
  readonly sponsorship?: unknown;
  debtRescueDismissed?: boolean;
}

export interface KeyboardState extends SurfaceState {
  readonly settings: NonNullable<SurfaceState['settings']>;
  card: unknown;
  readonly profileDraft?: unknown;
  readonly gameOver?: unknown;
  readonly deedDetail?: unknown;
  readonly tradeWith?: unknown;
  readonly selectedTile?: unknown;
}

export interface OpenSurfaceOptions {
  readonly trigger?: Element | null;
  readonly allowHome?: boolean;
}

export interface CloseSurfaceOptions {
  readonly force?: boolean;
  readonly resolved?: boolean;
}

export interface ConfirmSurfaceOptions {
  readonly title?: string;
  readonly message?: string;
  readonly confirmLabel?: string;
  readonly confirmTone?: string;
  readonly onConfirm?: () => void;
  readonly mark?: boolean;
}

export interface SurfaceHooks {
  readonly notice: (title: string, message: string) => void;
}

export interface KeyboardHooks {
  readonly startNightShift: () => void;
  readonly stopNightShift: () => void;
  readonly isNightShiftActive: () => boolean;
  readonly goHome: () => void;
  readonly setHomeTab: (tab: "rooms") => void;
  readonly openRoomsModal: (mode: "browse" | "create" | "join") => void;
  readonly openProfileEditor: (returnTo: "home") => void;
  readonly closeAccountModal: () => void;
  readonly closeAchievementModal: () => void;
  readonly closeFinancingModal: () => void;
  readonly closeWalletModal: () => void;
  readonly closeFlightDesk: () => void;
  readonly closeMarketDesk: () => void;
  readonly closeCasinoDesk: () => void;
  readonly closePanelMenu: () => void;
  readonly isPanelMenuOpen?: () => boolean;
  readonly closeSponsorshipModal: () => void;
  readonly closeCardGallery: () => void;
  readonly closeChoiceModalAsPass?: () => void;
  readonly closeRoomsModal: () => void;
  readonly closeProfileEditor: (save: boolean) => void;
  readonly closeOfferWithoutResponse: () => void;
  readonly closeDeedDetail: () => void;
  readonly closeTradeModal: () => void;
  readonly closeDealDetails: () => void;
  readonly closePopup: () => void;
  readonly primaryTurnAction: () => void;
}

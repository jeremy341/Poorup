export type TableAmount = number | string | null;

export interface ModalTile {
  readonly i: number;
  readonly name: string;
  readonly kind: string;
  readonly price?: number;
  readonly group?: string;
  readonly rent?: number;
  readonly canSeekSponsorship?: boolean;
}

export interface ModalPlayer {
  readonly id: string;
  readonly serverId?: string | null;
  readonly name: string;
  readonly cash: number;
  readonly color?: string;
  readonly textColor: string;
  readonly avatarGrid?: readonly (readonly (string | null)[])[] | null;
  readonly isHost?: boolean;
  readonly bankrupt?: boolean;
  readonly disconnected?: boolean;
  readonly spectating?: boolean;
  readonly finalNetWorth?: number | null;
  readonly itemCount?: number;
  readonly matchRebate?: number;
  readonly bestTradeNet?: number;
}

export interface OfferReview {
  readonly id: string;
  readonly from?: string | null;
  readonly to?: string | null;
  readonly fromPlayerId?: string | null;
  readonly toPlayerId?: string | null;
  readonly giveCash?: TableAmount;
  readonly wantCash?: TableAmount;
  readonly requestCash?: TableAmount;
  readonly giveDeeds?: readonly (number | string)[];
  readonly wantDeeds?: readonly (number | string)[];
  readonly givePropertyIndexes?: readonly number[];
  readonly requestPropertyIndexes?: readonly number[];
  readonly receivedAt?: TableAmount;
}

export interface DebtClaim {
  readonly playerId: string;
  readonly creditorId?: string | null;
  readonly amountRemaining?: TableAmount;
  readonly reason?: string | null;
  readonly equityTileIndex?: number | null;
  readonly equityOwnerId?: string | null;
}

export interface CardPresentation {
  readonly action: string;
  readonly text?: string | null;
  readonly cash?: TableAmount;
}

export interface GameModalState {
  readonly settings: { readonly auction: boolean; readonly playerFinance?: boolean };
  readonly players: readonly ModalPlayer[];
  readonly owners?: Readonly<Partial<Record<number, string>>>;
  readonly auction: unknown;
  readonly sponsorship: unknown;
  readonly phase: string;
  readonly roomCode: string | null;
  readonly hostId: string | null;
  readonly finalPlacements: Readonly<Record<string, number>> | null;
  readonly roundNumber: number;
  readonly pendingDebt: DebtClaim | null;
  readonly pendingTrade: { readonly id: string } | null;
  pendingBuyTile: number | null;
  offers: readonly (OfferReview | null)[];
  gameOver: { readonly winnerName: string; readonly winnerId: string | null; readonly endReason: string | null } | null;
  debtRescueDismissed: boolean;
  card: unknown;
}

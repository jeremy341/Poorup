import type { CardFaceModel, VoluntaryExitModel } from './CardDialogs';
import type { FinancePanelModel } from './FinancingPanel';
import type { PlayerContractOfferModel } from './PlayerContractOffer';
import type { SponsorshipModel } from './Sponsorship';
import type { BankLoanOfferModel } from './BankLoanOffer';
import type { FlightDeskModel } from './FlightDesk';
import type { PropertyDeedModel } from './PropertyDeed';
import type { MarketQuoteModel, MarketTicketModel } from './MarketViews';
import type { TradeColumnsModel, TradeTotalsModel } from './TradeComposer';
import type { TradeOfferReviewModel } from './TradeOfferReview';
import type { ChatFeedModel } from './ChatFeed';
import type { ThemeChoicesModel } from './ThemeChoices';
import type { SocialFriendsModel } from './SocialFriends';
import type { HoldingsModel, WalletModel } from './economyContracts';
import type { PlayerRailModel } from './PlayerRail';
import type { RulesPageModel } from './RulesPage';
import type { RankingsPageModel } from './RankingsPage';
import type { ProfileHeaderModel } from './ProfileHeader';
import type { ProfileHistoryModel } from './ProfileHistory';
import type { EventBannerModel, EventRibbonModel } from './EventBanner';
import type { RoomVoteModel } from './RoomVote';
import type { AchievementCardsModel } from './AchievementCards';
import type { LiveAuctionModel } from './LiveAuction';
import type { DebtDecisionModel } from './DebtDecision';
import type { RoundResultsModel } from './RoundResults';
import type { GameLogModel } from './GameLog';
import type { AccountEntryModel } from './AccountEntry';
import type { AccountEditFieldModel, ProfileAppearanceModel, ProfileSwatchesModel } from './ProfileSettings';

export interface RoomRow {
  readonly roomId: string;
  readonly code: string;
  readonly visibility: 'public' | 'private';
  readonly name: string;
  readonly seats: number;
  readonly cap: number;
  readonly bank: string;
  readonly boardVariant: string;
  readonly addOns: readonly string[];
  readonly note: string;
  readonly state: string;
}

export interface RoomsDirectoryModel {
  readonly rooms: readonly RoomRow[];
  readonly loading: boolean;
  readonly query: string;
  onJoin(room: RoomRow): void;
  onEmptyAction(action: 'create' | 'join'): void;
}

type RowLayout = {
  readonly label: string;
  readonly description: string;
  readonly numeric?: boolean;
};

export type LobbyRow = RowLayout & (
  | { readonly kind: 'toggle'; readonly id: string; readonly value: boolean }
  | { readonly kind: 'stepper'; readonly id: 'bots' | 'maxPlayers'; readonly value: number }
  | { readonly kind: 'select'; readonly id: string; readonly value: string; readonly options: readonly (readonly [string, string])[] }
  | { readonly kind: 'brain'; readonly id: 'botBrain'; readonly value: 'ai' | 'no-ai'; readonly exhausted: boolean }
);

export interface LobbySection {
  readonly title: string;
  readonly rows: readonly LobbyRow[];
}
export interface LobbySettingsModel {
  readonly sections: readonly LobbySection[];
  readonly setupLocked: boolean;
  readonly hostLocked: boolean;
  onToggle(id: string): void;
  onStep(id: 'bots' | 'maxPlayers', amount: -1 | 1): void;
  onSelect(id: string, value: string): void;
}

export interface SetupChoice {
  readonly id: number | string;
  readonly custom: boolean;
  readonly active: boolean;
  readonly taken: boolean;
  readonly name: string;
  readonly color: string;
  readonly avatar: PixelFace;
  readonly status: string;
}

export interface PixelFace {
  readonly grid: readonly (readonly (number | string | null)[])[];
  readonly size: number;
}

export interface SetupGridModel {
  readonly choices: readonly SetupChoice[];
  onSelect(choice: number | string): void;
}

export interface HudDiceModel {
  readonly faces: readonly [number, number];
  readonly pips: Readonly<Record<number, readonly (readonly [number, number])[]>>;
  readonly waiting: boolean;
  readonly animateFaces: boolean;
}

export interface RoomJoinModel {
  readonly code: string;
  readonly nickname: string;
  readonly signedIn: boolean;
  readonly pending: boolean;
  readonly buttonText: string;
  readonly error: string;
  readonly invalidCode: boolean;
  onCode(code: string): void;
  onNickname(nickname: string): void;
  onSubmit(code: string, nickname: string): void;
}

export interface TileView {
  readonly index: number;
  readonly name: string;
  readonly kind: string;
  readonly group: string;
  readonly groupColor: string;
  readonly side: 'top' | 'right' | 'bottom' | 'left';
  readonly col: number;
  readonly row: number;
  readonly price: number | null;
  readonly corner: boolean;
  readonly plate: string;
  readonly className: string;
  readonly inspectable: boolean;
  readonly label: string;
  readonly highlighted: boolean;
  readonly mortgaged: boolean;
  readonly owner: { readonly id: string; readonly color: string; readonly avatar: PixelFace } | null;
  readonly building: { readonly count: number; readonly face: PixelFace } | null;
  readonly level: number;
}

export interface BoardTilesModel {
  readonly generation: number;
  readonly tiles: readonly TileView[];
  onInspect(index: number, anchor: HTMLButtonElement): void;
}

export interface RoomCreateModel {
  readonly name: string;
  readonly code: string;
  readonly visibility: 'private' | 'public';
  readonly invalid: boolean;
  onName(name: string): void;
  onCode(code: string): void;
  onVisibility(visibility: 'private' | 'public'): void;
  onCodeAttempted(): void;
  onCreate(name: string): void;
}

export interface HudActionsModel {
  readonly primary: { readonly label: string; readonly disabled: boolean };
  readonly jailFine: boolean;
  readonly jailCard: boolean;
  readonly flight: boolean;
  readonly otherDisabled: boolean;
  onPrimary(): void;
  onPayFine(): void;
  onUseCard(): void;
  onFlight(anchor: HTMLButtonElement): void;
}

export interface PurchaseChoiceModel {
  readonly title: string;
  readonly price: string;
  readonly canAfford: boolean;
  readonly auction: boolean;
  readonly funding: boolean;
  onChoice(kind: 'buy' | 'auction' | 'pass' | 'sponsor', anchor: HTMLButtonElement): void;
}

export type SlotViews = {
  pageHeader: import('./DesktopShell').PageHeaderModel;
  gameRoomHeader: import('./DesktopShell').GameRoomHeaderModel;
  gameTurnLabel: { turn: string };
  desktopView: import('./DesktopShell').ViewName;
  cardReveal: CardFaceModel;
  cardGallery: readonly CardFaceModel[];
  voluntaryExit: VoluntaryExitModel | null;
  financingPanel: FinancePanelModel;
  playerContractOffer: PlayerContractOfferModel | null;
  sponsorship: SponsorshipModel;
  chatFeed: ChatFeedModel;
  themeChoices: ThemeChoicesModel;
  socialFriends: SocialFriendsModel | null;
  accountEditField: AccountEditFieldModel | null;
  accountEntry: AccountEntryModel | null;
  profileAppearance: ProfileAppearanceModel;
  profileSwatches: ProfileSwatchesModel;
  roomsDirectory: RoomsDirectoryModel;
  lobbySettings: LobbySettingsModel;
  setupGrid: SetupGridModel;
  players: PlayerRailModel;
  rulesBook: RulesPageModel;
  rankingsPage: RankingsPageModel;
  profileHeader: ProfileHeaderModel;
  profileHistory: ProfileHistoryModel;
  eventBanner: EventBannerModel;
  eventRibbon: EventRibbonModel;
  roomVote: RoomVoteModel | null;
  achievements: AchievementCardsModel;
  liveAuction: LiveAuctionModel | null;
  debtDecision: DebtDecisionModel | null;
  gameLog: GameLogModel;
  roundResults: RoundResultsModel;
  hudDice: HudDiceModel;
  hudActions: HudActionsModel;
  purchaseChoice: PurchaseChoiceModel | null;
  propertyDeed: PropertyDeedModel | null;
  holdings: HoldingsModel | null;
  wallet: WalletModel;
  bankLoanOffer: BankLoanOfferModel | null;
  flightDesk: FlightDeskModel;
  marketQuote: MarketQuoteModel | null;
  marketTicket: MarketTicketModel | null;
  tradeColumns: TradeColumnsModel | null;
  tradeTotals: TradeTotalsModel | null;
  tradeOfferReview: TradeOfferReviewModel | null;
  roomJoin: RoomJoinModel;
  roomCreate: RoomCreateModel;
  boardTiles: BoardTilesModel;
};

export type ClientRenderers = {
  [K in keyof SlotViews]: (node: HTMLElement, model: SlotViews[K]) => void;
};

import type { CardFaceModel, VoluntaryExitModel } from './CardDialogs';
import type { FinancePanelModel } from './FinancingPanel';
import type { PlayerContractOfferModel } from './PlayerContractOffer';
import type { ConfirmDialogModel } from './ConfirmDialog';
import type { TradeDealDetailModel } from './TradeDealDetail';
import type { ThemeMusicPanelModel } from './ThemeMusicPanel';
import type { SetupActiveDesignModel } from './desktop/lobbySetup.js';
import type { SponsorshipModel } from './Sponsorship';
import type { BankLoanOfferModel } from './BankLoanOffer';
import type { AirportFeesModel } from './AirportFees';
import type { CasinoDeskModel } from './CasinoDesk';
import type { AccountRightsModel, AccountRightsFormModel } from './AccountRights';
import type { FlightDeskModel } from './FlightDesk';
import type { PropertyDeedModel } from './PropertyDeed';
import type { TilePopupModel } from './TilePopup';
import type { MarketQuoteModel, MarketTicketModel } from './MarketViews';
import type { TradeColumnsModel, TradeTotalsModel } from './TradeComposer';
import type { TradeOfferReviewModel } from './TradeOfferReview';
import type { ChatFeedModel } from './ChatFeed';
import type { ThemeChoicesModel } from './ThemeChoices';
import type { SocialSurfaceModel } from './desktop/socialView.js';
import type { PlayerCardModel } from './desktop/playerView.js';
import type { HoldingsModel, WalletModel } from './economyContracts';
import type { RailPanelModel } from './railContracts';
import type { PlayerRailModel } from './PlayerRail';
import type { RulesPageModel } from './RulesPage';
import type { RankingsPageModel } from './RankingsPage';
import type { ProfileHeaderModel } from './ProfileHeader';
import type { ProfileHistoryModel } from './ProfileHistory';
import type { ProfileStatisticsModel } from './desktop/profileStatistics.js';
import type { EventBannerModel, EventRibbonModel } from './EventBanner';
import type { RoomVoteModel } from './RoomVote';
import type { AchievementCardsModel, AchievementDetailsModel } from './desktop/profileAchievements.js';
import type { LiveAuctionModel } from './LiveAuction';
import type { DebtDecisionModel } from './DebtDecision';
import type { RoundResultsModel } from './RoundResults';
import type { GameLogModel } from './GameLog';
import type { AccountEntryModel } from './AccountEntry';
import type { AccountEditFieldModel } from './ProfileSettings';
import type { ProfileAppearanceModel, ProfileSwatchesModel, ProfileLibraryModel, ProfileFaceCanvasModel } from './desktop/profileDesigns.js';
import type { BoardSpaceView } from './gameplay/boardTileView';
import type { HudActionsModel, HudDiceModel } from './gameplay/hudView';
export type { HudActionsModel, HudDiceModel } from './gameplay/hudView';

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

import type { LobbySettingsModel } from './desktop/lobbySettings.js';
export type { LobbyRow, LobbySection, LobbySettingsModel } from './desktop/lobbySettings.js';

import type { PixelFace, SetupGridModel } from './desktop/lobbySetup.js';
export type { PixelFace, SetupChoice, SetupGridModel } from './desktop/lobbySetup.js';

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

export type TileView = BoardSpaceView<PixelFace>;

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

export interface PurchaseChoiceModel {
  readonly title: string;
  readonly price: string;
  readonly facts: string;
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
  socialSurface: SocialSurfaceModel;
  playerCard: PlayerCardModel;
  accountEditField: AccountEditFieldModel | null;
  accountEntry: AccountEntryModel | null;
  accountRights: AccountRightsModel & { readonly revision: number };
  accountRightsForm: AccountRightsFormModel;
  profileAppearance: ProfileAppearanceModel;
  profileSwatches: ProfileSwatchesModel;
  profileLibrary: ProfileLibraryModel;
  profileFaceCanvas: ProfileFaceCanvasModel;
  roomsDirectory: RoomsDirectoryModel;
  lobbySettings: LobbySettingsModel;
  setupGrid: SetupGridModel;
  setupActiveDesign: SetupActiveDesignModel;
  confirmDialog: ConfirmDialogModel;
  tradeDealDetail: TradeDealDetailModel;
  themeMusic: ThemeMusicPanelModel;
  players: PlayerRailModel;
  rulesBook: RulesPageModel;
  rankingsPage: RankingsPageModel;
  profileHeader: ProfileHeaderModel;
  profileHistory: ProfileHistoryModel;
  profileStatistics: ProfileStatisticsModel & { readonly revision: number };
  eventBanner: EventBannerModel;
  eventRibbon: EventRibbonModel;
  roomVote: RoomVoteModel | null;
  achievements: AchievementCardsModel;
  achievementDetails: AchievementDetailsModel;
  liveAuction: LiveAuctionModel | null;
  debtDecision: DebtDecisionModel | null;
  gameLog: GameLogModel;
  roundResults: RoundResultsModel;
  hudDice: HudDiceModel;
  hudActions: HudActionsModel;
  purchaseChoice: PurchaseChoiceModel | null;
  propertyDeed: PropertyDeedModel | null;
  tilePopup: TilePopupModel;
  holdings: HoldingsModel | null;
  railPanel: RailPanelModel | null;
  wallet: WalletModel;
  bankLoanOffer: BankLoanOfferModel | null;
  airportFees: AirportFeesModel;
  casinoDesk: CasinoDeskModel;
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

import { DesktopPageHeader, GameRoomHeader, GameTurnLabel, showDesktopView } from './DesktopShell';
import { CardFace, VoluntaryExit } from './CardDialogs';
import { FinancePanel } from './FinancingPanel';
import { PlayerContractOffer } from './PlayerContractOffer';
import { Sponsorship } from './Sponsorship';
import type { ReactNode } from 'react';
import { flushSync } from 'react-dom';
export { sendCoreGameCommand } from '../wire/gameCommands';
export { createRoomProjectionDispatch } from '../wire/dispatch';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import type { ClientRenderers } from './contracts';
import { RoomsDirectory } from './RoomsDirectory';
import { LobbySettings } from './LobbySettings';
import { SetupGrid } from './SetupGrid';
import { SetupActiveDesign } from './SetupActiveDesign';
import { ConfirmDialog } from './ConfirmDialog';
import { TradeDealDetail } from './TradeDealDetail';
import { ThemeMusicPanel } from './ThemeMusicPanel';
import { PlayerRail } from './PlayerRail';
import { RulesPage } from './RulesPage';
import { RankingsPage } from './RankingsPage';
import { ProfileHeader } from './ProfileHeader';
import { ProfileHistory } from './ProfileHistory';
import { ProfileStatistics } from './ProfileStatistics';
import { EventBanner, EventRibbon } from './EventBanner';
import { RoomVote } from './RoomVote';
import { AchievementCards, AchievementDetails } from './AchievementCards';
import { LiveAuction } from './LiveAuction';
import { DebtDecision } from './DebtDecision';
import { RoundResults } from './RoundResults';
import { GameLog } from './GameLog';
import { HudDice } from './HudDice';
import { HudActions } from './HudActions';
import { PurchaseChoice } from './PurchaseChoice';
import { PropertyDeed } from './PropertyDeed';
import { TilePopup } from './TilePopup';
import { Holdings } from './Holdings';
import { RailPanel } from './RailPanel';
import { Wallet } from './Wallet';
import { BankLoanOffer } from './BankLoanOffer';
import { FlightDesk } from './FlightDesk';
import { AirportFees } from './AirportFees';
import { CasinoDesk } from './CasinoDesk';
import { MarketQuote, MarketTicket } from './MarketViews';
import { TradeColumns, TradeTotals } from './TradeComposer';
import { TradeOfferReview } from './TradeOfferReview';
import { RoomJoin } from './RoomJoin';
import { RoomCreate } from './RoomCreate';
import { BoardTiles } from './BoardTiles';
import { ChatFeed } from './ChatFeed';
import { ThemeChoices } from './ThemeChoices';
import { SocialSurface } from './SocialSurface';
import { PlayerCard } from './PlayerCard';
import { AccountEntry } from './AccountEntry';
import { AccountRights, AccountRightsForm } from './AccountRights';
import { AccountEditField, ProfileAppearance, ProfileSwatches, ProfileDesignLibrary, ProfileFaceCanvas } from './ProfileSettings';

const roots = new WeakMap<HTMLElement, Root>();

function render(node: HTMLElement, child: ReactNode) {
  let existing = roots.get(node);
  if (!existing) {
    existing = createRoot(node);
    roots.set(node, existing);
    node.dataset.clientRenderer = 'react';
  }
  const root = existing;
  // The legacy room controller moves focus and measures layout immediately
  // after paint. Commit this seam synchronously until the controller moves.
  flushSync(() => root.render(child));
}

function release(node: HTMLElement) {
  roots.get(node)?.unmount();
  roots.delete(node);
}

export const clientRenderers: ClientRenderers = {
  pageHeader: (node, model) => render(node, <DesktopPageHeader {...model} />),
  gameRoomHeader: (node, model) => render(node, <GameRoomHeader {...model} />),
  gameTurnLabel: (node, model) => render(node, <GameTurnLabel {...model} />),
  desktopView: showDesktopView,
  cardReveal: (node, model) => render(node, <CardFace {...model} />),
  cardGallery: (node, model) => render(node, model.map((face, index) => <CardFace key={index} {...face} />)),
  voluntaryExit: (node, model) => {
    if (model) render(node, <VoluntaryExit {...model} />);
    else { release(node); delete node.dataset.clientRenderer; }
  },
  financingPanel: (node, model) => render(node, <FinancePanel key={model.revision} {...model} />),
  playerContractOffer: (node, model) => { if (model) render(node, <PlayerContractOffer {...model} />); else release(node); },
  sponsorship: (node, model) => render(node, <Sponsorship key={model.kind === 'funding' ? model.id : model.revision} {...model} />),
  chatFeed: (node, model) => render(node, <ChatFeed {...model} />),
  themeChoices: (node, model) => render(node, <ThemeChoices {...model} />),
  socialSurface: (node, model) => render(node, <SocialSurface key={model.revision} {...model} />),
  playerCard: (node, model) => render(node, <PlayerCard key={model.revision} {...model} />),
  accountEntry: (node, model) => { if (model) render(node, <AccountEntry {...model} />); else release(node); },
  accountRights: (node, model) => render(node, <AccountRights key={model.revision} {...model} />),
  accountRightsForm: (node, model) => render(node, <AccountRightsForm {...model} />),
  accountEditField: (node, model) => { if (model) render(node, <AccountEditField {...model} />); else release(node); },
  profileAppearance: (node, model) => render(node, <ProfileAppearance {...model} />),
  profileSwatches: (node, model) => render(node, <ProfileSwatches {...model} />),
  profileLibrary: (node, model) => render(node, <ProfileDesignLibrary key={model.revision} {...model} />),
  profileFaceCanvas: (node, model) => render(node, <ProfileFaceCanvas key={model.revision} {...model} />),
  roomsDirectory: (node, model) => render(node, <RoomsDirectory {...model} />),
  lobbySettings: (node, model) => render(node, <LobbySettings {...model} />),
  setupGrid: (node, model) => render(node, <SetupGrid {...model} />),
  setupActiveDesign: (node, model) => render(node, <SetupActiveDesign {...model} />),
  confirmDialog: (node, model) => render(node, <ConfirmDialog {...model} />),
  tradeDealDetail: (node, model) => render(node, <TradeDealDetail {...model} />),
  themeMusic: (node, model) => render(node, <ThemeMusicPanel {...model} />),
  players: (node, model) => render(node, <PlayerRail {...model} />),
  rulesBook: (node, model) => render(node, <RulesPage {...model} />),
  rankingsPage: (node, model) => render(node, <RankingsPage {...model} />),
  profileHeader: (node, model) => render(node, <ProfileHeader {...model} />),
  profileHistory: (node, model) => render(node, <ProfileHistory {...model} />),
  profileStatistics: (node, model) => render(node, <ProfileStatistics key={model.revision} {...model} />),
  eventBanner: (node, model) => render(node, <EventBanner {...model} />),
  eventRibbon: (node, model) => render(node, <EventRibbon {...model} />),
  roomVote: (node, model) => {
    if (model) render(node, <RoomVote {...model} />);
    else { release(node); delete node.dataset.clientRenderer; }
  },
  achievements: (node, model) => render(node, <AchievementCards {...model} />),
  achievementDetails: (node, model) => render(node, <AchievementDetails {...model} />),
  liveAuction: (node, model) => { if (model) render(node, <LiveAuction {...model} />); else release(node); },
  debtDecision: (node, model) => {
    if (model) render(node, <DebtDecision {...model} />);
    else { release(node); delete node.dataset.clientRenderer; }
  },
  roundResults: (node, model) => render(node, <RoundResults {...model} />),
  gameLog: (node, model) => render(node, <GameLog {...model} />),
  hudDice: (node, model) => render(node, <HudDice {...model} />),
  hudActions: (node, model) => render(node, <HudActions {...model} />),
  purchaseChoice: (node, model) => render(node, model ? <PurchaseChoice {...model} /> : null),
  propertyDeed: (node, model) => { if (model) render(node, <PropertyDeed {...model} />); else release(node); },
  tilePopup: (node, model) => render(node, <TilePopup key={model.revision} {...model} />),
  holdings: (node, model) => { if (model) render(node, <Holdings {...model} />); else release(node); },
  railPanel: (node, model) => { if (model) render(node, <RailPanel {...model} />); else release(node); },
  wallet: (node, model) => render(node, <Wallet {...model} />),
  bankLoanOffer: (node, model) => { if (model) render(node, <BankLoanOffer {...model} />); else release(node); },
  flightDesk: (node, model) => render(node, <FlightDesk {...model} />),
  airportFees: (node, model) => render(node, <AirportFees {...model} />),
  casinoDesk: (node, model) => render(node, <CasinoDesk key={model.revision} {...model} />),
  marketQuote: (node, model) => { if (model) render(node, <MarketQuote {...model} />); else release(node); },
  marketTicket: (node, model) => { if (model) render(node, <MarketTicket {...model} />); else release(node); },
  tradeColumns: (node, model) => { if (model) render(node, <TradeColumns {...model} />); else release(node); },
  tradeTotals: (node, model) => { if (model) render(node, <TradeTotals {...model} />); else release(node); },
  tradeOfferReview: (node, model) => { if (model) render(node, <TradeOfferReview {...model} />); else release(node); },
  roomJoin: (node, model) => render(node, <RoomJoin {...model} />),
  roomCreate: (node, model) => render(node, <RoomCreate {...model} />),
  boardTiles: (node, model) => render(node, <BoardTiles {...model} />),
};

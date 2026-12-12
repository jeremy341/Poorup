import type { BoardTile } from './boardTileView.js';

type Step = () => void;

const PREPARE_BASE = ['gameActions', 'homeNavigation', 'railBindings', 'playerRail'] as const;
const PREPARE_SERVICES = [
  'boardSound', 'hudSound', 'hudControls', 'surfaces', 'beforeUnloadGuard',
  'socialSurfaces', 'aboutUi', 'bindAbout', 'dealUi', 'accountIdentity', 'accountRights',
  'railEvents', 'bankLoanUi', 'bindBankLoan', 'walletUi', 'flightUi', 'marketUi', 'casinoUi',
  'tradeUi', 'auctionUi', 'popup', 'profileRender', 'gameModals', 'sponsorshipUi', 'deedDetail',
  'profileBindings', 'gameSave', 'roomsUi', 'lobbyUi', 'legacyRoomIngress', 'patrolSocket',
  'nightShift', 'resumeConnectedPatrol', 'themeUi', 'maintenanceUi', 'themeVisibility', 'themePreference', 'music',
] as const;

type PrepareName = (typeof PREPARE_BASE)[number] | (typeof PREPARE_SERVICES)[number];

interface EntryBindings {
  bindHomeNavigation: Step;
  bindRulesPage: Step;
  bindParlorSurfaces: Step;
  configureComputerProfile: Step;
  bindHomeEntry: Step;
  bindRoomsUi: Step;
  resumeGame: Step;
  toggleLogDrawer: Step;
  closeLogDrawer: Step;
  bindPanelMenu: Step;
  bindGameModalSurfaces: Step;
  bindDealUi: Step;
  bindWalletUi: Step;
  bindFlightUi: Step;
  bindMarketUi: Step;
  bindCasinoUi: Step;
  bindSponsorshipUi: Step;
  bindDeedDetail: Step;
  bindHomeMenu: Step;
  bindProfileUi: Step;
  bindAccountRights: Step;
  bindAudioControls: Step;
  retireShortcutPreference: Step;
  retryAudioAfterGesture: Step;
  syncPatrolAvailability: Step;
  parlorPatrolEnabled: boolean;
  hitHomeHelicopter: Step;
  startNightShift: Step;
  stopNightShift: Step;
  bindLobbyUi: Step;
  bindGameActions: Step;
  onChatFormSubmit(event: SubmitEvent): void;
  bindBoardLayout: Step;
  bindRail: Step;
  bindKeyboard: Step;
}

interface EntryDocument extends Pick<Document, 'documentElement' | 'querySelector'> {}
interface EntryWindow extends Pick<Window, 'addEventListener'> {}

interface TableApplication<Tile extends BoardTile> {
  readonly document: EntryDocument;
  readonly window: EntryWindow;
  readonly timing: { readonly diceShakeMs: number; readonly modalEnterMs: number; readonly modalExitMs: number };
  readonly prepare: Readonly<Record<PrepareName, Step>>;
  readonly binding: EntryBindings;
  readonly renderHome: Step;
  readonly getTheme: () => string;
  renderTheme(id: string, options: { readonly animate: false }): void;
  buildBoard(inspect: (tile: Tile, anchor: HTMLButtonElement) => void): void;
  inspectTile(tile: Tile, anchor: HTMLButtonElement): void;
  hydrateSprites: Step;
  startInitialPage: Step;
}

function bindEntryControls(document: EntryDocument, window: EntryWindow, binding: EntryBindings): void {
  const click = (selector: string, action: Step) => document.querySelector(selector)?.addEventListener('click', action);

  binding.bindHomeNavigation();
  binding.bindRulesPage();
  binding.bindParlorSurfaces();
  binding.configureComputerProfile();
  binding.bindHomeEntry();
  binding.bindRoomsUi();

  click('#resume-btn', () => binding.resumeGame());
  click('#log-toggle-btn', binding.toggleLogDrawer);
  click('#drawer-close', binding.closeLogDrawer);
  binding.bindPanelMenu();

  binding.bindGameModalSurfaces();
  binding.bindDealUi();
  binding.bindWalletUi();
  binding.bindFlightUi();
  binding.bindMarketUi();
  binding.bindCasinoUi();
  binding.bindSponsorshipUi();
  binding.bindDeedDetail();
  binding.bindHomeMenu();
  binding.bindProfileUi();
  binding.bindAccountRights();

  binding.bindAudioControls();
  binding.retireShortcutPreference();
  window.addEventListener('pointerdown', binding.retryAudioAfterGesture, { passive: true });
  window.addEventListener('keydown', binding.retryAudioAfterGesture);
  binding.syncPatrolAvailability();
  if (binding.parlorPatrolEnabled) {
    click('#home-helicopter', binding.hitHomeHelicopter);
    click('#home-night-shift-start', binding.startNightShift);
    click('#night-exit', binding.stopNightShift);
  }

  // Direct table operations belong to the negotiated renderer and must be
  // installed after the setup surface, then before global keyboard navigation.
  binding.bindLobbyUi();
  binding.bindGameActions();
  const chat = document.querySelector<HTMLFormElement>('#chat-form');
  if (!chat) throw new TypeError('Required table control missing: #chat-form');
  chat.addEventListener('submit', binding.onChatFormSubmit);
  binding.bindBoardLayout();
  binding.bindRail();
  binding.bindKeyboard();
}

/** Prepare the existing services, mount the board once, bind controls, and
 * then let the route owner render the initial page. No connection is opened
 * here, and the optional renderer loader must finish before this entry runs. */
export function startTableApplication<Tile extends BoardTile>(app: TableApplication<Tile>): void {
  for (const preparation of PREPARE_BASE) app.prepare[preparation]();
  const style = app.document.documentElement.style;
  style.setProperty('--dice-shake-cycle', `${app.timing.diceShakeMs}ms`);
  style.setProperty('--modal-enter-duration', `${app.timing.modalEnterMs}ms`);
  style.setProperty('--modal-exit-duration', `${app.timing.modalExitMs}ms`);
  for (const preparation of PREPARE_SERVICES) app.prepare[preparation]();

  app.renderHome();
  app.buildBoard(app.inspectTile);
  app.renderTheme(app.getTheme(), { animate: false });
  app.hydrateSprites();
  bindEntryControls(app.document, app.window, app.binding);
  app.startInitialPage();
}

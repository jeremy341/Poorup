// Generated from client-v2/src/gameplay; do not edit.
const PREPARE_BASE = ['gameActions', 'homeNavigation', 'railBindings', 'playerRail'];
const PREPARE_SERVICES = [
    'boardSound', 'hudSound', 'hudControls', 'surfaces', 'beforeUnloadGuard',
    'socialSurfaces', 'aboutUi', 'bindAbout', 'dealUi', 'accountIdentity', 'accountRights',
    'railEvents', 'bankLoanUi', 'bindBankLoan', 'walletUi', 'flightUi', 'marketUi', 'casinoUi',
    'tradeUi', 'auctionUi', 'popup', 'profileRender', 'gameModals', 'sponsorshipUi', 'deedDetail',
    'profileBindings', 'gameSave', 'roomsUi', 'lobbyUi', 'legacyRoomIngress', 'patrolSocket',
    'nightShift', 'resumeConnectedPatrol', 'themeUi', 'maintenanceUi', 'themeVisibility', 'themePreference', 'music',
];
function bindEntryControls(document, window, binding) {
    const click = (selector, action) => document.querySelector(selector)?.addEventListener('click', action);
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
    const chat = document.querySelector('#chat-form');
    if (!chat)
        throw new TypeError('Required table control missing: #chat-form');
    chat.addEventListener('submit', binding.onChatFormSubmit);
    binding.bindBoardLayout();
    binding.bindRail();
    binding.bindKeyboard();
}
/** Prepare the existing services, mount the board once, bind controls, and
 * then let the route owner render the initial page. No connection is opened
 * here, and the optional renderer loader must finish before this entry runs. */
export function startTableApplication(app) {
    for (const preparation of PREPARE_BASE)
        app.prepare[preparation]();
    const style = app.document.documentElement.style;
    style.setProperty('--dice-shake-cycle', `${app.timing.diceShakeMs}ms`);
    style.setProperty('--modal-enter-duration', `${app.timing.modalEnterMs}ms`);
    style.setProperty('--modal-exit-duration', `${app.timing.modalExitMs}ms`);
    for (const preparation of PREPARE_SERVICES)
        app.prepare[preparation]();
    app.renderHome();
    app.buildBoard(app.inspectTile);
    app.renderTheme(app.getTheme(), { animate: false });
    app.hydrateSprites();
    bindEntryControls(app.document, app.window, app.binding);
    app.startInitialPage();
}

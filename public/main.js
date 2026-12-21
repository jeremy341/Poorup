// Generated from client-entry/main.ts. Run npm run build:typed-clients.
// Browser composition for both the React and original renderers.
// Domain behavior stays in the shared features; this owns when and how they connect.
import { $, esc } from "./clientDom.js";
import { hasClientRenderer, renderClientSlot } from "./clientRenderer.js";
import { hydrateSprites } from "./clientSprites.js";
import { state, syncLocalAppearance, } from "./clientState.js";
import { buildBoard, renderBoardState, placePieces, startPieceWalk, cancelPieceWalk, configureBoardSound, } from "./clientBoardRender.js";
import { renderHud, configureHudControls, configureHudSound, dismissTurnCoach } from "./clientHudRender.js";
import { showDiceRollTotal } from "./clientDiceRollEffect.js";
import { announceSystemLine } from "./clientAnnouncer.js";
import { DICE_SHAKE_CYCLE_MS } from "./gamePresentationTiming.js";
import { CONNECTION_COPY, renderConnectionStatus, renderTopNav, } from "./clientTopNavRender.js";
import { renderRightRail } from "./clientRailRender.js";
import { bindBankLoanUi, configureBankLoanUi, openBankLoanOffer } from "./clientBankLoanUi.js";
import { bindFlightUi, closeFlightDesk, configureFlightUi, openFlightDesk, renderFlightDeskIfOpen, } from "./clientFlightUi.js";
import { bindWalletUi, closeWalletModal, configureWalletUi, openWalletModal, renderWalletModalIfOpen, } from "./clientWalletUi.js";
import { bindMarketUi, closeMarketDesk, configureMarketUi, openMarketDesk, renderMarketDeskIfOpen, } from "./clientMarketUi.js";
import { bindCasinoUi, closeCasinoDesk, configureCasinoUi, openCasinoDesk, renderCasinoDeskIfOpen, } from "./clientCasinoUi.js";
import { bindPanelMenu, closePanelMenu, isPanelMenuOpen, renderPanelMenu, } from "./clientPanelMenu.js";
import { renderGlobalEvent } from "./clientGlobalEventRender.js";
import { configureSurfaces, syncSurfaceA11y, openSurface, closeSurface, openConfirmModal, setSurfaceReturnFocus, bindBeforeUnloadGuard, hideSurfaceResolved, MODAL_EXIT_MS, } from "./clientSurfaces.js";
import { toggleLogDrawerFromButton, closeLogDrawer, isLogDrawerOpen, renderLogDrawer, } from "./clientLogDrawer.js";
import { renderBoardFeed } from "./clientBoardFeed.js";
import { renderChatDock } from "./clientChatDock.js";
import { bindHomeMenu, closeHeaderMenus } from "./clientHomeMenu.js";
import { bindKeyboard } from "./clientKeyboard.js";
import { retireShortcutPreference } from "./clientShortcutPrefs.js";
import { configureRailEvents } from "./clientRailEvents.js";
import { configureProfileRender, renderAccountPanel } from "./clientProfileRender.js";
import { applyPatrolState, configureNightShift, handlePatrolDisconnect, nightShiftState, startNightShift, stopNightShift, } from "./clientNightShift.js";
import { PARLOR_PATROL_ENABLED, syncParlorPatrolAvailability } from "./clientParlorPatrolFlag.js";
import { announceSocialNotification, configureSocialSurfaces, parlorNotice, openRulesSurface, renderSocialSurface, } from "./clientSocialSurfaces.js";
import { configureAccountIdentity, renderAchievements, closeAchievementModal, unlockAchievement, openAccountModal, closeAccountModal, } from "./clientAccountIdentity.js";
import { configurePopup, closePopup, onTileClick as browserInspectTile, } from "./clientPopupUi.js";
import { configureTradeUi, openFinancingModal, openFinancingNegotiation, openFinancingContract, closeFinancingModal, openTradeModal, openTradeNegotiation, closeTradeModal, } from "./clientTradeUi.js";
import { bindParlorSurfaces, syncRoomVoteKickUi } from "./clientParlorBindings.js";
import { configureComputerProfile, openComputerProfile } from "./clientComputerProfile.js";
import { showComputerProfile } from "./clientProfileBindings.js";
import { friendlyActionError } from "./clientActionErrorCopy.js";
import { createPresenceMonitor as browserPresenceMonitor } from "./clientPlayerPresence.js";
import { createInactivityUi as browserInactivityUi } from "./clientInactivityUi.js";
import { createRoomPresenceLifecycle } from "./typed-client/gameplay/roomPresence.js";
import { createTableRender } from "./typed-client/gameplay/tableRender.js";
import { createTableInput } from "./typed-client/gameplay/tableInput.js";
import { startTableApplication } from "./typed-client/gameplay/applicationEntry.js";
import { createTableSettingsBridge } from "./typed-client/gameplay/tableSettingsBridge.js";
import { createActionFeedback } from "./typed-client/gameplay/actionFeedback.js";
import { createTableCommunication } from "./typed-client/gameplay/tableCommunication.js";
import { createTableSnapshotHost } from "./typed-client/gameplay/tableSnapshotHost.js";
import { createTableFeaturePorts } from "./typed-client/gameplay/tableFeaturePorts.js";
import { bindDealUi, closeDealDetails, configureDealUi, openDealDetails, renderDealDetailsIfOpen, } from "./clientDealUi.js";
import { renderPatrolHud, startHomeClock, stopHomeClock, playPatrolHitSound, stopHomeHelicopter, scheduleHomeHelicopter, hitHomeHelicopter, } from "./clientHomeAmbient.js";
import { configureAuctionUi, renderAuction, startAuctionTimer, stopAuctionTimer, } from "./clientAuctionUi.js";
import { bindHomeEntry } from "./clientHomeEntryBindings.js";
import { bindAudioControls, syncAudioButtons } from "./clientAudioControls.js";
import { copyRoomCode } from "./clientRoomShare.js";
import { configureThemeUi as configureBrowserThemeUi, initThemePreference, bindThemeVisibility } from "./clientTheme.js";
import { renderTheme } from "./clientThemeRender.js";
import { createMusicPlayer } from "./clientMusicPlayer.js";
import { applyMaintenanceState, configureMaintenanceUi } from "./clientMaintenance.js";
import { initAnalytics } from "./clientAnalytics.js";
import { initAdminAiProvider } from "./clientAdminAiProvider.js";
import { configureAccountRights, bindAccountRights } from "./clientAccountRights.js";
import { setDocumentMeta } from "./clientDocumentMeta.js";
import { configureAboutUi, bindAboutUi, openAboutSurface, syncAboutNavigation } from "./clientAboutUi.js";
import { bindRoomsUi, closeRoomsModal, configureRoomsUi, openRoomsModal, refreshHomeDirectory, renderHomeSignals, renderHome, syncGlobalNavigation, } from "./clientRoomsUi.js";
import { configureSocketListeners, reconcileSignedOutState } from "./clientSocketListeners.js";
import { roomIngress } from "./clientRoomProjection.js";
import { syncLog } from "./clientStateSync.js";
import { renderChatFeed } from "./clientChatView.js";
import { bindGameModalSurfaces, closeCardGallery, closeChoiceModalAsPass, configureGameModals, openCardReveal, openCardPreviewFromUrl, openBankruptcyModal, refreshDebtDecision, presentPurchaseChoice, renderInlineChoice, openOfferModal, closeOfferWithoutResponse, closeOfferIfWithdrawn, showGameOver, } from "./clientGameModalsUi.js";
import { bindSponsorshipUi, closeSponsorshipModal, configureSponsorshipUi, requestSponsorship, } from "./clientSponsorshipUi.js";
import { bindDeedDetail, openDeedDetail, closeDeedDetail, configureDeedDetail, renderDeedDetail, } from "./clientDeedDetailUi.js";
import { addComputerPlayer, removeComputerPlayer, bindLobbyUi, configureLobbyUi, enterParlor, reconcileParlorEntrySnapshot, goHome, leaveRoomForHome, renderLobbyRail, renderSetup, } from "./clientLobbyUi.js";
import { bindProfileUi, closeProfileEditor, configureProfileBindings, } from "./clientProfileBindings.js";
import { clearSave, configureGameSave, handleRestoreSessionResponse, loadSavedGame, resumeGame, refreshRoomSession, saveGame, } from "./clientGameSave.js";
import { playSound, resumeSuspendedAudioContext } from "./clientSfx.js";
import { configureSocketAdapter, emitServer, reconnectAccountSocket, retryPatrolAfterAuthReady, socket, } from "./clientSocketAdapter.js";
import { configureGameActions, buyTile as browserBuyTile, primaryTurnAction, startGame, startRound, } from "./clientGameActions.js";
import { configureHomeNavigation, bindHomeNavigation, bindRulesPage, onHomeTabClick, openPlayNow, onTopSurfaceClick, } from "./clientHomeNavigation.js";
import { configureRailBindings, bindRail, openSurfaceFromUrl } from "./clientRailBindings.js";
import { configurePlayerRail, renderPlayers } from "./clientPlayerRail.js";
import { createViewRouter, showDesktopView, startInitialPage } from "./typed-client/desktop/pages.js";
const onTileClick = browserInspectTile;
const buyTile = browserBuyTile;
// The detail card permits legacy display terms, while this callback uses the
// authoritative trade object (the wire supplies numeric deed indexes).
const openTradeFromDeal = (trade, trigger) => openTradeNegotiation(trade, trigger);
// These old module URLs re-export the original checked implementations.
const createPresenceMonitor = browserPresenceMonitor;
const createInactivityUi = browserInactivityUi;
// The JS default no-op does not declare the theme argument it receives.
const configureThemeUi = configureBrowserThemeUi;
let musicController = null;
const MODAL_ENTER_MS = 200;
const { announceActionStatus, captureActionStatusNode, reportChatError, emitWithChatError } = createActionFeedback(document, {
    friendlyActionError, emit: emitServer,
});
const { say, addActivityNotice, recordActivity, record, createRequestId, setConnectionStatus, renderChat, bindChatScroll, onChatFormSubmit, } = createTableCommunication(state, {
    document, connectionCopy: CONNECTION_COPY, escape: esc, renderChatFeed, renderChatDock,
    renderConnectionStatus, renderHomeSignals, refreshHomeDirectory, announceSystemLine,
    syncLog, captureActionStatusNode, reportChatError, emit: emitServer,
});
configureSocketAdapter({ setConnectionStatus });
const { bindGameActions, bindBoardLayout, hudControls } = createTableInput(state, {
    document, window, hasHudRenderer: () => hasClientRenderer("hudActions"),
    leaveRoomForHome, copyRoomCode, openWallet: anchor => openWalletModal("account", anchor),
    startGame, dismissTurnCoach, addComputerPlayer, primaryTurnAction, openFlightDesk, placePieces,
    captureActionStatusNode, reportChatError, emitWithChatError, emitVote: emitServer, renderGlobalEvent,
    warnGlobalEvent: message => parlorNotice("GLOBAL EVENT", message, "warning"),
});
// Connect the shared table paint and presence orchestration to the existing
// feature renderers. They still own their own DOM, requests, and state.
const { currentServerTime, syncRoomPresenceUi } = createRoomPresenceLifecycle(state, {
    emit: (event, payload) => emitServer(event, payload),
    monitor: createPresenceMonitor,
    inactivity: () => createInactivityUi({ listHost: hasClientRenderer("players") ? null : document.querySelector("#player-list") }),
    syncVoteKick: syncRoomVoteKickUi,
});
const renderAll = createTableRender(state, {
    playSound,
    reportError(label, error) {
        console.error(`Poorup render step failed: ${label}`, error);
        const announcer = $("#error-announcer");
        if (announcer)
            announcer.textContent = `${label} is temporarily unavailable.`;
    },
    renderTopNav, renderPlayers, syncRoomPresenceUi, renderChat, isLogDrawerOpen, renderLogDrawer,
    renderBoardFeed, renderBoardState, placePieces, renderGlobalEvent, renderHud, renderInlineChoice,
    renderRightRail, renderWalletModalIfOpen, renderFlightDeskIfOpen, renderMarketDeskIfOpen,
    renderCasinoDeskIfOpen, renderPanelMenu, renderSetup, renderLobbyRail, renderDeedDetail,
    saveGame, syncSurfaceA11y,
});
syncLocalAppearance();
const updateServerSetting = createTableSettingsBridge(state, {
    emit: emitServer,
    notice: message => parlorNotice("TABLE SETTINGS", message, "error"),
    renderLobbyRail,
});
const serverSyncHost = createTableSnapshotHost({
    document, players: () => state.players, nextFrame: callback => requestAnimationFrame(callback),
    setConnectionStatus, showView, renderAll, startPieceWalk, openBankruptcyModal, showGameOver,
    renderAuction, openSurface, startAuctionTimer, closeSurface, stopAuctionTimer,
    hideSurfaceResolved, refreshDebtDecision, closeOfferIfWithdrawn, placePieces,
    rebuildBoard: () => buildBoard(onTileClick), playSound, showDiceRollTotal,
    announceSocialNotification, cancelPieceWalk,
});
function renderAccountSocialSurfaces() {
    renderSocialSurface("#social-page-content");
    renderSocialSurface("#social-card");
}
configureSocketListeners(socket, {
    setConnectionStatus,
    emitServer,
    notice: parlorNotice,
    handleRestoreSessionResponse,
    reconcileParlorEntrySnapshot,
    say,
    renderChat,
    renderAll,
    addActivityNotice,
    openChoiceModal: presentPurchaseChoice,
    openCardReveal,
    openOfferModal,
    renderDealDetailsIfOpen,
    openDealDetails,
    applyMaintenanceState,
    syncAudioButtons,
    syncHomeMusic,
    renderSocialSurfaces: renderAccountSocialSurfaces,
    closePlayerSurface: () => closeSurface("#player-modal"),
    reconnectSocket: reconnectAccountSocket,
    serverSyncHost,
});
const { refreshEconomySnapshot, getBankLoanOffer, openHoldings, openTradeForDebt, openFinancingForDebt } = createTableFeaturePorts(state, {
    emit: emitServer, renderRightRail, openTradeModal, openFinancingModal, notice: parlorNotice,
});
function ensureMusicController() {
    if (musicController)
        return musicController;
    if (globalThis.__poorupThemeMusicController) {
        musicController = globalThis.__poorupThemeMusicController;
        return musicController;
    }
    const root = document.querySelector("[data-music-runtime]");
    if (!root)
        return null;
    musicController = createMusicPlayer({
        audioA: root.querySelector('audio[data-music-audio="a"]'),
        audioB: root.querySelector('audio[data-music-audio="b"]'),
        getThemeId: () => state.themeId,
        announce: message => {
            const status = root.querySelector("[data-music-status]");
            const globalStatus = $("#music-status");
            if (status && status.textContent !== message)
                status.textContent = message;
            if (globalStatus && globalStatus.textContent !== message)
                globalStatus.textContent = message;
        },
    });
    globalThis.__poorupThemeMusicController = musicController;
    return musicController;
}
function setMusicEnabled(enabled, { userGesture = false } = {}) {
    const controller = ensureMusicController();
    if (!controller)
        return;
    if (!enabled) {
        controller.stop?.();
        return;
    }
    if (userGesture || state.music)
        controller.resetToThemeTrack?.();
}
function syncHomeMusic({ force = false, userGesture = false } = {}) {
    const controller = ensureMusicController();
    if (controller) {
        if (!state.music)
            setMusicEnabled(false);
        else if (force || userGesture)
            setMusicEnabled(true, { userGesture });
        return;
    }
    // The dock controller is canonical; no single-track fallback.
}
function retryThemeTrackAfterGesture() {
    const snapshot = ensureMusicController()?.snapshot?.();
    if (!snapshot)
        return;
    if (snapshot.status === "playing")
        return;
    syncHomeMusic({ userGesture: true });
}
function retryAudioAfterGesture() {
    resumeSuspendedAudioContext();
    if (!state.music)
        return;
    retryThemeTrackAfterGesture();
}
// The hidden theme runtime owns playback and status announcements.
// ROUTING + EVENTS
const routeView = createViewRouter({
    clearProfileSubject: () => { state.profileSubject = null; },
    closeHeaderMenus,
    isNightShiftActive: () => nightShiftState.active,
    stopNightShift,
    closePanelMenu,
    paintView: view => {
        if (!renderClientSlot("desktopView", document.body, view))
            showDesktopView(document.body, view);
    },
    syncGlobalNavigation,
    syncAboutNavigation,
    setViewMeta: view => setDocumentMeta({ view, roomCode: state.roomCode }),
    scrollToTop: () => window.scrollTo(0, 0),
    syncSurfaceA11y,
    startHomeClock,
    scheduleHomeHelicopter,
    stopHomeClock,
    stopHomeHelicopter,
    syncHomeMusic,
    syncRoomPresenceUi,
});
function showView(name) {
    return routeView(name);
}
function homeProfileEditTarget() {
    return typeof state.appearance === "string" ? state.appearance : null;
}
// Home/rules click routing lives in clientHomeNavigation.js.
bindChatScroll();
// Rail tab/deep-link bindings live in clientRailBindings.js.
// Platform and feature adapters. The typed application orders preparation,
// board/audio mounting, input binding, and the first route for both renderers.
startTableApplication({
    document, window,
    timing: { diceShakeMs: DICE_SHAKE_CYCLE_MS, modalEnterMs: MODAL_ENTER_MS, modalExitMs: MODAL_EXIT_MS },
    prepare: {
        gameActions: () => configureGameActions({
            emitServer, emitWithChatError, createRequestId, announceActionStatus, captureActionStatusNode,
            reportChatError, renderHud, renderAll, serverSyncHost,
        }),
        homeNavigation: () => configureHomeNavigation({ showView, homeProfileEditTarget }),
        railBindings: () => configureRailBindings({ refreshEconomySnapshot }),
        playerRail: () => configurePlayerRail({ currentServerTime }),
        boardSound: () => configureBoardSound(playSound),
        hudSound: () => configureHudSound(playSound),
        hudControls: () => configureHudControls(hudControls),
        surfaces: () => configureSurfaces({ notice: parlorNotice }),
        beforeUnloadGuard: bindBeforeUnloadGuard,
        socialSurfaces: () => configureSocialSurfaces({ emitServer, showView }),
        aboutUi: () => configureAboutUi({ showView, openHomeTab: onHomeTabClick, openTopSurface: onTopSurfaceClick, openPlayNow }),
        bindAbout: bindAboutUi,
        dealUi: () => configureDealUi({ emitServer, say, captureActionStatusNode, announceActionStatus, renderChat, renderRightRail, openTradeNegotiation: openTradeFromDeal, openFinancingNegotiation, openConfirmModal }),
        accountIdentity: () => configureAccountIdentity({
            emitServer, say, notice: parlorNotice, announceActionStatus, syncAudioButtons, syncHomeMusic,
            renderSocialSurfaces: renderAccountSocialSurfaces,
            closePlayerSurface: () => closeSurface("#player-modal"),
            reconnectSocket: reconnectAccountSocket, reconcileSignedOutState,
        }),
        accountRights: () => configureAccountRights({ state, emitServer, announce: say, refresh: renderAccountPanel, setSurfaceReturnFocus }),
        railEvents: () => configureRailEvents({ emitServer, captureActionStatusNode, announceActionStatus, renderRightRail, createRequestId, buyTile, openTradeModal, openFinancingModal, openFinancingContract, openDealDetails, openWalletModal, openMarketDesk, openCasinoDesk, openBankLoanOffer, refreshEconomySnapshot, leaveRoomForHome }),
        bankLoanUi: () => configureBankLoanUi({ getOffer: getBankLoanOffer, openSurface, closeSurface, emitServer, createRequestId, announceActionStatus, captureActionStatusNode, refreshEconomySnapshot }),
        bindBankLoan: bindBankLoanUi,
        walletUi: () => configureWalletUi({ emitServer, renderRightRail, renderHud, createRequestId, refreshWalletSnapshot: refreshRoomSession, notice: (message) => parlorNotice("WALLET", message) }),
        flightUi: () => configureFlightUi({ emitServer, renderAll, notice: (message) => parlorNotice("FLIGHTS", message) }),
        marketUi: () => configureMarketUi({ emitServer, renderRightRail, createRequestId, say, captureActionStatusNode, announceActionStatus, renderChat }),
        casinoUi: () => configureCasinoUi({ emitServer, renderRightRail, createRequestId, say, captureActionStatusNode, announceActionStatus, renderChat, playSound, refreshEconomySnapshot }),
        tradeUi: () => configureTradeUi({ emitServer, say, recordActivity, captureActionStatusNode, announceActionStatus, renderChat, record, createRequestId, renderRightRail }),
        auctionUi: () => configureAuctionUi({ emitServer, say, captureActionStatusNode, announceActionStatus, renderChat }),
        popup: () => configurePopup({ buyTile, record, openDeedDetail }),
        profileRender: () => configureProfileRender({ renderAchievements, loadSavedGame, renderHomeSignals }),
        gameModals: () => configureGameModals({
            emitServer, say, recordActivity, captureActionStatusNode, announceActionStatus, renderChat, renderAll, buyTile,
            openHoldings, openTradeForDebt, openFinancingForDebt,
            openSponsorshipRequest: requestSponsorship, openTradeNegotiation, startGame,
        }),
        sponsorshipUi: () => configureSponsorshipUi({ emitServer, say, recordActivity, captureActionStatusNode, announceActionStatus, renderChat }),
        deedDetail: () => configureDeedDetail({ emitServer, say, captureActionStatusNode, announceActionStatus, renderAll }),
        profileBindings: () => configureProfileBindings({ showView, emitServer, notice: (message, severity) => parlorNotice("PROFILE", message, severity) }),
        gameSave: () => configureGameSave({ emitServer, setConnectionStatus, showView, renderAll }),
        roomsUi: () => configureRoomsUi({ emitServer, say, captureActionStatusNode, announceActionStatus, renderChat, enterParlor, createRequestId }),
        lobbyUi: () => configureLobbyUi({
            emitServer, updateServerSetting, startRound, showView, renderAll, say, captureActionStatusNode,
            announceActionStatus, renderChat, clearSave, renderPlayers, rebuildBoard: () => buildBoard(onTileClick),
            closeRoomsModal, goHome, openConfirmModal, openRoomsModal, createRequestId,
        }),
        legacyRoomIngress: () => roomIngress.bindLegacyEntry(socket, reconcileParlorEntrySnapshot),
        patrolSocket: () => {
            socket?.on("patrol-state", applyPatrolState);
            socket?.on("disconnect", handlePatrolDisconnect);
            socket?.on("connect", retryPatrolAfterAuthReady);
        },
        nightShift: () => configureNightShift({
            emitServer, parlorNotice, unlockAchievement, playPatrolHitSound, renderPatrolHud, startHomeClock,
            stopHomeClock, stopHomeHelicopter, scheduleHomeHelicopter, retryPendingSettlement: retryPatrolAfterAuthReady,
        }),
        resumeConnectedPatrol: () => { if (socket?.connected)
            retryPatrolAfterAuthReady(); },
        themeUi: () => configureThemeUi({ applyTheme: renderTheme, onThemeChange: (themeId) => ensureMusicController()?.setTheme(themeId, { play: state.music }) }),
        // Operator identity is read at the existing Socket.IO handshake.
        maintenanceUi: () => configureMaintenanceUi({
            emitServer,
            reconnectSocket: () => { if (!socket)
                return; socket.disconnect(); socket.connect(); },
            openAdminSignIn: trigger => openAccountModal("login", trigger),
        }),
        themeVisibility: bindThemeVisibility,
        themePreference: initThemePreference,
        music: ensureMusicController,
    },
    binding: {
        bindHomeNavigation, bindRulesPage,
        bindParlorSurfaces: () => bindParlorSurfaces({ emitServer, leaveRoomForHome, removeComputerPlayer, openComputerProfile }),
        configureComputerProfile: () => configureComputerProfile({ emit: emitServer, showProfile: showComputerProfile, notice: (message) => parlorNotice("COMPUTER", message, "error") }),
        bindHomeEntry: () => bindHomeEntry({ enterParlor }),
        bindRoomsUi, resumeGame, toggleLogDrawer: toggleLogDrawerFromButton, closeLogDrawer, bindPanelMenu,
        bindGameModalSurfaces, bindDealUi, bindWalletUi, bindFlightUi, bindMarketUi, bindCasinoUi,
        bindSponsorshipUi, bindDeedDetail, bindHomeMenu, bindProfileUi, bindAccountRights,
        bindAudioControls: () => bindAudioControls({ playSound, syncHomeMusic, musicController, setMusicEnabled }),
        retireShortcutPreference, retryAudioAfterGesture, syncPatrolAvailability: syncParlorPatrolAvailability,
        parlorPatrolEnabled: PARLOR_PATROL_ENABLED, hitHomeHelicopter, startNightShift, stopNightShift,
        bindLobbyUi, bindGameActions, onChatFormSubmit, bindBoardLayout, bindRail,
        bindKeyboard: () => bindKeyboard({
            startNightShift, stopNightShift, isNightShiftActive: () => nightShiftState.active, goHome,
            closeAccountModal, closeAchievementModal, closeFinancingModal,
            closeWalletModal, closeFlightDesk, closeMarketDesk, closeCasinoDesk, closePanelMenu, isPanelMenuOpen,
            closeSponsorshipModal, closeCardGallery, closeChoiceModalAsPass, closeRoomsModal, closeProfileEditor,
            closeOfferWithoutResponse, closeDeedDetail, closeTradeModal, closeDealDetails, closePopup,
        }),
    },
    renderHome,
    buildBoard, inspectTile: onTileClick,
    getTheme: () => state.themeId, renderTheme, hydrateSprites,
    startInitialPage: () => startInitialPage({
        location, setDocumentMeta, renderAll, initAnalytics, initAdminAiProvider,
        openAboutSurface, openRulesSurface, showView, openCardPreviewFromUrl, openSurfaceFromUrl,
    }),
});

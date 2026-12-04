// Browser composition for the existing lobby entry, setup and settings
// controllers. State, server authority and the renderer stay in their owners.
import { createLobbyEntryController } from "./lobbyEntry.js";
import { createLobbySettingsController } from "./lobbySettings.js";
function noop() { }
export function createLobbyUi({ escape, hasClientRenderer, renderClientSlot, hasSavedActiveDesign, syncLocalAppearance, applyProfileToHomeUI, renderAccountPanel, renderProfileLibrary, bindSetupControls, accountAppearancePayload, saveFaceToAccount, warn, ...entryDependencies }) {
    const { state, getDocument, saveActiveDesignId, renderSetup, focusSurface } = entryDependencies;
    let host = {
        emitServer: noop,
        updateServerSetting: noop,
        startRound: noop,
        showView: noop,
        renderAll: noop,
        clearSave: noop,
        renderPlayers: noop,
        closeRoomsModal: noop,
        rebuildBoard: noop,
        goHome: noop,
        openConfirmModal: noop,
        createRequestId: () => "",
        captureActionStatusNode: () => null,
        announceActionStatus: noop,
    };
    const lobbySettings = createLobbySettingsController({
        state, getDocument, escape, hasClientRenderer, renderClientSlot,
        updateServerSetting: (...args) => host.updateServerSetting(...args),
    });
    const { renderLobbyRail, bindLobbySettingsControls, addComputerPlayer, removeComputerPlayer } = lobbySettings;
    function configureLobbyUi(hooks) {
        host = { ...host, ...hooks };
    }
    function updateAccountViews() {
        applyProfileToHomeUI();
        renderAccountPanel();
        renderProfileLibrary();
    }
    // A signed-in player's chosen face lives on the account so every browser
    // they sign in on shows it. A one-table override does not persist it.
    function syncAppearanceToAccount(choice) {
        if (!state.account)
            return;
        void saveFaceToAccount(accountAppearancePayload(choice)).then(result => {
            if (result.success === false && !result.skipped)
                warn("Could not save your face to the account:", result.error);
        });
    }
    function setActiveAppearance(choice) {
        state.appearance = choice;
        state.tableAppearanceOverride = null;
        saveActiveDesignId(choice);
        syncLocalAppearance();
        updateAccountViews();
        syncAppearanceToAccount(choice);
    }
    function refreshTableAppearance() {
        syncLocalAppearance();
        host.renderPlayers();
        renderSetup();
        renderLobbyRail();
        syncServerAppearance();
    }
    function setTableAppearanceOverride(choice) {
        state.tableAppearanceOverride = choice === state.appearance ? null : choice;
        refreshTableAppearance();
    }
    function clearTableAppearanceOverride() {
        state.tableAppearanceOverride = null;
        refreshTableAppearance();
    }
    const entry = createLobbyEntryController({
        ...entryDependencies,
        host: () => host,
        renderLobbyRail,
        hasSavedActiveDesign: () => hasSavedActiveDesign(state.profiles),
    });
    const { enterLobby, syncServerAppearance, bindTableEntryActions, reconcileParlorEntrySnapshot, enterParlor, goHome, leaveRoomForHome, } = entry;
    function bindLobbyUi() {
        bindSetupControls({
            setTableAppearanceOverride,
            clearTableAppearanceOverride,
            saveActiveDesignId,
            updateAccountViews,
            renderLobbyRail,
            syncServerAppearance,
            focusSurface,
            enterLobby,
            goHome: () => host.goHome(),
        });
        bindTableEntryActions();
        bindLobbySettingsControls();
    }
    return {
        addComputerPlayer, removeComputerPlayer, configureLobbyUi, reconcileParlorEntrySnapshot,
        enterParlor, goHome, leaveRoomForHome, bindLobbyUi, renderLobbyRail, setActiveAppearance,
    };
}

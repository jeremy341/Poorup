// Browser composition for the existing lobby entry, setup and settings
// controllers. State, server authority and the renderer stay in their owners.
import { createLobbyEntryController } from "./lobbyEntry.js";
import { createLobbySettingsController } from "./lobbySettings.js";
import { readinessView } from "./lobbyReadiness.js";
import type { createAccountAppearance } from "./accountAppearance.js";
import type { createLobbySetup, AppearanceChoice } from "./lobbySetup.js";

type EntryBindings = Parameters<typeof createLobbyEntryController>[0];
type EntryHost = ReturnType<EntryBindings["host"]>;
type SettingsBindings = Parameters<typeof createLobbySettingsController>[0];
type SettingCallback = Parameters<EntryHost["updateServerSetting"]>[2];
type SettingValue = Parameters<EntryHost["updateServerSetting"]>[1];
type SetupControls = ReturnType<typeof createLobbySetup>["bindSetupControls"];
type FaceOperations = Pick<ReturnType<typeof createAccountAppearance>, "accountAppearancePayload" | "saveFaceToAccount">;
type SavedProfileKey = { readonly id: string };

type BrowserLobbyState = Omit<EntryBindings["state"], "appearance"> & SettingsBindings["state"] & {
  appearance: AppearanceChoice;
  readonly profiles: readonly SavedProfileKey[];
  readonly account?: unknown;
};

type BrowserLobbyHost = Omit<EntryHost, "updateServerSetting"> & {
  updateServerSetting(key: string, value: SettingValue, onResult?: SettingCallback): void;
  renderPlayers(): void;
  goHome(): void;
};
type BrowserLobbyDependencies = Omit<EntryBindings, "state" | "host" | "renderLobbyRail" | "hasSavedActiveDesign"> &
  Pick<SettingsBindings, "escape" | "hasClientRenderer" | "renderClientSlot"> & FaceOperations & {
    readonly state: BrowserLobbyState;
    hasSavedActiveDesign(profiles: readonly SavedProfileKey[]): boolean;
    syncLocalAppearance(): void;
    applyProfileToHomeUI(): void;
    renderAccountPanel(): void;
    renderProfileLibrary(): void;
    bindSetupControls: SetupControls;
    warn(message: string, detail: string): void;
  };

function noop() {}

export function createLobbyUi({
  escape, hasClientRenderer, renderClientSlot, hasSavedActiveDesign, syncLocalAppearance,
  applyProfileToHomeUI, renderAccountPanel, renderProfileLibrary, bindSetupControls,
  accountAppearancePayload, saveFaceToAccount, warn, ...entryDependencies
}: BrowserLobbyDependencies) {
  const { state, getDocument, saveActiveDesignId, renderSetup, focusSurface } = entryDependencies;
  let host: BrowserLobbyHost = {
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

  function configureLobbyUi(hooks: Partial<BrowserLobbyHost>) {
    host = { ...host, ...hooks };
  }

  function updateAccountViews() {
    applyProfileToHomeUI();
    renderAccountPanel();
    renderProfileLibrary();
  }

  // A signed-in player's chosen face lives on the account so every browser
  // they sign in on shows it. A one-table override does not persist it.
  function syncAppearanceToAccount(choice: AppearanceChoice) {
    if (!state.account) return;
    void saveFaceToAccount(accountAppearancePayload(choice)).then(result => {
      if (result.success === false && !result.skipped) warn("Could not save your face to the account:", result.error);
    });
  }

  function setActiveAppearance(choice: AppearanceChoice) {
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

  function setTableAppearanceOverride(choice: AppearanceChoice) {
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
  const {
    enterLobby, syncServerAppearance, bindTableEntryActions,
    reconcileParlorEntrySnapshot, enterParlor, goHome, leaveRoomForHome,
  } = entry;

  let pendingReadyRequest: symbol | null = null;
  function toggleLobbyReady() {
    const view = readinessView(state.players, state);
    if (!view.isGuest || pendingReadyRequest) return;
    const button = getDocument().querySelector("#lobby-ready-btn");
    const request = Symbol();
    pendingReadyRequest = request;
    button?.setAttribute("aria-disabled", "true");
    function settle() {
      if (pendingReadyRequest !== request) return;
      pendingReadyRequest = null;
      button?.removeAttribute("aria-disabled");
      renderLobbyRail();
    }
    const fallback = setTimeout(settle, 5000);
    host.emitServer("set-ready", { ready: !view.mine }, response => {
      clearTimeout(fallback);
      if (pendingReadyRequest !== request) return;
      if (response?.success === false) {
        entryDependencies.parlorNotice("READY", response.error || "Your ready state could not be changed.", "warning");
      }
      settle();
    });
  }

  function bindLobbyUi() {
    getDocument().querySelector("#lobby-ready-btn")?.addEventListener("click", toggleLobbyReady);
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

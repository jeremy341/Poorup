// Shared by the original and React desktop clients. This controller owns
// entry attempts and their ACK/snapshot races; the server still assigns seats.
import { chooseQuickTableRoom, roomEntryAckFromSnapshot, sendRoomEntryWithRetries } from "./lobbyWire.js";
import type { RoomEntryAck, RoomEntryAttempt, RoomEntryEvent, RoomEntryPayload, RoomSnapshot, TimerId } from "./lobbyWire.js";
import type { AppearanceChoice } from "./lobbySetup.js";
import type { RoomVisibility } from "./rooms.js";

type Step = () => void;
type SettingValue = boolean | number | string | undefined;
type TableSettings = Record<string, SettingValue> & { bots: number };
type SeatPreview = { readonly bot?: boolean };
type FaceGrid = readonly (readonly (number | string | null)[])[];
type AppearanceMeta = { readonly baseName: string; readonly color: string; readonly avatarGrid?: FaceGrid | null };
type RoomMeta = Pick<RoomEntryPayload, "roomName" | "visibility" | "roomCode" | "boardVariant">;
type RoomEntryTarget = string | { readonly roomCode?: unknown; readonly roomId?: unknown } | null;
type Reply = RoomEntryAck | null | undefined;
type Ack = (reply: Reply) => void;
type DirectoryReply = { readonly success?: boolean; readonly error?: string; readonly rooms?: unknown } | null | undefined;
interface SettingReply { readonly success?: boolean; readonly error?: string }
interface JoinViewUpdate {
  readonly pending?: boolean;
  readonly buttonText?: string;
  readonly error?: string;
  readonly invalidCode?: boolean;
  readonly code?: string;
}
interface LobbyState {
  readonly clientId: string;
  readonly alias: string;
  readonly appearance: AppearanceChoice;
  readonly settings: TableSettings;
  pendingRoomSettings: Record<string, SettingValue> | null;
  pendingRoomMeta: RoomMeta | null;
  phase: string;
  roomEntryPending: boolean;
  roomEntryRequestId: string;
  roomPlayerId: string | null;
  hostId: string | null;
  roomVisibility: RoomVisibility;
  suppressRoomUpdates: boolean;
  roomCode: string;
  boardVariant: string;
  ruleset: unknown;
  tableAppearanceOverride: AppearanceChoice | null;
  setupTab: "preset" | "custom";
  players: readonly SeatPreview[];
  owners: Record<number, string>;
  houses: Record<number, number>;
  pool: number;
  turnIndex: number;
  dice: [number, number];
  rolling: boolean;
  busy: boolean;
  pendingAction: unknown;
  turnStage: string;
  highlight: number | null;
  selectedTile: number | null;
  tradeWith: string | null;
  profileDraft: unknown;
  botStatus: unknown;
  economySnapshotStatus: string;
  globalEventVotePending: boolean;
  pendingBuyTile: number | null;
  auction: unknown;
  mortgaged: Record<number, boolean>;
  offers: readonly unknown[];
  deedDetail: number | null;
  jail: Record<string, number>;
  card: unknown;
  gameOver: unknown;
  messages: readonly unknown[];
  log: string[];
  quickJoin: boolean;
}
interface LobbyTransport {
  (event: "set-ready", payload: { ready: boolean }, callback: Ack): void;
  (event: RoomEntryEvent | "set-player-appearance", payload: RoomEntryPayload, callback: Ack): void;
  (event: "list-rooms", payload: Readonly<Record<string, never>>, callback: (reply: DirectoryReply) => void): void;
  (event: "leave-room", payload: Readonly<Record<string, never>>, callback: Step): void;
}
interface LobbyEntryHost {
  emitServer: LobbyTransport;
  updateServerSetting(key: string, value: SettingValue, onResult: (result?: SettingReply | null) => void): void;
  startRound(onResult: Ack): void;
  showView(view: "home" | "game"): void;
  renderAll: Step;
  rebuildBoard?: Step;
  clearSave: Step;
  closeRoomsModal: Step;
  openRoomsModal?(panel: "join"): void;
  openConfirmModal(options: { readonly title: string; readonly message: string; readonly confirmLabel: string; readonly onConfirm: Step }): void;
  createRequestId?(event: "create-room"): string;
  captureActionStatusNode(source: Element | null): HTMLElement | null;
  announceActionStatus(message: string, node: HTMLElement | null): void;
}
interface LobbyEntryBindings {
  readonly state: LobbyState;
  host(): LobbyEntryHost;
  getDocument(): Document;
  activeAppearance(): AppearanceChoice;
  getAppearanceMeta(choice: AppearanceChoice): AppearanceMeta;
  buildPlayers(choice: AppearanceChoice, alias: string): readonly SeatPreview[];
  setBoardVariant(variant: "standard-40"): void;
  hasSavedActiveDesign(): boolean;
  saveActiveDesignId(choice: AppearanceChoice): void;
  updateRoomJoinView(patch: JoinViewUpdate): boolean;
  closeAllSurfaces: Step;
  stopAuctionTimer: Step;
  placePieces: Step;
  renderTopNav: Step;
  renderSetup: Step;
  renderLobbyRail: Step;
  requireGuestAlias(): boolean;
  focusSurface(selector: string, focusSelector: string): void;
  parlorNotice(title: string, text: string, severity?: "warning"): void;
  schedule?(run: Step, delayMs: number): TimerId;
  cancel?(timer: TimerId): void;
  nextFrame?(callback: Step): void;
  randomBytes?(bytes: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer>;
}
interface SoloAutoStart {
  readonly roomCode: string;
  settled: boolean;
  fired: boolean;
}

const QUICK_TABLE_MAX_RETRIES = 2;
const QUICK_TABLE_DIRECTORY_TIMEOUT_MS = 5000;

export function createLobbyEntryController(bindings: LobbyEntryBindings) {
  const {
    state, host: getHost, activeAppearance, getAppearanceMeta, buildPlayers, setBoardVariant, saveActiveDesignId,
    updateRoomJoinView, closeAllSurfaces, stopAuctionTimer, placePieces, renderTopNav, renderSetup,
    renderLobbyRail, requireGuestAlias, focusSurface, parlorNotice,
  } = bindings;
  const $ = <T extends HTMLElement = HTMLElement>(selector: string) => bindings.getDocument().querySelector<T>(selector);
  const schedule = bindings.schedule ?? setTimeout;
  const cancel = bindings.cancel ?? clearTimeout;
  const nextFrame = bindings.nextFrame ?? (callback => requestAnimationFrame(callback));
  const randomBytes: NonNullable<LobbyEntryBindings["randomBytes"]> = bindings.randomBytes ?? (bytes => {
    crypto.getRandomValues(bytes);
    return bytes;
  });
  let quickTableFlow = false;
  let quickTableRetryCount = 0;
  let quickTableRequestId = 0;
  let quickTableDirectoryTimer: TimerId | null = null;
  let activeRoomEntryAttempt: RoomEntryAttempt | null = null;
  let activeRoomEntryStatusNode: HTMLElement | null = null;
  let pendingJoinRoomCode = "";
  // Solo "Play vs computer" auto-start. soloEntryIntent marks the entry playVsComputer is about to
  // make; soloAutoStart then tracks that one table (settled = bots staged, fired = start emitted).
  let soloEntryIntent = false;
  let soloEntry = false;
  let soloAutoStart: SoloAutoStart | null = null;

  function reconcileParlorEntrySnapshot(snapshot: RoomSnapshot | null | undefined): boolean {
    if (!state.roomEntryPending) return false;
    if (state.suppressRoomUpdates) return false;
    const ack = roomEntryAckFromSnapshot(snapshot, state.clientId);
    if (!ack) return false;
    if (!entryAckMatchesPendingRoom(ack)) return false;
    activeRoomEntryAttempt?.cancel();
    activeRoomEntryAttempt = null;
    applyParlorEntryAck(ack);
    return true;
  }

  // A stale snapshot from the room just left still lists this clientId, so a
  // fallback ack must prove it belongs to the room being entered: a code entry
  // matches its room code, and a codeless entry (public or directory join) only
  // accepts a codeless public snapshot, never a leaked private one.
  function entryAckMatchesPendingRoom(ack: RoomEntryAck): boolean {
    const entryCode = String(state.roomCode || "").trim().toUpperCase();
    const ackCode = String(ack.roomCode || "").trim().toUpperCase();
    if (entryCode || ackCode) return entryCode === ackCode;
    return ack.visibility === "public" && state.roomVisibility === "public";
  }

  function syncServerAppearance(): void {
    const host = getHost();
    const statusNode = host.captureActionStatusNode(bindings.getDocument().activeElement);
    const meta = getAppearanceMeta(activeAppearance());
    host.emitServer("set-player-appearance", {
      nickname: state.alias.trim() || meta.baseName,
      color: meta.color,
      avatarGrid: meta.avatarGrid || null,
    }, (response) => {
      if (response?.success === false) {
        const host = getHost();
        host.announceActionStatus(response.error || "Appearance could not be updated.", statusNode);
      }
    });
  }

  function entryRoomVisibility(requestedCode: string): RoomVisibility {
    if (state.pendingRoomMeta?.visibility) return state.pendingRoomMeta.visibility;
    return requestedCode ? "private" : "public";
  }

  function resetTableForEntry(requestedCode: string, requestId = ""): void {
    state.suppressRoomUpdates = false;
    state.roomEntryPending = true;
    state.roomEntryRequestId = requestId;
    state.roomPlayerId = null;
    state.hostId = null;
    state.roomCode = requestedCode;
    state.roomVisibility = entryRoomVisibility(requestedCode);
    state.boardVariant = "standard-40";
    state.ruleset = null;
    setBoardVariant("standard-40");
    getHost().rebuildBoard?.();
    state.phase = appearanceStepSkipped() ? "lobby" : "setup";
    state.tableAppearanceOverride = null;
    state.setupTab = typeof state.appearance === "string" ? "custom" : "preset";
    // Start setup and lobby from a clean board. Otherwise a finished game's deeds,
    // houses and tokens stay visible behind the overlay after going home and rejoining.
    // Show only server-acknowledged seats. buildPlayers adds demo CPU seats for the
    // home preview, so keep just the human until startGame creates bots.
    state.players = buildPlayers(activeAppearance(), state.alias).slice(0, 1);
    state.owners = {};
    state.houses = {};
    state.pool = 0;
    state.turnIndex = 0;
    state.dice = [3, 5];
    state.rolling = false;
    state.busy = false;
    state.pendingAction = null;
    state.turnStage = "roll";
    state.highlight = null;
    state.selectedTile = null;
    state.tradeWith = null;
    state.profileDraft = null;
    state.botStatus = null;
    state.economySnapshotStatus = "unknown";
    state.globalEventVotePending = false;
    state.pendingBuyTile = null;
    state.auction = null;
    state.mortgaged = {};
    state.offers = [];
    state.deedDetail = null;
    stopAuctionTimer();
    getHost().clearSave();
    closeAllSurfaces();
    state.log = ["ACTIVE DESIGN READY. ENTER THE PARLOR."];
    getHost().showView("game");
    getHost().renderAll();
    focusSurface("#setup-wrap", "#setup-start-btn");
    nextFrame(placePieces);
  }

  function clearQuickTableDirectoryTimer(): void {
    if (quickTableDirectoryTimer !== null) cancel(quickTableDirectoryTimer);
    quickTableDirectoryTimer = null;
  }

  function quickTableFallbackCreate(): void {
    clearQuickTableDirectoryTimer();
    state.quickJoin = true;
    state.pendingRoomMeta = {
      roomName: "QUICK TABLE",
      visibility: "public",
      boardVariant: "standard-40"
    };
    state.pendingRoomSettings = { vacationPool: false, trading: true, auction: true };
    parlorNotice("QUICK PLAY", "NO OPEN TABLES. HOSTING A NEW PUBLIC TABLE WITH CLASSIC RULES.");
    enterParlor(undefined, { viaQuickTable: true });
  }

  function quickTableDirectoryAck(response: DirectoryReply, requestId: number): void {
    if (!quickTableFlow || requestId !== quickTableRequestId) return;
    clearQuickTableDirectoryTimer();
    if (response?.success === false) {
      quickTableFallbackCreate();
      return;
    }
    const candidate = chooseQuickTableRoom(response?.rooms)[0];
    if (candidate) {
      parlorNotice("QUICK PLAY", "OPEN TABLE FOUND. JOINING NOW.");
      enterParlor({ roomId: candidate.roomId }, { viaQuickTable: true });
      return;
    }
    quickTableFallbackCreate();
  }

  function requestQuickTableDirectory(): void {
    const requestId = ++quickTableRequestId;
    clearQuickTableDirectoryTimer();
    quickTableDirectoryTimer = schedule(() => {
      quickTableDirectoryAck({ success: false, error: "Directory request timed out." }, requestId);
    }, QUICK_TABLE_DIRECTORY_TIMEOUT_MS);
    getHost().emitServer("list-rooms", {}, response => quickTableDirectoryAck(response, requestId));
  }

  function quickTableJoinCanRetry(response: RoomEntryAck): boolean {
    if (!quickTableFlow || quickTableRetryCount >= QUICK_TABLE_MAX_RETRIES) return false;
    return ["Room is full.", "Room not found.", "Game is already in progress."]
      .includes(String(response?.error || ""));
  }

  function retryQuickTableJoin(response: RoomEntryAck): void {
    quickTableRetryCount += 1;
    state.roomEntryPending = false;
    state.roomEntryRequestId = "";
    state.roomPlayerId = null;
    state.hostId = null;
    state.phase = "home";
    state.pendingRoomMeta = null;
    state.pendingRoomSettings = null;
    state.quickJoin = true;
    clearQuickTableDirectoryTimer();
    getHost().showView("home");
    getHost().renderAll();
    parlorNotice("QUICK PLAY", `${response.error} Looking for another open table…`, "warning");
    requestQuickTableDirectory();
  }

  function parlorEntryPayload({
    event, requestedCode, meta, requestedRoomId = "", requestId = "",
  }: {
    event: RoomEntryEvent;
    requestedCode: string;
    meta: AppearanceMeta;
    requestedRoomId?: string;
    requestId?: string;
  }): RoomEntryPayload {
    return {
      roomCode: requestedCode || undefined,
      roomId: requestedRoomId || undefined,
      nickname: state.alias.trim() || meta.baseName,
      color: meta.color,
      avatarGrid: meta.avatarGrid || null,
      ...(event === "create-room" && requestId ? { requestId } : {}),
      ...parlorPendingRoomMeta(event),
    };
  }

  function parlorPendingRoomMeta(event: RoomEntryEvent): RoomMeta {
    if (event !== "create-room") return {};
    return state.pendingRoomMeta || {};
  }

  function rejectParlorEntry(response: RoomEntryAck): void {
    const host = getHost();
    host.announceActionStatus(response.error || "Room could not be entered.", activeRoomEntryStatusNode);
    const modal = $("#rooms-modal");
    const joinPanel = $("#rooms-panel-join");
    const joinOpen = Boolean(modal && !modal.classList.contains("is-hidden") && joinPanel && !joinPanel.classList.contains("is-hidden"));
    // Surface the server's reason next to the join form and return focus to the
    // code field. When the entry closed the modal (resetTableForEntry runs
    // closeAllSurfaces), the still-open branch below reopens it with the
    // code the user typed.
    if (joinOpen) {
      const error = response?.error || "ROOM NOT FOUND.";
      if (!updateRoomJoinView({ error, invalidCode: true })) {
        const joinError = $("#join-form-error");
        if (joinError) joinError.textContent = error;
        $("#room-join")?.setAttribute("aria-invalid", "true");
      }
      $("#room-join")?.focus({ preventScroll: true });
    }
    activeRoomEntryStatusNode = null;
    state.roomEntryPending = false;
    state.roomEntryRequestId = "";
    state.roomPlayerId = null;
    state.hostId = null;
    state.phase = "home";
    state.pendingRoomMeta = null;
    state.pendingRoomSettings = null;
    state.quickJoin = false;
    quickTableFlow = false;
    quickTableRetryCount = 0;
    soloEntry = false;
    soloAutoStart = null;
    clearQuickTableDirectoryTimer();
    activeRoomEntryAttempt?.cancel();
    activeRoomEntryAttempt = null;
    getHost().showView("home");
    getHost().renderAll();
    const reopenJoinCode = pendingJoinRoomCode;
    pendingJoinRoomCode = "";
    setJoinSubmitPending(false);
    if (!joinOpen && reopenJoinCode) {
      // A join holds the requested code until the entry settles: a failure puts
      // the join panel back instead of dropping the user on the home view with
      // the code and name lost. Quick-table joins carry no code, so they keep
      // their own notice-and-retry path.
      getHost().openRoomsModal?.("join");
      const error = response?.error || "ROOM NOT FOUND.";
      if (!updateRoomJoinView({ error, code: reopenJoinCode, invalidCode: true })) {
        const joinError = $("#join-form-error");
        if (joinError) joinError.textContent = error;
        const codeInput = $<HTMLInputElement>("#room-join");
        if (codeInput) {
          codeInput.value = reopenJoinCode;
          codeInput.setAttribute("aria-invalid", "true");
        }
      }
    }
  }

  function applyParlorEntryAck(response: Reply): void {
    quickTableFlow = false;
    quickTableRetryCount = 0;
    clearQuickTableDirectoryTimer();
    pendingJoinRoomCode = "";
    setJoinSubmitPending(false);
    state.roomEntryPending = false;
    state.roomEntryRequestId = "";
    applyCreatedEntryIdentity(response);
    applyEntryVisibility(response);
    state.phase = appearanceStepSkipped() ? "lobby" : "setup";
    getHost().renderAll();
    renderTopNav();
    renderSetup();
    renderLobbyRail();
    syncServerAppearance();
    const solo = soloEntry;
    soloEntry = false;
    soloAutoStart = solo ? { roomCode: state.roomCode, settled: false, fired: false } : null;
    applyPendingRoomSettings(solo ? onSoloSettingsSettled : null);
    state.pendingRoomMeta = null;
    if (state.phase === "lobby") nextFrame(placePieces);
  }

  // Sends the staged table settings; onSettled(ok) runs once every one has been acknowledged.
  function applyPendingRoomSettings(onSettled: ((accepted: boolean) => void) | null = null): void {
    if (!state.pendingRoomSettings) return;
    const entries = Object.entries(state.pendingRoomSettings);
    state.pendingRoomSettings = null;
    let waiting = entries.length;
    let allAccepted = true;
    const acknowledge = (result?: SettingReply | null) => {
      if (result?.success === false) allAccepted = false;
      waiting -= 1;
      if (waiting === 0) onSettled?.(allAccepted);
    };
    entries.forEach(([key, value]) => getHost().updateServerSetting(key, value, acknowledge));
  }

  function onSoloSettingsSettled(accepted: boolean): void {
    if (!soloAutoStart || soloAutoStart.roomCode !== state.roomCode) return;
    if (!accepted) {
      soloAutoStart = null;
      parlorNotice("COMPUTER TABLE", "The computer seat could not be staged. Check the table settings, then start the round.", "warning");
      return;
    }
    soloAutoStart.settled = true;
    trySoloAutoStart();
  }

  // Starts the round through the lobby button's start-game event, once, for the solo table this
  // client just created. It waits out the appearance picker (phase "setup") and gives up if another
  // human has taken a seat; a refusal leaves the lobby and its Start Round button in place.
  function trySoloAutoStart(): void {
    const auto = soloAutoStart;
    if (!auto || !auto.settled || auto.fired) return;
    if (state.phase !== "lobby" || state.roomCode !== auto.roomCode) return;
    if (state.players.some((player, index) => index > 0 && !player.bot)) {
      soloAutoStart = null;
      return;
    }
    if (!(Number(state.settings.bots) > 0)) {
      soloAutoStart = null;
      return;
    }
    auto.fired = true;
    getHost().startRound((response) => {
      if (soloAutoStart !== auto) return;
      soloAutoStart = null;
      if (response?.success === false) {
        parlorNotice("COMPUTER TABLE", `${response.error || "The round did not start."} Press Start Round when you are ready.`, "warning");
      }
    });
  }

  function onParlorEntryResponse(response: Reply, event: RoomEntryEvent): void {
    if (response?.success === false) {
      if (event === "join-room" && quickTableJoinCanRetry(response)) {
        retryQuickTableJoin(response);
        return;
      }
      rejectParlorEntry(response);
      return;
    }
    applyParlorEntryAck(response);
  }

  // Solo entry: a table with one computer player. The host still starts the round.
  // The table is private (defaults in the CTA tooltip), so it generates its own
  // six-character invite code: public solo tables let strangers wander in.
  function playVsComputer(): void {
    if (!requireGuestAlias()) return;
    if (quickTableFlow || state.roomEntryPending) return;
    state.quickJoin = false;
    state.pendingRoomMeta = { roomName: "COMPUTER TABLE", visibility: "private", roomCode: generateRoomInviteCode(), boardVariant: "standard-40" };
    state.pendingRoomSettings = { vacationPool: false, trading: true, auction: true, bots: 1 };
    soloEntryIntent = true;
    try {
      enterParlor();
    } finally {
      soloEntryIntent = false;
    }
  }

  function generateRoomInviteCode(): string {
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const bytes = randomBytes(new Uint8Array(6));
    return Array.from(bytes, byte => alphabet.charAt(byte % alphabet.length)).join("");
  }

  function enterParlor(code?: RoomEntryTarget, options: { readonly viaQuickTable?: boolean } = {}): void {
    if (!requireGuestAlias()) return;
    // A quick-table run drives its own enter calls via retryQuickTableJoin; any
    // other entry started mid-flow would hijack the seat, so only the flow's own
    // continuation may pass the guard.
    if (state.roomEntryPending || (quickTableFlow && !options.viaQuickTable)) return;
    // Every other entry path (create, join, rooms list, quick table) clears the solo marker.
    soloEntry = soloEntryIntent;
    soloAutoStart = null;
    activeRoomEntryStatusNode = getHost().captureActionStatusNode(bindings.getDocument().activeElement);
    const { requestedCode, requestedRoomId } = normalizeEntryDescriptor(code);
    const meta = getAppearanceMeta(activeAppearance());
    const event = entryEvent(requestedCode, requestedRoomId);
    const requestId = entryRequestId(event);
    pendingJoinRoomCode = event === "join-room" && requestedCode ? requestedCode : "";
    setJoinSubmitPending(event === "join-room");
    resetTableForEntry(requestedCode, requestId);
    const payload = parlorEntryPayload({ event, requestedCode, meta, requestedRoomId, requestId });
    activeRoomEntryAttempt?.cancel();
    activeRoomEntryAttempt = sendRoomEntryWithRetries({
      emit: getHost().emitServer,
      event,
      payload,
      schedule,
      cancel,
      onResponse(response) {
        activeRoomEntryAttempt = null;
        onParlorEntryResponse(response, event);
      },
      onTimeout() {
        activeRoomEntryAttempt = null;
        const timeoutResponse = { success: false, error: "Room entry timed out. Try again." };
        // One slow ack must not abort a quick table that still has retries: it
        // goes back to the directory like any recoverable join error.
        if (quickTableFlow && quickTableRetryCount < QUICK_TABLE_MAX_RETRIES) {
          retryQuickTableJoin(timeoutResponse);
          return;
        }
        rejectParlorEntry(timeoutResponse);
      },
    });
  }

  // Visual clamp for the join form's own submit: roomEntryPending already
  // blocks a second entry, the button must also say so while an ack is owed.
  function setJoinSubmitPending(pending: boolean): void {
    const buttonText = pending ? "CONNECTING…" : "JOIN ROOM";
    if (updateRoomJoinView({ pending, buttonText })) return;
    const submit = $<HTMLButtonElement>("#join-room-submit");
    if (!submit) return;
    submit.disabled = pending;
    const label = submit.querySelector(".cta-text");
    if (label) label.textContent = buttonText;
  }

  function enterLobby(): void {
    // called from the setup overlay "Enter Parlor" button
    if (!requireGuestAlias()) return;
    if (state.roomEntryPending) return;
    // Confirming a look saves it as the active design, so later tables skip this step.
    if (!bindings.hasSavedActiveDesign()) saveActiveDesignId(state.appearance);
    syncServerAppearance();
    state.phase = "lobby";
    getHost().renderAll();
    nextFrame(placePieces);
    trySoloAutoStart();
  }

  function goHome(): void {
    // Release the seat on the server so the room can GC and peers stop
    // counting a home-screen player as online.
    if (state.phase !== "home") getHost().emitServer("leave-room", {}, () => {});
    stopAuctionTimer();
    state.busy = false;
    state.rolling = false;
    state.pendingAction = null;
    state.turnStage = "roll";
    state.selectedTile = null;
    state.highlight = null;
    state.tradeWith = null;
    state.profileDraft = null;
    state.pendingBuyTile = null;
    state.auction = null;
    state.offers = [];
    state.deedDetail = null;
    state.jail = {};
    state.card = null;
    state.gameOver = null;
    state.botStatus = null;
    state.economySnapshotStatus = "unknown";
    state.globalEventVotePending = false;
    // Home must not keep the previous room's transcript or activity
    // log. Rejoining a room re-seeds both from the server's next snapshot, so
    // emptying here never leaves stale content behind.
    state.messages = [];
    state.log = [];
    state.phase = "home";
    soloEntry = false;
    soloAutoStart = null;
    state.roomEntryPending = false;
    state.roomEntryRequestId = "";
    activeRoomEntryAttempt?.cancel();
    activeRoomEntryAttempt = null;
    state.roomPlayerId = null;
    state.hostId = null;
    state.roomVisibility = "private";
    state.suppressRoomUpdates = true;
    closeAllSurfaces();
    $("#log-drawer")?.classList.remove("is-open");
    getHost().closeRoomsModal();
    $("#right-rail-game")?.classList.remove("is-hidden");
    $("#right-rail-lobby")?.classList.add("is-hidden");
    getHost().showView("home");
  }

  // One door back to the homescreen. goHome() releases the room
  // seat; a raw showView("home") from a page/rail handler would leave the
  // seat (and the room's stale transcript) behind when the user is mid-room.
  function leaveRoomForHome(): void {
    if (state.phase === "playing") {
      getHost().openConfirmModal({
        title: "Leave active round?",
        message: "Leaving now releases your seat and forfeits this round. Your current assets will stay on the table.",
        confirmLabel: "LEAVE ROUND",
        onConfirm: () => goHome(),
      });
      return;
    }
    // Lobby seats are live too: a misclick must not silently release the room.
    if (inRoomSession()) {
      getHost().openConfirmModal({
        title: "Leave this room?",
        message: "Leaving releases your seat; the room may be garbage-collected without you.",
        confirmLabel: "LEAVE ROOM",
        onConfirm: () => goHome(),
      });
      return;
    }
    getHost().showView("home");
  }

  function entryEvent(requestedCode: string, requestedRoomId: string): RoomEntryEvent {
    return requestedCode || requestedRoomId ? "join-room" : "create-room";
  }

  function entryRequestId(event: RoomEntryEvent): string {
    return event === "create-room" ? String(getHost().createRequestId?.("create-room") || "") : "";
  }

  function normalizeEntryDescriptor(code: RoomEntryTarget | undefined) {
    const descriptor = code && typeof code === "object" ? code : { roomCode: code, roomId: undefined };
    return {
      requestedCode: String(descriptor.roomCode || "").trim().toUpperCase(),
      requestedRoomId: String(descriptor.roomId || "").trim().slice(0, 120),
    };
  }

  function applyCreatedEntryIdentity(response: Reply): void {
    if (!response?.created) return;
    if (response.hostId) state.hostId = response.hostId;
    if (response.playerId) state.roomPlayerId = response.playerId;
  }

  function applyEntryVisibility(response: Reply): void {
    if (response && Object.prototype.hasOwnProperty.call(response, "roomCode")) state.roomCode = response.roomCode || "";
    if (response?.visibility) state.roomVisibility = response.visibility === "public" ? "public" : "private";
  }

  function inRoomSession(): boolean {
    return ["setup", "lobby", "playing"].includes(state.phase);
  }

  // Joining a table skips the appearance step once a design is saved. The lobby seat card
  // then carries the same choice and reopens the chooser on request.
  function appearanceStepSkipped(): boolean {
    return bindings.hasSavedActiveDesign();
  }

  function bindTableEntryActions(): void {
    // Quick Play prefers an existing open public room and hosts a new public
    // Standard-40 room only when no compatible seat is available. The join is
    // checked by the authoritative server, with two bounded retries for rooms
    // that fill between list-rooms and join-room.
    $("#play-vs-computer-btn")?.addEventListener("click", playVsComputer);
    $("#quick-play-btn")?.addEventListener("click", () => {
      if (!requireGuestAlias()) return;
      if (quickTableFlow || state.roomEntryPending) return;
      quickTableFlow = true;
      quickTableRetryCount = 0;
      state.quickJoin = true;
      state.settings.vacationPool = false;
      state.settings.trading = true;
      state.settings.auction = true;
      requestQuickTableDirectory();
    });
  }

  return { reconcileParlorEntrySnapshot, enterParlor, enterLobby, goHome, leaveRoomForHome, syncServerAppearance, bindTableEntryActions };
}

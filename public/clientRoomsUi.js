// ROOMS UI: the browse/create/join rooms modal, the public table directory and the home screen.
// lobbyState owns the rooms-modal mutables (importers mutate its properties, never rebind it).
// emitServer, say, renderChat and enterParlor are injected by the entry module.
import { updateDesktopNavigation, updateDesktopHomeTab } from './clientDesktopShell.js';
import { $, esc, setText } from "./clientDom.js";
import { hasClientRenderer, renderClientSlot } from "./clientRenderer.js";
import { paintReactJoinPanel } from "./clientRoomJoinView.js";
import { state } from "./clientState.js";
import { hydrateSprites, spriteHTML } from "./clientSprites.js";
import { paintSkyline } from "./clientBoardRender.js";
import { getTheme } from "./clientThemeData.js";
import { renderConnectionStatus } from "./clientTopNavRender.js";
import { applyProfileToHomeUI, renderAccountPanel, requireGuestAlias } from "./clientProfileRender.js";
import { closeSurface, openSurface } from "./clientSurfaces.js";
import { parlorNotice } from "./clientSocialSurfaces.js";
import { renderHomeLocalTime, renderPatrolHud } from "./clientHomeAmbient.js";

export const lobbyState = {
  roomsDirectory: [],
  roomsLoading: false,
  roomsDirectoryLoaded: false,
  roomsDirectoryFetchedAt: 0,
  roomsDirectoryRequestId: 0,
  roomsDirectoryTimeout: null,
  roomsFilter: "all",
  roomsQuery: "",
  roomModalTab: "browse", // "browse" | "create" | "join"
  createRoomSettings: {
    name: "",
    visibility: "public", // "public" | "private"
    code: "",
  },
};

let host = { emitServer: noop, say: noop, renderChat: noop, enterParlor: noop, captureActionStatusNode: () => null, announceActionStatus: noop };
let roomsDirectoryStatusNode = null;
let roomsResultsTimer = null;

function noop() {}

export function configureRoomsUi(hooks) {
  host = { ...host, ...hooks };
}

function roomStateColor(stateName) {
  if (stateName === "live") return "#35a653";
  if (stateName === "full") return "#d9a62f";
  return "#3a382a";
}

// The search matches a table's name (and a private table's code), ignoring case.
function roomMatchesQuery(room, query) {
  if (!query) return true;
  return `${room.name || ""} ${room.visibility === "private" ? room.code || "" : ""}`.toLowerCase().includes(query);
}

function filteredRooms() {
  const query = String(lobbyState.roomsQuery || "").trim().toLowerCase();
  let rooms = lobbyState.roomsDirectory;
  if (lobbyState.roomsFilter === "open") rooms = rooms.filter((r) => r.seats < r.cap);
  else if (lobbyState.roomsFilter === "live") rooms = rooms.filter((r) => r.state === "live");
  return query ? rooms.filter((room) => roomMatchesQuery(room, query)) : rooms;
}

function roomRowHTML(r) {
  const full = r.seats >= r.cap;
  const isPrivate = r.visibility === "private";
  const visLabel = isPrivate ? "PRIVATE" : "PUBLIC · DIRECT JOIN";
  return `<div class="room-row">
    <div class="room-main">
      <div class="room-top">
        ${isPrivate ? `<span class="t-label f12 room-code">${esc(r.code)}</span>` : `<span class="t-label f12 room-code room-code-public">OPEN TABLE</span>`}
        <span class="t-label f13 room-name">${esc(r.name)}</span>
        <span class="t-micro g400" style="margin-left:4px">${visLabel}</span>
        <span class="room-meta-item room-state-tag"><span class="st-dot" style="background:${esc(roomStateColor(r.state))}"></span><span class="t-micro ink-3">${esc(r.state)}</span></span>
      </div>
      <div class="room-meta">
        <span class="t-micro ink-3 room-meta-item">SEATS ${esc(r.seats)}/${esc(r.cap)}</span>
        <span class="t-micro ink-3 room-meta-item">BANK ${esc(r.bank)}</span>
        <span class="t-micro g400 room-meta-item">${esc(String(r.boardVariant || "standard-40").toUpperCase())}</span>
        ${Array.isArray(r.addOns) && r.addOns.length ? `<span class="t-micro ink-3 room-meta-item">${esc(r.addOns.join(" · "))}</span>` : ""}
        <span class="t-micro g-muted room-meta-item">${esc(r.note)}</span>
      </div>
    </div>
    <div class="room-actions">
      <button class="btn-dark" ${isPrivate ? 'data-join="' + esc(r.code) + '"' : 'data-join-id="' + esc(r.roomId || "") + '"'} ${full ? "disabled" : ""}>
        <span class="t-label f11">${full ? "FULL" : "JOIN"}</span>
      </button>
      ${isPrivate ? `<button class="btn-dark" data-copy="${esc(r.code)}" title="Copy code"><span class="t-label f11">COPY</span></button>` : ""}
    </div>
  </div>`;
}

function roomsResultsStatus() {
  const list = $("#rooms-list");
  if (!list) return null;
  let status = $("#rooms-results-status");
  if (!status) {
    status = document.createElement("p");
    status.id = "rooms-results-status";
    status.className = "sr-only";
    status.setAttribute("role", "status");
    status.setAttribute("aria-atomic", "true");
    list.before(status);
  }
  return status;
}

function announceRoomsResults(delay = 0) {
  clearTimeout(roomsResultsTimer);
  roomsResultsTimer = setTimeout(() => {
    roomsResultsTimer = null;
    if (lobbyState.roomsLoading || lobbyState.roomModalTab !== "browse" || $("#rooms-modal")?.classList.contains("is-hidden")) return;
    const status = roomsResultsStatus();
    if (!status) return;
    const count = filteredRooms().length;
    const message = count === 0 ? "No public tables match." : `${count} public ${count === 1 ? "table" : "tables"} shown.`;
    if (status.textContent !== message) status.textContent = message;
  }, delay);
}

function renderRoomsList() {
  const list = $("#rooms-list");
  if (!list) return;
  const rooms = filteredRooms();
  roomsResultsStatus();
  const query = String(lobbyState.roomsQuery || "").trim();
  if (!renderClientSlot("roomsDirectory", list, {
    rooms: rooms.map(room => ({
      roomId: String(room.roomId || ""),
      code: String(room.code),
      visibility: room.visibility === "private" ? "private" : "public",
      name: String(room.name),
      seats: room.seats,
      cap: room.cap,
      bank: String(room.bank),
      boardVariant: String(room.boardVariant || "standard-40"),
      addOns: Array.isArray(room.addOns) ? room.addOns.map(String) : [],
      note: String(room.note),
      state: String(room.state),
    })),
    query,
    loading: lobbyState.roomsLoading,
    onJoin: room => joinListedRoom(room.visibility === "private" ? room.code : "", room.roomId),
    onEmptyAction: switchRoomModalTab,
  })) {
    list.innerHTML = lobbyState.roomsLoading
      ? `<div class="rooms-empty t-body">CHECKING PUBLIC TABLES…</div>`
      : rooms.length
      ? rooms.map(roomRowHTML).join("")
      : `<div class="rooms-empty t-body">${String(lobbyState.roomsQuery || "").trim() ? `NO TABLES MATCH "${esc(String(lobbyState.roomsQuery).trim().toUpperCase())}".` : `NO PUBLIC TABLES RIGHT NOW. HOST ONE OR ENTER A CODE.`}<div class="rooms-empty-actions"><button class="btn-dark" type="button" data-rooms-empty-action="create"><span class="t-label f12">HOST A TABLE</span></button><button class="btn-dark" type="button" data-rooms-empty-action="join"><span class="t-label f12">ENTER A CODE</span></button></div></div>`;
  }

  syncRoomsFilterButtons();
}

function syncRoomsFilterButtons() {
  document.querySelectorAll(".rooms-filter").forEach((btn) => {
    const active = btn.dataset.filter === lobbyState.roomsFilter;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-pressed", String(active));
  });
}

function updateCreateRoomUI() {
  const settings = lobbyState.createRoomSettings;
  const isPrivate = settings.visibility === "private";
  const codeValid = /^[A-Z0-9]{6}$/.test(settings.code);
  if (renderClientSlot("roomCreate", $("#rooms-panel-create"), {
    name: settings.name, code: settings.code, visibility: settings.visibility,
    invalid: isPrivate && !codeValid && createCodeAttempted,
    onName: setCreateRoomName, onCode: updatePrivateCode, onVisibility: setRoomVisibility,
    onCodeAttempted: markCreateCodeAttempted, onCreate: createRoom,
  })) return;
  const codeField = $("#room-create-private-code-field");
  if (codeField) codeField.classList.toggle("is-hidden", !isPrivate);
  const codeInput = $("#room-create-code");
  syncCreateRoomCode(codeInput, settings);
  paintCreateCodeStatus(isPrivate, codeValid);
  // The field is only flagged after the player has tried to leave it or submit with a bad code,
  // never the moment it appears empty.
  if (codeInput) codeInput.setAttribute("aria-invalid", String(isPrivate && !codeValid && createCodeAttempted));
  const createButton = $("#room-create-btn");
  if (createButton) {
    createButton.disabled = isPrivate && !codeValid;
    if (createButton.disabled) createButton.setAttribute("aria-describedby", "room-create-code-status");
    else createButton.removeAttribute("aria-describedby");
  }
  document.querySelectorAll("#room-create-visibility-selector .room-create-visibility-option").forEach((btn) => {
    const active = btn.dataset.vis === lobbyState.createRoomSettings.visibility;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-pressed", String(active));
  });
}

// True once the player has blurred the code field or tried to create with an invalid private code.
let createCodeAttempted = false;

function markCreateCodeAttempted() {
  if (createCodeAttempted) return;
  createCodeAttempted = true;
  updateCreateRoomUI();
}

function syncCreateRoomCode(codeInput, settings) {
  if (!codeInput) return;
  if (codeInput.value === settings.code) return;
  codeInput.value = settings.code;
}

function paintCreateCodeStatus(isPrivate, codeValid) {
  const codeStatus = $("#room-create-code-status");
  if (!codeStatus) return;
  codeStatus.textContent = !isPrivate ? "NOT NEEDED FOR PUBLIC TABLES" : codeValid ? "READY" : `${lobbyState.createRoomSettings.code.length}/6 CHARACTERS`;
  codeStatus.classList.toggle("is-valid", isPrivate && codeValid);
  codeStatus.classList.toggle("is-invalid", isPrivate && !codeValid);
}

function switchRoomModalTab(tab) {
  lobbyState.roomModalTab = tab;
  const isBrowse = tab === "browse";
  const isCreate = tab === "create";
  const isJoin = tab === "join";
  paintRoomTabButton("#rooms-tab-browse", isBrowse);
  paintRoomTabButton("#rooms-tab-create", isCreate);
  paintRoomTabButton("#rooms-tab-join", isJoin);
  setRoomPanel("#rooms-panel-browse", !isBrowse);
  setRoomPanel("#rooms-panel-create", !isCreate);
  setRoomPanel("#rooms-panel-join", !isJoin);
  paintRoomModalTitle(isBrowse, isJoin);
  selectRoomModalPanel(isBrowse, isCreate, isJoin);
}

function paintRoomTabButton(selector, selected) {
  const btn = $(selector);
  if (!btn) return;
  btn.classList.toggle("is-active", selected);
  btn.setAttribute("aria-selected", String(selected));
}

function setRoomPanel(selector, hidden) {
  const panel = $(selector);
  if (panel) panel.classList.toggle("is-hidden", hidden);
}

function paintRoomModalTitle(isBrowse, isJoin) {
  const titleText = $("#rooms-title-text");
  if (titleText) titleText.textContent = isBrowse ? "Available Rooms" : isJoin ? "Join Room" : "Create Custom Room";
  $("#rooms-modal")?.setAttribute("aria-describedby", isJoin ? "join-room-description" : "rooms-description");
}

function selectRoomModalPanel(isBrowse, isCreate, isJoin) {
  if (isBrowse) {
    renderRoomsList();
    return;
  }
  if (isCreate) {
    updateCreateRoomUI();
    return;
  }
  if (isJoin) paintJoinRoomPanel();
}

function paintJoinRoomPanel() {
  if (paintReactJoinPanel(state.account?.account, state.alias)) return;
  const signedIn = Boolean(state.account?.account);
  const code = $("#room-join");
  if (code) code.value = cleanJoinCodeValue(code.value);
  paintJoinNickname($("#join-nickname"), signedIn);
  $("#join-nickname-field")?.classList.toggle("is-hidden", signedIn);
  paintJoinDescription(signedIn);
  $("#join-form-error")?.replaceChildren();
}

function cleanJoinCodeValue(value) {
  return String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
}

function paintJoinNickname(nickname, signedIn) {
  if (!nickname) return;
  nickname.value = signedIn ? state.account.account.displayName : (nickname.value || state.alias || "");
  nickname.required = !signedIn;
  nickname.disabled = signedIn;
}

function paintJoinDescription(signedIn) {
  const description = $("#join-room-description");
  if (description) description.textContent = signedIn
  ? "Enter the room code. Your account display name will be used at the table."
  : "Enter the room code and the name you want to use at the table.";
}

export function requestRoomsDirectory() {
  roomsDirectoryStatusNode = host.captureActionStatusNode(document.activeElement);
  const requestId = ++lobbyState.roomsDirectoryRequestId;
  lobbyState.roomsLoading = true;
  renderHomeSignals();
  renderRoomsList();
  clearTimeout(lobbyState.roomsDirectoryTimeout);
  lobbyState.roomsDirectoryTimeout = setTimeout(() => {
    lobbyState.roomsDirectoryTimeout = null;
    if (!lobbyState.roomsLoading || requestId !== lobbyState.roomsDirectoryRequestId) return;
    lobbyState.roomsLoading = false;
    renderHomeSignals();
    renderRoomsList();
    host.announceActionStatus("Public tables could not be loaded. Try again.", roomsDirectoryStatusNode);
    roomsDirectoryStatusNode = null;
  }, 5000);
  host.emitServer("list-rooms", {}, (response) => applyRoomsDirectoryResponse(response, requestId, roomsDirectoryStatusNode));
}

function applyRoomsDirectoryResponse(response, requestId = lobbyState.roomsDirectoryRequestId, statusNode = roomsDirectoryStatusNode) {
  if (requestId !== lobbyState.roomsDirectoryRequestId) return;
  clearTimeout(lobbyState.roomsDirectoryTimeout);
  lobbyState.roomsDirectoryTimeout = null;
  lobbyState.roomsLoading = false;
  if (response?.success === false) {
    failRoomsDirectory(response, statusNode);
  } else {
    lobbyState.roomsDirectory = Array.isArray(response?.rooms) ? response.rooms : [];
    lobbyState.roomsDirectoryLoaded = true;
    lobbyState.roomsDirectoryFetchedAt = Date.now();
  }
  renderHomeSignals();
  renderRoomsList();
  if (response?.success !== false) announceRoomsResults();
}

function failRoomsDirectory(response, statusNode) {
  if (!lobbyState.roomsDirectoryLoaded) lobbyState.roomsDirectory = [];
  host.announceActionStatus(response.error || "Public tables could not be loaded.", statusNode);
  roomsDirectoryStatusNode = null;
}

export function applyRoomsUpdated(payload) {
  lobbyState.roomsDirectory = Array.isArray(payload?.rooms) ? payload.rooms : lobbyState.roomsDirectory;
  lobbyState.roomsDirectoryLoaded = true;
  lobbyState.roomsDirectoryFetchedAt = Date.now();
  renderHomeSignals();
  if (!$("#rooms-modal").classList.contains("is-hidden")) {
    renderRoomsList();
    announceRoomsResults(350);
  }
}

export function openRoomsModal(tab = "browse") {
  lobbyState.roomsFilter = "all";
  lobbyState.roomsQuery = "";
  const search = $("#rooms-search");
  syncRoomsFilterButtons();
  if (search) search.value = "";
  switchRoomModalTab(tab);
  openSurface("#rooms-modal", tab === "join" ? "#room-join" : "#rooms-close");
  if (tab === "browse") requestRoomsDirectory();
}

export function closeRoomsModal() {
  clearTimeout(roomsResultsTimer);
  closeSurface("#rooms-modal");
  if (state.phase === "home") setHomeTab("play");
}

export function renderHome() {
  setHomeTab("play");
  renderHomeLocalTime();
  renderPatrolHud();
  const theme = getTheme(state.themeId);
  ["#home-skyline", "#home-skyline-copy", "#home-skyline-copy-2", "#home-skyline-copy-3"]
    .forEach((selector) => paintSkyline($(selector), theme.skyline.home, theme.palette));
  buildMiniBoard();
  renderRoomsList();
  renderHomeSignals();
  refreshHomeDirectory();
  renderAccountPanel();
  applyProfileToHomeUI();
  renderConnectionStatus();
  renderHomeSignals();
  hydrateSprites();
}

export function refreshHomeDirectory() {
  if (state.phase !== "home" || state.connectionStatus !== "online" || lobbyState.roomsLoading) return;
  const stale = Date.now() - Number(lobbyState.roomsDirectoryFetchedAt || 0) > 15000;
  if (!lobbyState.roomsDirectoryLoaded || stale) requestRoomsDirectory();
}

const MINI_GROUPS = ["#7b5029", "#3e7d7b", "#a04e6f", "#87231e", "#4b853d", "#286ea1"];

function buildMiniBoard() {
  const grid = $("#mini-grid");
  if (!grid) return;
  if (grid.dataset.built) return;
  grid.insertAdjacentHTML("afterbegin", miniBoardCellsHTML());
  grid.dataset.built = "1";
}

function miniBoardCellsHTML() {
  let cells = "";
  for (let i = 0; i < 64; i++) cells += miniBoardCellHTML(i);
  return cells;
}

function miniBoardCellHTML(i) {
  const x = i % 8;
  const y = Math.floor(i / 8);
  if (!isBoardEdge(x, y)) return "<span></span>";
  const corner = isBoardCorner(x, y);
  return `<span class="mini-cell${corner ? " is-corner" : ""}">${
    corner ? spriteHTML("diamond", 2) : `<span class="strip" style="background:${MINI_GROUPS[(x + y) % MINI_GROUPS.length]}"></span>`
  }</span>`;
}

function isBoardEdge(x, y) {
  return edgeColumn(x) || edgeRow(y);
}

function isBoardCorner(x, y) {
  return edgeColumn(x) && edgeRow(y);
}

function edgeColumn(x) {
  return x === 0 || x === 7;
}

function edgeRow(y) {
  return y === 0 || y === 7;
}

export function setHomeTab(tab = "play") {
  const next = ["play", "rooms", "profile"].includes(tab) ? tab : "play";
  state.homeTab = next;
  if (updateDesktopHomeTab(next)) return;
  document.querySelectorAll("[data-global-nav] [data-home-tab]").forEach((button) => {
    const active = button.dataset.homeTab === next;
    button.classList.toggle("is-active", active);
    if (active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
}

export function syncGlobalNavigation(surface = "home") {
  if (updateDesktopNavigation(surface, state.homeTab)) return;
  const activeHomeTab = surface === "home" ? state.homeTab : surface;
  document.querySelectorAll("[data-global-nav]").forEach((nav) => {
    nav.querySelectorAll("[data-home-tab], [data-top-surface]").forEach((button) => {
      const active = globalNavActive(button, surface, activeHomeTab);
      button.classList.toggle("is-active", active);
      if (active) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    });
  });
}

function globalNavActive(button, surface, activeHomeTab) {
  if (button.dataset.homeTab) return homeTabActive(button, surface, activeHomeTab);
  return button.dataset.topSurface === surface;
}

function homeTabActive(button, surface, activeHomeTab) {
  if (surface === "rankings") return false;
  if (surface === "social") return false;
  return button.dataset.homeTab === activeHomeTab;
}

function onRoomTabsClick(e) {
  const tabBtn = e.target.closest("[data-rm-tab]");
  if (!tabBtn) return;
  const tab = tabBtn.dataset.rmTab;
  switchRoomModalTab(tab);
  // Re-selecting BROWSE inside an open modal must re-fetch, not replay the
  // cached directory.
  if (tab === "browse") requestRoomsDirectory();
}

function onRoomsListClick(e) {
  const copyBtn = e.target.closest("[data-copy]");
  if (copyBtn) {
    const finish = (label) => {
      copyBtn.querySelector("span").textContent = label;
      if (label === "COPIED") setTimeout(() => { copyBtn.querySelector("span").textContent = "COPY"; }, 900);
    };
    try {
      const result = navigator.clipboard?.writeText(copyBtn.dataset.copy);
      if (result?.then) result.then(() => finish("COPIED")).catch(() => finish("COPY FAILED"));
      else finish("COPY FAILED");
    } catch {
      finish("COPY FAILED");
    }
    return;
  }
  const tabIndex = e.target.closest("[data-rooms-empty-action]");
  if (tabIndex) {
    switchRoomModalTab(tabIndex.dataset.roomsEmptyAction === "create" ? "create" : "join");
    return;
  }
  const btn = e.target.closest("[data-join], [data-join-id]");
  if (canJoinRoomRow(btn)) joinListedRoom(btn.dataset.join, btn.dataset.joinId);
}

function joinListedRoom(code, roomId) {
  if (!code && !roomId) return;
  closeRoomsModal();
  host.enterParlor(code || { roomId });
}

function canJoinRoomRow(btn) {
  if (!btn) return false;
  if (btn.dataset.joinId !== undefined && !btn.dataset.joinId) return false;
  return !btn.disabled;
}

function onRoomsFilterClick(btn) {
  lobbyState.roomsFilter = btn.dataset.filter || "all";
  renderRoomsList();
  announceRoomsResults();
}

function onVisibilityPick(e) {
  const btn = e.target.closest("[data-vis]");
  if (!btn) return;
  setRoomVisibility(btn.dataset.vis);
}

function setRoomVisibility(vis) {
  if (lobbyState.createRoomSettings.visibility !== vis) {
    lobbyState.createRoomSettings.visibility = vis;
    lobbyState.createRoomSettings.code = "";
    createCodeAttempted = false;
    updateCreateRoomUI();
  }
}

function normalizedPrivateCode(value) {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
}

function setCreateRoomName(name) {
  lobbyState.createRoomSettings.name = name;
  updateCreateRoomUI();
}

function updatePrivateCode(value) {
  lobbyState.createRoomSettings.code = normalizedPrivateCode(value);
  updateCreateRoomUI();
}

function onRoomCodeInput(e) {
  e.target.value = normalizedPrivateCode(e.target.value);
  updatePrivateCode(e.target.value);
}

function onCreateRoomClick() {
  createRoom($("#room-create-name")?.value);
}

function createRoom(value) {
  const name = createRoomName(value);
  const vis = lobbyState.createRoomSettings.visibility;
  const code = lobbyState.createRoomSettings.code || "";
  if (needsGuestAlias()) {
    // Stay in the modal: vanishing it strands guests hunting for the tiny
    // home alias field. The toast explains; closing stays their choice.
    parlorNotice("ALIAS", "Create an alias on Home before making a table.", "warning");
    requireGuestAlias();
    return;
  }
  if (invalidPrivateCode()) {
    createCodeAttempted = true;
    updateCreateRoomUI();
    $("#room-create-code")?.focus();
    return;
  }
  state.alias = createRoomAlias();
  state.pendingRoomMeta = createRoomMeta(name, vis, code);
  closeRoomsModal();
  // The backend generates the authoritative room code; the ZIP's local
  // preview code remains a visual hint until the room is created.
  host.enterParlor();
}

function createRoomName(value) {
  return (value || "").trim().toUpperCase().slice(0, 18) || `AFTER HOURS #${10 + Math.floor(Math.random() * 90)}`;
}

function createRoomAlias() {
  return (state.account?.account?.displayName || state.alias || state.profiles[0]?.name || "").slice(0, 12);
}

function needsGuestAlias() {
  if (state.account?.account) return false;
  return !String(state.alias || "").trim();
}

function invalidPrivateCode() {
  return lobbyState.createRoomSettings.visibility === "private"
    && !/^[A-Z0-9]{6}$/.test(lobbyState.createRoomSettings.code);
}

function createRoomMeta(name, vis, code) {
  const meta = {
    roomName: name,
    visibility: vis,
    // Board variants are chosen after entering the host lobby; every new room
    // starts from the compatible Standard-40 board.
    boardVariant: "standard-40",
  };
  if (vis === "private") meta.roomCode = code;
  return meta;
}

const HOME_CONNECTION_SIGNAL = {
  connecting: "CONNECTING…",
  online: "LIVE SERVER",
  reconnecting: "RECONNECTING…",
  offline: "OFFLINE",
};

function renderEntrySignal(entry, account) {
  if (!entry) return;
  const details = entrySignalDetails(account);
  setSignalText(entry.querySelector("#home-signal-entry-value"), details.value);
  entry.dataset.signedIn = String(details.signedIn);
  entry.title = details.title;
  entry.setAttribute("aria-label", details.ariaLabel);
}

function setSignalText(node, value) {
  if (node) setText(node, value);
}

function entrySignalDetails(account) {
  const identity = entryIdentity(account);
  return {
    signedIn: identity.signedIn,
    ...entrySignalLabels(identity)
  };
}

function entryIdentity(account) {
  const displayName = String(account?.displayName || "").trim();
  const username = String(account?.username || "").trim();
  const signedIn = Boolean(account);
  const fallbackValue = username ? `@${username}` : "ACCOUNT";
  return { displayName, username, signedIn, identity: displayName || fallbackValue };
}

function entrySignalLabels({ displayName, username, signedIn, identity }) {
  return {
    value: signedIn ? identity : "NO ACCOUNT",
    title: signedIn ? `Open account @${username || displayName}` : "Open guest profile or create an account",
    ariaLabel: signedIn
      ? `ENTRY: ${identity} — open profile and account settings${username ? `, @${username}` : ""}`
      : "ENTRY: NO ACCOUNT — open profile and account settings"
  };
}

function renderSyncSignal(sync) {
  if (!sync) return;
  const status = state.connectionStatus || "offline";
  const copy = HOME_CONNECTION_SIGNAL[status] || "OFFLINE";
  const value = sync.querySelector("#home-signal-sync-value");
  setSignalText(value, copy);
  sync.dataset.connection = status;
  sync.setAttribute("aria-label", `SYNC: ${copy} — refresh the live room directory`);
}

function roomsDirectoryCount() {
  const count = lobbyState.roomsDirectory.length;
  return `${count} ${count === 1 ? "LOBBY" : "LOBBIES"}`;
}

function renderLobbiesSignal(lobbies) {
  if (!lobbies) return;
  const loaded = lobbyState.roomsDirectoryLoaded;
  const copy = lobbyState.roomsLoading && !loaded ? "SYNCING…" : loaded ? roomsDirectoryCount() : "- LOBBIES";
  const value = lobbies.querySelector("#home-signal-lobbies-value");
  if (value) setText(value, copy);
  lobbies.dataset.loaded = String(loaded);
  lobbies.setAttribute("aria-label", loaded ? `LOBBIES: ${copy} — browse public lobbies` : "LOBBIES — browse public lobbies");
}

/** Paint the compact home status strip without rebuilding the home page. */
export function renderHomeSignals() {
  const account = state.account?.account || null;
  renderEntrySignal($("[data-home-signal=entry]"), account);
  renderSyncSignal($("[data-home-signal=sync]"));
  renderLobbiesSignal($("[data-home-signal=lobbies]"));
}

function bindRoomsOpeners() {
  $("#open-create-btn")?.addEventListener("click", () => openRoomsModal("create"));
  $("#open-join-btn")?.addEventListener("click", () => openRoomsModal("join"));
  $("#rooms-close")?.addEventListener("click", closeRoomsModal);
  $("#rooms-scrim")?.addEventListener("click", closeRoomsModal);
}

function bindRoomsModal() {
  // modal tab switching
  $("#rooms-tabs")?.addEventListener("click", onRoomTabsClick);

  // rooms directory list interactions
  if (!hasClientRenderer("roomsDirectory")) $("#rooms-list")?.addEventListener("click", onRoomsListClick);

  document.querySelectorAll(".rooms-filter").forEach((btn) => {
    btn.addEventListener("click", () => onRoomsFilterClick(btn));
  });
  $("#rooms-search")?.addEventListener("input", (event) => {
    lobbyState.roomsQuery = event.target.value;
    renderRoomsList();
    announceRoomsResults(350);
  });

  // The preview owns its room form, not the surrounding dialog shell.
  if (hasClientRenderer("roomCreate")) return;
  $("#room-create-visibility-selector")?.addEventListener("click", onVisibilityPick);
  $("#room-create-code")?.addEventListener("input", onRoomCodeInput);
  $("#room-create-code")?.addEventListener("blur", markCreateCodeAttempted);
  $("#room-create-code")?.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && invalidPrivateCode()) markCreateCodeAttempted();
  });
  $("#room-create-btn")?.addEventListener("click", onCreateRoomClick);
}

export function bindRoomsUi() {
  bindRoomsOpeners();
  bindRoomsModal();
}

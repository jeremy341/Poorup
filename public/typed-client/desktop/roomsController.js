import { isHomeTab } from './pages.js';
import { asRoomPanel, isValidRoomCode, matchedRooms, normalizedRoomCode, paintRoomPanel, projectDirectoryRoom, renderHomeStatus, } from './rooms.js';
function eventElement(event) {
    return event.target instanceof Element ? event.target : null;
}
function asVisibility(value) {
    return value === 'public' || value === 'private' ? value : null;
}
function asFilter(value) {
    return value === 'open' || value === 'live' ? value : 'all';
}
export function createRoomsController(ui) {
    const { state, getDocument, hasClientRenderer, renderSlot: renderClientSlot, escape: esc, setText, sprite: spriteHTML, paintHomeSkyline, hydrateSprites, updateDesktopNavigation, updateDesktopHomeTab, paintReactJoinPanel, renderConnectionStatus, applyProfileToHomeUI, renderAccountPanel, requireGuestAlias, closeSurface, openSurface, parlorNotice, renderHomeLocalTime, renderPatrolHud, setTimeout, clearTimeout, } = ui;
    const $ = (selector) => getDocument().querySelector(selector);
    const lobbyState = {
        roomsDirectory: [],
        roomsLoading: false,
        roomsDirectoryLoaded: false,
        roomsDirectoryFetchedAt: 0,
        roomsDirectoryRequestId: 0,
        roomsFilter: "all",
        roomsQuery: "",
        roomModalTab: "browse", // "browse" | "create" | "join"
        createRoomSettings: {
            name: "",
            visibility: "public", // "public" | "private"
            code: "",
        },
    };
    let host = { emitServer: noop, enterParlor: noop, captureActionStatusNode: () => null, announceActionStatus: noop };
    let roomsDirectoryStatusNode = null;
    let roomsResultsTimer;
    function noop() { }
    function configureRoomsUi(hooks) {
        host = { ...host, ...hooks };
    }
    function roomStateColor(stateName) {
        if (stateName === "live")
            return "#35a653";
        if (stateName === "full")
            return "#d9a62f";
        return "#3a382a";
    }
    function filteredRooms() {
        return matchedRooms(lobbyState.roomsDirectory, lobbyState.roomsFilter, lobbyState.roomsQuery);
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
        if (!list)
            return null;
        let status = $("#rooms-results-status");
        if (!status) {
            status = getDocument().createElement("p");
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
            roomsResultsTimer = undefined;
            if (lobbyState.roomsLoading || lobbyState.roomModalTab !== "browse" || $("#rooms-modal")?.classList.contains("is-hidden"))
                return;
            const status = roomsResultsStatus();
            if (!status)
                return;
            const count = filteredRooms().length;
            const message = count === 0 ? "No public tables match." : `${count} public ${count === 1 ? "table" : "tables"} shown.`;
            if (status.textContent !== message)
                status.textContent = message;
        }, delay);
    }
    function renderRoomsList() {
        const list = $("#rooms-list");
        if (!list)
            return;
        const rooms = filteredRooms();
        roomsResultsStatus();
        const query = String(lobbyState.roomsQuery || "").trim();
        if (!renderClientSlot("roomsDirectory", list, {
            rooms: rooms.map(projectDirectoryRoom),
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
        getDocument().querySelectorAll(".rooms-filter").forEach((btn) => {
            const active = btn.dataset.filter === lobbyState.roomsFilter;
            btn.classList.toggle("is-active", active);
            btn.setAttribute("aria-pressed", String(active));
        });
    }
    function updateCreateRoomUI() {
        const settings = lobbyState.createRoomSettings;
        const isPrivate = settings.visibility === "private";
        const codeValid = isValidRoomCode(settings.code);
        if (renderClientSlot("roomCreate", $("#rooms-panel-create"), {
            name: settings.name, code: settings.code, visibility: settings.visibility,
            invalid: isPrivate && !codeValid && createCodeAttempted,
            onName: setCreateRoomName, onCode: updatePrivateCode, onVisibility: setRoomVisibility,
            onCodeAttempted: markCreateCodeAttempted, onCreate: createRoom,
        }))
            return;
        const codeField = $("#room-create-private-code-field");
        if (codeField)
            codeField.classList.toggle("is-hidden", !isPrivate);
        const codeInput = $("#room-create-code");
        syncCreateRoomCode(codeInput, settings);
        paintCreateCodeStatus(isPrivate, codeValid);
        // The field is only flagged after the player has tried to leave it or submit with a bad code,
        // never the moment it appears empty.
        if (codeInput)
            codeInput.setAttribute("aria-invalid", String(isPrivate && !codeValid && createCodeAttempted));
        const createButton = $("#room-create-btn");
        if (createButton) {
            createButton.disabled = isPrivate && !codeValid;
            if (createButton.disabled)
                createButton.setAttribute("aria-describedby", "room-create-code-status");
            else
                createButton.removeAttribute("aria-describedby");
        }
        getDocument().querySelectorAll("#room-create-visibility-selector .room-create-visibility-option").forEach((btn) => {
            const active = btn.dataset.vis === lobbyState.createRoomSettings.visibility;
            btn.classList.toggle("is-active", active);
            btn.setAttribute("aria-pressed", String(active));
        });
    }
    // True once the player has blurred the code field or tried to create with an invalid private code.
    let createCodeAttempted = false;
    function markCreateCodeAttempted() {
        if (createCodeAttempted)
            return;
        createCodeAttempted = true;
        updateCreateRoomUI();
    }
    function syncCreateRoomCode(codeInput, settings) {
        if (!codeInput)
            return;
        if (codeInput.value === settings.code)
            return;
        codeInput.value = settings.code;
    }
    function paintCreateCodeStatus(isPrivate, codeValid) {
        const codeStatus = $("#room-create-code-status");
        if (!codeStatus)
            return;
        codeStatus.textContent = !isPrivate ? "NOT NEEDED FOR PUBLIC TABLES" : codeValid ? "READY" : `${lobbyState.createRoomSettings.code.length}/6 CHARACTERS`;
        codeStatus.classList.toggle("is-valid", isPrivate && codeValid);
        codeStatus.classList.toggle("is-invalid", isPrivate && !codeValid);
    }
    function switchRoomModalTab(value) {
        const tab = asRoomPanel(value);
        if (!tab)
            return;
        lobbyState.roomModalTab = tab;
        paintRoomPanel(getDocument(), tab);
        if (tab === "browse")
            renderRoomsList();
        else if (tab === "create")
            updateCreateRoomUI();
        else
            paintJoinRoomPanel();
    }
    function paintJoinRoomPanel() {
        if (paintReactJoinPanel(state.account?.account, state.alias))
            return;
        const account = state.account?.account;
        const signedIn = Boolean(account);
        const code = $("#room-join");
        if (code)
            code.value = normalizedRoomCode(code.value);
        paintJoinNickname($("#join-nickname"), account);
        $("#join-nickname-field")?.classList.toggle("is-hidden", signedIn);
        paintJoinDescription(signedIn);
        $("#join-form-error")?.replaceChildren();
    }
    function paintJoinNickname(nickname, account) {
        if (!nickname)
            return;
        const signedIn = Boolean(account);
        nickname.value = account ? account.displayName : (nickname.value || state.alias || "");
        nickname.required = !signedIn;
        nickname.disabled = signedIn;
    }
    function paintJoinDescription(signedIn) {
        const description = $("#join-room-description");
        if (description)
            description.textContent = signedIn
                ? "Enter the room code. Your account display name will be used at the table."
                : "Enter the room code and the name you want to use at the table.";
    }
    function requestRoomsDirectory() {
        roomsDirectoryStatusNode = host.captureActionStatusNode(getDocument().activeElement);
        const requestId = ++lobbyState.roomsDirectoryRequestId;
        lobbyState.roomsLoading = true;
        renderHomeSignals();
        renderRoomsList();
        clearTimeout(lobbyState.roomsDirectoryTimeout);
        lobbyState.roomsDirectoryTimeout = setTimeout(() => {
            lobbyState.roomsDirectoryTimeout = undefined;
            if (!lobbyState.roomsLoading || requestId !== lobbyState.roomsDirectoryRequestId)
                return;
            lobbyState.roomsLoading = false;
            renderHomeSignals();
            renderRoomsList();
            host.announceActionStatus("Public tables could not be loaded. Try again.", roomsDirectoryStatusNode);
            roomsDirectoryStatusNode = null;
        }, 5000);
        host.emitServer("list-rooms", {}, (response) => applyRoomsDirectoryResponse(response, requestId, roomsDirectoryStatusNode));
    }
    function applyRoomsDirectoryResponse(response, requestId = lobbyState.roomsDirectoryRequestId, statusNode = roomsDirectoryStatusNode) {
        if (requestId !== lobbyState.roomsDirectoryRequestId)
            return;
        clearTimeout(lobbyState.roomsDirectoryTimeout);
        lobbyState.roomsDirectoryTimeout = undefined;
        lobbyState.roomsLoading = false;
        if (response?.success === false) {
            failRoomsDirectory(response, statusNode);
        }
        else {
            lobbyState.roomsDirectory = Array.isArray(response?.rooms) ? response.rooms : [];
            lobbyState.roomsDirectoryLoaded = true;
            lobbyState.roomsDirectoryFetchedAt = Date.now();
        }
        renderHomeSignals();
        renderRoomsList();
        if (response?.success !== false)
            announceRoomsResults();
    }
    function failRoomsDirectory(response, statusNode) {
        if (!lobbyState.roomsDirectoryLoaded)
            lobbyState.roomsDirectory = [];
        host.announceActionStatus(response.error || "Public tables could not be loaded.", statusNode);
        roomsDirectoryStatusNode = null;
    }
    function applyRoomsUpdated(payload) {
        lobbyState.roomsDirectory = Array.isArray(payload?.rooms) ? payload.rooms : lobbyState.roomsDirectory;
        lobbyState.roomsDirectoryLoaded = true;
        lobbyState.roomsDirectoryFetchedAt = Date.now();
        renderHomeSignals();
        if (!$("#rooms-modal")?.classList.contains("is-hidden")) {
            renderRoomsList();
            announceRoomsResults(350);
        }
    }
    function openRoomsModal(tab = "browse") {
        lobbyState.roomsFilter = "all";
        lobbyState.roomsQuery = "";
        const search = $("#rooms-search");
        syncRoomsFilterButtons();
        if (search)
            search.value = "";
        switchRoomModalTab(tab);
        openSurface("#rooms-modal", tab === "join" ? "#room-join" : "#rooms-close");
        if (tab === "browse")
            requestRoomsDirectory();
    }
    function closeRoomsModal() {
        clearTimeout(roomsResultsTimer);
        closeSurface("#rooms-modal");
        if (state.phase === "home")
            setHomeTab("play");
    }
    function renderHome() {
        setHomeTab("play");
        renderHomeLocalTime();
        renderPatrolHud();
        paintHomeSkyline();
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
    function refreshHomeDirectory() {
        if (state.phase !== "home" || state.connectionStatus !== "online" || lobbyState.roomsLoading)
            return;
        const stale = Date.now() - Number(lobbyState.roomsDirectoryFetchedAt || 0) > 15000;
        if (!lobbyState.roomsDirectoryLoaded || stale)
            requestRoomsDirectory();
    }
    const MINI_GROUPS = ["#7b5029", "#3e7d7b", "#a04e6f", "#87231e", "#4b853d", "#286ea1"];
    function buildMiniBoard() {
        const grid = $("#mini-grid");
        if (!grid)
            return;
        if (grid.dataset.built)
            return;
        grid.insertAdjacentHTML("afterbegin", miniBoardCellsHTML());
        grid.dataset.built = "1";
    }
    function miniBoardCellsHTML() {
        let cells = "";
        for (let i = 0; i < 64; i++)
            cells += miniBoardCellHTML(i);
        return cells;
    }
    function miniBoardCellHTML(i) {
        const x = i % 8;
        const y = Math.floor(i / 8);
        if (!isBoardEdge(x, y))
            return "<span></span>";
        const corner = isBoardCorner(x, y);
        return `<span class="mini-cell${corner ? " is-corner" : ""}">${corner ? spriteHTML("diamond", 2) : `<span class="strip" style="background:${MINI_GROUPS[(x + y) % MINI_GROUPS.length]}"></span>`}</span>`;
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
    function setHomeTab(tab = "play") {
        const next = isHomeTab(tab) ? tab : "play";
        state.homeTab = next;
        if (updateDesktopHomeTab(next))
            return;
        getDocument().querySelectorAll("[data-global-nav] [data-home-tab]").forEach((button) => {
            const active = button.dataset.homeTab === next;
            button.classList.toggle("is-active", active);
            if (active)
                button.setAttribute("aria-current", "page");
            else
                button.removeAttribute("aria-current");
        });
    }
    function syncGlobalNavigation(surface = "home") {
        if (updateDesktopNavigation(surface, state.homeTab))
            return;
        const activeHomeTab = surface === "home" ? state.homeTab : surface;
        getDocument().querySelectorAll("[data-global-nav]").forEach((nav) => {
            nav.querySelectorAll("[data-home-tab], [data-top-surface]").forEach((button) => {
                const active = globalNavActive(button, surface, activeHomeTab);
                button.classList.toggle("is-active", active);
                if (active)
                    button.setAttribute("aria-current", "page");
                else
                    button.removeAttribute("aria-current");
            });
        });
    }
    function globalNavActive(button, surface, activeHomeTab) {
        if (button.dataset.homeTab)
            return homeTabActive(button, surface, activeHomeTab);
        return button.dataset.topSurface === surface;
    }
    function homeTabActive(button, surface, activeHomeTab) {
        if (surface === "rankings")
            return false;
        if (surface === "social")
            return false;
        return button.dataset.homeTab === activeHomeTab;
    }
    function onRoomTabsClick(e) {
        const tabBtn = eventElement(e)?.closest("[data-rm-tab]");
        if (!tabBtn)
            return;
        const tab = tabBtn.dataset.rmTab;
        switchRoomModalTab(tab);
        // Re-selecting BROWSE inside an open modal must re-fetch, not replay the
        // cached directory.
        if (tab === "browse")
            requestRoomsDirectory();
    }
    function onRoomsListClick(event) {
        const clicked = eventElement(event);
        const copy = clicked?.closest("[data-copy]");
        if (copy?.dataset.copy) {
            const label = copy.querySelector("span");
            const finish = (text) => {
                if (label)
                    label.textContent = text;
                if (text === "COPIED" && label)
                    setTimeout(() => { label.textContent = "COPY"; }, 900);
            };
            try {
                const result = ui.copyText(copy.dataset.copy);
                if (result)
                    void result.then(() => finish("COPIED"), () => finish("COPY FAILED"));
                else
                    finish("COPY FAILED");
            }
            catch {
                finish("COPY FAILED");
            }
            return;
        }
        const emptyAction = clicked?.closest("[data-rooms-empty-action]");
        if (emptyAction) {
            switchRoomModalTab(emptyAction.dataset.roomsEmptyAction === "create" ? "create" : "join");
            return;
        }
        const button = clicked?.closest("[data-join], [data-join-id]");
        if (button && !button.disabled)
            joinListedRoom(button.dataset.join, button.dataset.joinId);
    }
    function joinListedRoom(code, roomId) {
        const entry = code || (roomId ? { roomId } : null);
        if (!entry)
            return;
        closeRoomsModal();
        host.enterParlor(entry);
    }
    function onRoomsFilterClick(button) {
        lobbyState.roomsFilter = asFilter(button.dataset.filter);
        renderRoomsList();
        announceRoomsResults();
    }
    function onVisibilityPick(event) {
        const vis = asVisibility(eventElement(event)?.closest("[data-vis]")?.dataset.vis);
        if (vis)
            setRoomVisibility(vis);
    }
    function setRoomVisibility(vis) {
        if (lobbyState.createRoomSettings.visibility !== vis) {
            lobbyState.createRoomSettings.visibility = vis;
            lobbyState.createRoomSettings.code = "";
            createCodeAttempted = false;
            updateCreateRoomUI();
        }
    }
    function setCreateRoomName(name) {
        lobbyState.createRoomSettings.name = name;
        updateCreateRoomUI();
    }
    function updatePrivateCode(value) {
        lobbyState.createRoomSettings.code = normalizedRoomCode(value);
        updateCreateRoomUI();
    }
    function onRoomCodeInput(event) {
        const input = event.currentTarget;
        if (!(input instanceof HTMLInputElement))
            return;
        input.value = normalizedRoomCode(input.value);
        updatePrivateCode(input.value);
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
        if (state.account?.account)
            return false;
        return !String(state.alias || "").trim();
    }
    function invalidPrivateCode() {
        return lobbyState.createRoomSettings.visibility === "private"
            && !isValidRoomCode(lobbyState.createRoomSettings.code);
    }
    function createRoomMeta(name, vis, code) {
        const meta = {
            roomName: name,
            visibility: vis,
            // Board variants are chosen after entering the host lobby; every new room
            // starts from the compatible Standard-40 board.
            boardVariant: "standard-40",
        };
        if (vis === "private")
            meta.roomCode = code;
        return meta;
    }
    /** Paint the compact home status strip without rebuilding the home page. */
    function renderHomeSignals() {
        renderHomeStatus(getDocument(), {
            account: state.account?.account,
            status: state.connectionStatus,
            directoryLoaded: lobbyState.roomsDirectoryLoaded,
            directoryLoading: lobbyState.roomsLoading,
            directoryCount: lobbyState.roomsDirectory.length,
        }, setText);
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
        if (!hasClientRenderer("roomsDirectory"))
            $("#rooms-list")?.addEventListener("click", onRoomsListClick);
        getDocument().querySelectorAll(".rooms-filter").forEach((btn) => {
            btn.addEventListener("click", () => onRoomsFilterClick(btn));
        });
        const search = $("#rooms-search");
        search?.addEventListener("input", () => {
            lobbyState.roomsQuery = search.value;
            renderRoomsList();
            announceRoomsResults(350);
        });
        // The preview owns its room form, not the surrounding dialog shell.
        if (hasClientRenderer("roomCreate"))
            return;
        $("#room-create-visibility-selector")?.addEventListener("click", onVisibilityPick);
        $("#room-create-code")?.addEventListener("input", onRoomCodeInput);
        $("#room-create-code")?.addEventListener("blur", markCreateCodeAttempted);
        $("#room-create-code")?.addEventListener("keydown", (event) => {
            if (event.key === "Enter" && invalidPrivateCode())
                markCreateCodeAttempted();
        });
        $("#room-create-btn")?.addEventListener("click", onCreateRoomClick);
    }
    function bindRoomsUi() {
        bindRoomsOpeners();
        bindRoomsModal();
    }
    return {
        lobbyState, configureRoomsUi, requestRoomsDirectory, applyRoomsUpdated, openRoomsModal, closeRoomsModal,
        renderHome, refreshHomeDirectory, setHomeTab, syncGlobalNavigation, renderHomeSignals, bindRoomsUi,
    };
}

// The local record only gates "Resume round." A real Socket.IO restore and
// server snapshot still own the seat, table and current turn in both renderers.
const SAVE_KEY = "poorup.save.v1";
const SAVE_VERSION = 2;

type Fields = Readonly<Record<string, unknown>>;
type StoredRound = Fields & { readonly v: 1 | typeof SAVE_VERSION; readonly players: readonly unknown[] };

interface SaveProjection {
  roomCode: string;
  readonly players: readonly unknown[];
  readonly owners: unknown;
  readonly houses: unknown;
  readonly mortgaged: unknown;
  readonly pool: number;
  readonly turnIndex: number;
  readonly dice: readonly number[];
  readonly settings: Fields;
  readonly log: readonly string[];
  readonly messages: readonly unknown[];
}
interface TableSessionState extends SaveProjection {
  phase: string;
  roomPlayerId: string | null;
  hostId: string | null;
  roomVisibility: "public" | "private";
  serverTiles: readonly unknown[];
  suppressRoomUpdates: boolean;
  gameOver: unknown;
  previousTurnKey: string;
}
interface RestoreReply {
  readonly success?: boolean;
  readonly error?: string;
  readonly roomCode?: string | null;
  readonly visibility?: string | null;
}
type Reply = RestoreReply | null | undefined;
type Ack = (reply: Reply) => void;

interface TableSessionHost {
  emitServer(event: "restore-session", packet: Readonly<Record<string, never>>, receive: Ack): void;
  setConnectionStatus(status: "online" | "offline", announce: true): void;
  showView(view: "home" | "game"): void;
  renderAll(): void;
}
interface Ports {
  host(): TableSessionHost;
  storage(): Pick<Storage, "getItem" | "setItem" | "removeItem">;
  notice(title: "CONNECTION", text: string, severity: "error"): void;
  renderHomeProfile(): void;
}

function isStoredRound(value: unknown): value is StoredRound {
  return typeof value === "object" && value !== null
    && "v" in value && (value.v === 1 || value.v === SAVE_VERSION)
    && "players" in value && Array.isArray(value.players) && value.players.length > 0;
}

function remapAnchorIndex<Key>(index: Key): Key | number {
  switch (String(index)) {
    case "0": return 20;
    case "10": return 30;
    case "20": return 0;
    case "30": return 10;
    default: return index;
  }
}

function migrateSavedBoardLayout(saved: StoredRound): StoredRound | null {
  if (saved.v !== 1) return saved;
  // A v1 marker with a null player was never loadable. Keep that contract
  // without trusting the rest of the compatibility record as a game state.
  if (saved.players.some(player => player == null)) return null;
  const remapIndexMap = (value: unknown) => Object.fromEntries(
    Object.entries(value || {}).map(([key, entry]) => [remapAnchorIndex(key), entry]),
  );
  return {
    ...saved,
    v: SAVE_VERSION,
    players: saved.players.map(player => {
      const fields: Fields = Object(player);
      return { ...fields, pos: remapAnchorIndex(fields.pos) };
    }),
    owners: remapIndexMap(saved.owners),
    houses: remapIndexMap(saved.houses),
    mortgaged: remapIndexMap(saved.mortgaged),
  };
}

export function createTableSession(state: TableSessionState, ports: Ports) {
  function saveGame(): void {
    if (state.phase !== "playing") return;
    try {
      ports.storage().setItem(SAVE_KEY, JSON.stringify({
        v: SAVE_VERSION,
        roomCode: state.roomCode,
        players: state.players,
        owners: state.owners,
        houses: state.houses,
        mortgaged: state.mortgaged,
        pool: state.pool,
        turnIndex: state.turnIndex,
        dice: state.dice,
        settings: state.settings,
        log: state.log,
        messages: state.messages,
      }));
    } catch { /* browser storage may be unavailable */ }
  }

  function loadSavedGame(): StoredRound | null {
    try {
      const raw = ports.storage().getItem(SAVE_KEY);
      if (!raw) return null;
      const parsed: unknown = JSON.parse(raw);
      return isStoredRound(parsed) ? migrateSavedBoardLayout(parsed) : null;
    } catch { return null; }
  }

  function clearSave(): void {
    try { ports.storage().removeItem(SAVE_KEY); } catch { /* browser storage may be unavailable */ }
  }

  function reportRestoreFailure(response: RestoreReply, explicit: boolean): void {
    // Fresh tabs normally miss the initial lookup. Only repair an actual
    // private room projection, never a room-less view or fresh guest tab.
    if (!explicit && (state.phase === "home" || !state.roomCode)) return;
    ports.notice("CONNECTION", response.error || "No active room session was found.", "error");
    if (explicit) {
      ports.host().setConnectionStatus("offline", true);
      return;
    }
    // A live socket with no retained room is not an offline transport.
    clearSave();
    state.phase = "home";
    state.roomCode = "";
    state.roomPlayerId = null;
    state.hostId = null;
    state.roomVisibility = "private";
    state.serverTiles = [];
    state.suppressRoomUpdates = false;
    state.gameOver = null;
    state.previousTurnKey = "";
    ports.host().showView("home");
    ports.host().setConnectionStatus("online", true);
    ports.host().renderAll();
    ports.renderHomeProfile();
  }

  function applyRestoredSession(response: RestoreReply, explicit: boolean): void {
    state.suppressRoomUpdates = false;
    if (Object.prototype.hasOwnProperty.call(response, "roomCode")) state.roomCode = response.roomCode || state.roomCode;
    if (response.visibility) state.roomVisibility = response.visibility === "public" ? "public" : "private";
    // Manual Resume also unmutes a still-live table. A background refresh
    // never changes the visible page when the player was still at Home.
    if (explicit || state.phase !== "home") ports.host().showView("game");
    ports.host().renderAll();
  }

  function handleRestoreSessionResponse(response: Reply, explicit = false): void {
    if (response?.success === false) {
      reportRestoreFailure(response, explicit);
      if (explicit) {
        clearSave();
        ports.renderHomeProfile();
      }
      return;
    }
    if (response?.success) applyRestoredSession(response, explicit);
  }

  function requestRestore(explicit: boolean): void {
    if (explicit) state.suppressRoomUpdates = false;
    ports.host().emitServer("restore-session", {}, response => handleRestoreSessionResponse(response, explicit));
  }

  return {
    saveGame, loadSavedGame, clearSave, handleRestoreSessionResponse,
    resumeGame: () => requestRestore(true),
    refreshRoomSession: () => requestRestore(false),
  };
}

// CLIENT STATE: the single shared mutable state object plus the
// profile/appearance helpers that read or mutate it. Imported by
// every client module that needs live UI state (mutated in place).
import {
  APPEARANCES,
  MAX_PROFILES,
  sanitizeProfile,
  saveProfilesToStorage,
  saveActiveDesignId,
  loadAccountSession,
  loadGuestAlias,
  loadProfiles,
  loadActiveDesignId,
  loadSoundPreference,
  loadMusicPreference,
  persistAccountSession,
} from "./clientSanitize.js";
import { ACHIEVEMENT_STORAGE_KEY, loadAchievementRecords } from "./clientAchievements.js";
import { START_TILE_INDEX } from "../public/clientBoardData.js";
import { DEFAULT_THEME_ID } from "../public/clientThemeData.js";
import type { AppearanceChoice } from "../client-v2/src/desktop/lobbySetup.js";
import type { DesignDraft, SavedDesign } from "../client-v2/src/desktop/profileDesigns.js";
import type { ProfileTab } from "../client-v2/src/desktop/profileEditor.js";
import type { ComputerProfileSubject } from "../client-v2/src/desktop/computerProfile.js";
import type { HomeTab } from "../client-v2/src/desktop/pages.js";
import type { LeaderboardState, RankingUser } from "../client-v2/src/desktop/rankingModel.js";
import type { PendingTurn, TurnState } from "../client-v2/src/gameplay/turnState.js";
import type { ChatMessage } from "../client-v2/src/gameplay/tableCommunication.js";
import type { GameplayHost } from "../client-v2/src/gameplay/stateSync.js";
import type { projectAuction, projectFlights, projectVoteKick } from "../client-v2/src/gameplay/snapshotViews.js";
import type { projectBotProviderStatus } from "../client-v2/src/gameplay/socketComposition.js";
import type { configureBankLoanUi } from "../client-ts/clientBankLoanUi.js";
import type { MaintenanceSnapshot } from "../client-ts/clientMaintenanceTypes.js";

type Fields = Readonly<Record<string, unknown>>;
type FaceGrid = SavedDesign["avatarGrid"];
type RoomVisibility = "public" | "private";
type SlotChoice = "preset" | "custom";
type EconomyStatus = "unknown" | "fresh" | "stale";
type ConnectionStatus = "connecting" | "online" | "reconnecting" | "offline";
type BankLoanGetter = NonNullable<Parameters<typeof configureBankLoanUi>[0]["getOffer"]>;
export type BankLoanOffer = ReturnType<BankLoanGetter>;

interface AppearancePreset {
  readonly label: string;
  readonly baseName: string;
  readonly color: string;
  readonly textColor: string;
}
interface AppearanceMeta extends AppearancePreset {
  readonly avatarGrid: FaceGrid | null;
}

export interface ClientSeat {
  id: string;
  name: string;
  color: string;
  textColor: string;
  cash: number;
  pos: number;
  clientId?: string;
  serverId?: string;
  roomPlayerId?: string;
  avatarGrid?: FaceGrid;
  online?: boolean;
  bankrupt?: boolean;
  spectating?: boolean;
  inDebt?: boolean;
  isHost?: boolean;
  bot?: boolean;
  jailFree?: number;
  bankLoanOffer?: BankLoanOffer;
  visualCash?: number;
  visualPos?: number;
}
interface AccountView extends Fields {
  id: string;
  username: string;
  displayName: string;
  color?: string;
  avatarGrid?: FaceGrid | null;
  createdAt?: string | null;
  isAdmin?: boolean;
  accountDeactivated?: boolean;
  deletionRequestedAt?: string | null;
  deletionDueAt?: string | null;
  deletionRequestId?: string | null;
  recoveryEmailVerified?: boolean;
  stats?: Readonly<Record<string, number>>;
  history?: readonly Fields[];
  matchHistory?: readonly Fields[];
  achievements?: readonly { readonly id: string; readonly unlockedAt?: string | null }[];
  privacy?: {
    readonly history?: string;
    readonly achievements?: string;
    readonly friendRequests?: string;
    readonly roomInvites?: string;
  };
}
interface AccountSession {
  sessionToken?: string;
  logoutToken?: string;
  account: AccountView;
}
interface TableSettings extends Record<string, unknown> {
  rulesProfile: "standard" | "advanced";
  playerFinance: boolean;
  maxPlayers: number;
  startingCash: number;
  vacationPool: boolean;
  trading: boolean;
  auction: boolean;
  doubleGo: boolean;
  noRentInJail: boolean;
  bankruptMode: string;
  bots: number;
  botBrain: "ai" | "no-ai";
  botDifficulty: "house" | "table" | "expert";
  bankLoans: boolean;
  bankLoanSeverity: "fair" | "predatory" | "extreme";
  items: boolean;
  itemRewards: boolean;
  bankAccountUpgrades: boolean;
  predictionMarket: boolean;
  globalEvents: boolean;
  casino: boolean;
  flights: boolean;
  market: boolean;
  rulesetOverrides: readonly Fields[];
  boardVariant: string;
  rulesetRevision: number;
  marketComplexity: "basic" | "margin" | "shorting" | "derivatives";
  globalEventDuration: number;
  globalEventMax: number;
}
interface ActivityNotice {
  readonly id: string;
  readonly text: string;
  readonly timestamp: number;
}

export interface ClientState {
  // Retain one mutable address across socket snapshots and every renderer.
  clientId: string;
  account: AccountSession | null;
  hostId: string | null;
  serverTiles: readonly Fields[];
  pendingRoomSettings: Fields | null;
  pendingRoomMeta: { roomName?: string; roomCode?: string; visibility?: RoomVisibility; boardVariant?: string } | null;
  suppressRoomUpdates: boolean;
  serverTimeOffset: number;
  connectionStatus?: ConnectionStatus;
  lastConnectionAnnouncement: string;
  previousTurnKey: string;
  phase: TurnState["phase"];
  roomEntryPending: boolean;
  roomEntryRequestId: string;
  roomPlayerId: string | null;
  roomCode: string;
  roomVisibility: RoomVisibility;
  boardVariant: string;
  ruleset: Fields | null;
  alias: string;
  appearance: AppearanceChoice;
  tableAppearanceOverride: AppearanceChoice | null;
  homeTab: HomeTab;
  themeId: string;
  themePopoverOpen: boolean;
  maintenance: MaintenanceSnapshot;
  profileTab: ProfileTab;
  setupTab: SlotChoice;
  profiles: SavedDesign[];
  achievementRecords: Map<string, string | null>;
  unlockedAchievements: Set<string>;
  profileSubject: ComputerProfileSubject | null;
  achievementFilter: string;
  achievementDateFilter: string;
  achievementRarityFilter: string;
  profileDraft: DesignDraft | null;
  editingProfileId: string | null;
  homeReturnView: "setup-return" | "home";
  players: ClientSeat[];
  turnIndex: number;
  dice: readonly number[];
  diceRollSequence: number;
  rolling: boolean;
  presentationBusy: boolean;
  debtRescueDismissed: boolean;
  busy: boolean;
  pendingAction: PendingTurn | null;
  turnStage: TurnState["turnStage"];
  pool: number;
  owners: Record<number, string>;
  highlight: number | null;
  selectedTile: number | null;
  tab: string;
  dealsFilter: string;
  activityMode: string;
  financeBankOpen: boolean;
  panelVisibility: { players: boolean; chat: boolean; rightRail: boolean; hud: "full" | "compact" };
  walletView: "account" | "items";
  flights: ReturnType<typeof projectFlights>;
  walletItemId: string | null;
  tradeWith: string | null;
  tradeCounterId: string | null;
  tradeAdjustId: string | null;
  tradeMyDeeds: Set<number>;
  tradeTheirDeeds: Set<number>;
  tradeMyCash: number;
  tradeTheirCash: number;
  houses: Record<number, number>;
  mortgaged: Record<number, boolean>;
  offers: readonly (Fields & { readonly id?: string })[];
  pendingTrade: Fields | null;
  voteKick: ReturnType<typeof projectVoteKick>;
  pendingBuyTile: number | null;
  sponsorship: Fields | null;
  auction: ReturnType<typeof projectAuction>;
  deedDetail: number | null;
  jail: Record<string, number>;
  roundNumber: number;
  gameStarted: boolean;
  serverGameStartedAt?: number;
  globalEvent: Fields | null;
  lastAnnouncedGlobalEventKey: string;
  globalEventAnnouncementRoomCode: string;
  globalEventAnnouncementGameStarted: boolean;
  globalEventVotePending: boolean;
  playerContractOffer: Fields | null;
  negotiationContractId: string | null;
  playerContracts: { readonly pending: Fields | null; readonly active: readonly Fields[] };
  social: {
    friends: readonly Fields[]; requests: readonly Fields[]; outgoing: readonly Fields[];
    invites: readonly Fields[]; notifications: readonly Fields[]; recentPlayers: readonly Fields[];
  };
  socialSearchResults: readonly RankingUser[];
  socialSearchQuery: string;
  socialSearchLoading?: boolean;
  socialSearchError?: string;
  socialLoading?: boolean;
  socialError?: string;
  socialStale?: boolean;
  socialTab: string;
  rulesSection: string;
  rulesIndexExpanded: boolean;
  leaderboard: LeaderboardState;
  rankingSearchQuery: string;
  rankingSearchResults: readonly RankingUser[];
  rankingSearchExpanded: boolean;
  rankingSearchLoading?: boolean;
  rankingSearchError?: string;
  economy: { readonly casino: Fields; readonly market: Fields } & Fields;
  economySnapshotStatus: EconomyStatus;
  selectedPlayer: Fields | null;
  selectedPlayerRelationship: string;
  selectedPlayerView: string;
  selectedPlayerHistory: readonly Fields[] | null;
  selectedPlayerHistoryScope: string;
  botStatus: Fields | null;
  botProviderStatus: ReturnType<typeof projectBotProviderStatus> | null;
  card: Fields | null;
  gameOver: { readonly winnerName: Parameters<GameplayHost["showGameOver"]>[0]; readonly winnerId: string | null; readonly endReason?: string | null } | null;
  finalPlacements: Record<string, number> | null;
  sound: boolean;
  music: boolean;
  quickJoin: boolean;
  settings: TableSettings;
  log: string[];
  activityNotices: ActivityNotice[];
  activityRoomCode: string;
  lastGameFeed: readonly unknown[];
  messages: ChatMessage[];
}

const presetAt = APPEARANCES as unknown as Readonly<Record<string, AppearancePreset | undefined>>;
const previewCash = [1420, 1680, 980] as const;

// Bots avoid the human's exact icon (color plus face): a custom face in a
// preset color leaves that preset available to the table.
function presetIdentityTakenBy(preset: AppearancePreset, selected: AppearanceMeta): boolean {
  if (String(preset.color).toLowerCase() !== String(selected.color).toLowerCase()) return false;
  return !selected.avatarGrid;
}

function buildPlayers(choiceIndex: AppearanceChoice, alias: string): ClientSeat[] {
  const selected = getAppearanceMeta(choiceIndex);
  // bots always come from the four preset appearances, minus whichever
  // preset exactly matches the human's pick
  const rest = typeof choiceIndex === "number"
    ? APPEARANCES.filter((_, i) => i !== choiceIndex)
    : APPEARANCES.filter((a) => !presetIdentityTakenBy(a, selected)).slice(0, 3);
  return [
    {
      id: "p1",
      name: (alias.trim() || selected.baseName).toUpperCase(),
      color: selected.color,
      textColor: selected.textColor,
      cash: 1500,
      pos: START_TILE_INDEX,
      online: true,
      spectating: false,
      jailFree: 0,
      avatarGrid: selected.avatarGrid || undefined,
    },
    ...rest.slice(0, 3).map((a, i) => ({
      id: `p${i + 2}`,
      name: a.baseName,
      color: a.color,
      textColor: a.textColor,
      cash: previewCash[i]!,
      pos: START_TILE_INDEX,
      online: i !== 2,
      bot: true,
      jailFree: 0,
      spectating: false,
    })),
  ];
}

function saveUnlockedAchievements(): void {
  try { localStorage.setItem(ACHIEVEMENT_STORAGE_KEY, JSON.stringify({ version: 2, records: Object.fromEntries(state.achievementRecords) })); } catch { /* storage unavailable */ }
}

function upsertProfile(profile: unknown): SavedDesign | "limit" | null {
  const clean = sanitizeProfile(profile);
  if (!clean) return null;
  const lib = state.profiles.slice();
  const idx = lib.findIndex((p) => p.id === clean.id);
  if (idx >= 0) {
    lib[idx] = clean;
  } else {
    if (lib.length >= MAX_PROFILES) return "limit";
    lib.push(clean);
  }
  state.profiles = lib;
  saveProfilesToStorage(lib);
  return clean;
}

function deleteProfile(id: string): void {
  state.profiles = state.profiles.filter((p) => p.id !== id);
  saveProfilesToStorage(state.profiles);
  // If the active design was removed, fall back deterministically and persist
  // the fallback so home, account, and the next lobby share one source of truth.
  if (state.appearance === id) {
    state.appearance = state.profiles[0]?.id || 0;
    saveActiveDesignId(state.appearance);
  }
  if (state.tableAppearanceOverride === id) state.tableAppearanceOverride = null;
}

function getProfileById(id: string): SavedDesign | null {
  return state.profiles.find((p) => p.id === id) || null;
}

/** Returns display metadata for a setup-overlay appearance choice.
 *  `choice` is either a numeric APPEARANCES index or a profile id string. */
function getAppearanceMeta(choice: AppearanceChoice): AppearanceMeta {
  if (typeof choice === "string") {
    const p = getProfileById(choice);
    if (p) {
      return {
        label: "CUSTOM",
        baseName: "PLAYER",
        color: p.color,
        textColor: p.color,
        avatarGrid: p.avatarGrid,
      };
    }
  }
  const a = presetAt[choice] || APPEARANCES[0]!;
  return { label: a.label, baseName: a.baseName, color: a.color, textColor: a.textColor, avatarGrid: null };
}

function saveAccountSession(session: AccountSession | null): void {
  state.account = session;
  persistAccountSession(session);
}

function loadClientId(): string {
  try {
    return sessionStorage.getItem("poorup-client-id") || "";
  } catch {
    return "";
  }
}

// Parlor Patrol was removed: delete what it saved in this browser. The loader
// already skips its badges, so writing the guest records back drops them.
function isRetiredPatrolKey(key: string): boolean {
  return key === "poorup.parlor-patrol.best.v1" || key === "poorup.night-shift.best.v1" || key.startsWith("poorup.night-shift.pending.v1.");
}

function deleteRetiredPatrolStorage(records: Map<string, string | null>): void {
  for (const name of ["localStorage", "sessionStorage"] as const) {
    try {
      const storage = globalThis[name];
      for (let index = storage.length - 1; index >= 0; index -= 1) {
        const key = storage.key(index);
        if (key && isRetiredPatrolKey(key)) storage.removeItem(key);
      }
    } catch { /* storage unavailable */ }
  }
  try {
    const saved = localStorage.getItem(ACHIEVEMENT_STORAGE_KEY) || "";
    if (/"(patrol-rookie|patrol-regular|patrol-ace|clean-run)"/.test(saved)) {
      localStorage.setItem(ACHIEVEMENT_STORAGE_KEY, JSON.stringify({ version: 2, records: Object.fromEntries(records) }));
    }
  } catch { /* storage unavailable */ }
}

const initialAchievementRecords: Map<string, string | null> = loadAchievementRecords();
deleteRetiredPatrolStorage(initialAchievementRecords);

const state: ClientState = {
  // Per-tab session id: sessionStorage survives reloads but is fresh for
  // every tab, so two tabs cannot share (and hijack) one seat.
  clientId: loadClientId() || `client-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  account: loadAccountSession(),
  hostId: null,
  serverTiles: [],
  pendingRoomSettings: null,
  pendingRoomMeta: null,
  suppressRoomUpdates: false,
  // Server-minus-local clock skew (ms), refreshed from every snapshot's
  // serverTime so auction deadlines survive a skewed local clock.
  serverTimeOffset: 0,
  lastConnectionAnnouncement: "",
  previousTurnKey: "",
  phase: "home", // home | setup | lobby | playing
  roomEntryPending: false,
  roomEntryRequestId: "",
  roomPlayerId: null,
  roomCode: "",
  roomVisibility: "private",
  boardVariant: "standard-40",
  ruleset: null,
  alias: loadGuestAlias(),
  appearance: 0,
  tableAppearanceOverride: null, // optional one-table override; null inherits active design
  homeTab: "play",          // play | rooms | profile
  themeId: DEFAULT_THEME_ID, // client-only visual preference
  themePopoverOpen: false,
  maintenance: {
    mode: "normal",
    lockout: false,
    message: "",
    releaseId: "",
    drainDeadline: null,
    activeRounds: 0,
    bypass: false,
  },
  profileTab: "overview",   // overview | stats | designs | history | account
  setupTab: "preset",         // "preset" | "custom": which tab is showing in the setup grid
  profiles: loadProfiles(),   // persisted array of saved player designs
  achievementRecords: initialAchievementRecords,
  unlockedAchievements: new Set(initialAchievementRecords.keys()),
  profileSubject: null,       // a computer player shown on the profile page; null for the signed-in player
  achievementFilter: "all",
  achievementDateFilter: "all",
  achievementRarityFilter: "all",
  profileDraft: null,         // working copy while the profile editor is open
  editingProfileId: null,     // id of profile being edited (null = brand new)
  homeReturnView: "home",     // where the profile editor's back button should return to
  players: buildPlayers(0, "MARLOWE"),
  turnIndex: 0,
  dice: [3, 5],
  diceRollSequence: 0,
  rolling: false,
  presentationBusy: false,
  debtRescueDismissed: false,
  busy: false,
  // A local action stays locked until its acknowledgement or timeout. A
  // server snapshot alone is not proof that the request was accepted.
  pendingAction: null,
  turnStage: "roll", // roll | end; landing actions happen before explicit end
  pool: 0,
  owners: {},
  highlight: null,
  selectedTile: null,
  // Right-rail intent. Legacy values are normalized by the renderer so a
  // reconnect or an older saved tab cannot strand the player on a dead view.
  tab: "holdings",
  dealsFilter: "needs-you",
  activityMode: "indexes",
  financeBankOpen: false,
  panelVisibility: {
    players: true,
    chat: true,
    rightRail: true,
    hud: "full",
  },
  walletView: "account",
  flights: { enabled: false, defaultFare: 100, maxFee: 200, options: [] }, // priced flight options for the local player, from the server
  walletItemId: null,
  tradeWith: null,
  tradeCounterId: null,
  tradeAdjustId: null,
  tradeMyDeeds: new Set<number>(),
  tradeTheirDeeds: new Set<number>(),
  tradeMyCash: 0,
  tradeTheirCash: 0,
  houses: {},      // { [tileId]: 0..4 | 5(hotel) }
  mortgaged: {},   // { [tileId]: true }
  offers: [],      // pending trade offers from bots to humans
  pendingTrade: null,
  voteKick: null,
  pendingBuyTile: null, // tile the human must resolve (buy/auction) before ending
  sponsorship: null,    // optional escrowed contribution flow for the open purchase
  auction: null,        // live auction state object
  deedDetail: null,     // tile index currently open in the deed/house manager
  jail: {},             // { playerId: turnsRemaining }
  roundNumber: 0,
  // `roundNumber` restarts at one for every rematch; retain the started
  // transition so stale game-over state cannot survive a new game.
  gameStarted: false,
  globalEvent: null,
  lastAnnouncedGlobalEventKey: "",
  globalEventAnnouncementRoomCode: "",
  globalEventAnnouncementGameStarted: false,
  globalEventVotePending: false,
  playerContractOffer: null,
  negotiationContractId: null,
  playerContracts: { pending: null, active: [] },
  social: { friends: [], requests: [], outgoing: [], invites: [], notifications: [], recentPlayers: [] },
  socialSearchResults: [],
  socialSearchQuery: "",
  socialTab: "friends",
  rulesSection: "start-here",
  rulesIndexExpanded: false,
  leaderboard: { metric: "wins", scope: "all", rows: [], snapshots: {}, generatedAt: null, loading: false, error: "", requestId: 0, page: 0 },
  rankingSearchQuery: "",
  rankingSearchResults: [],
  rankingSearchExpanded: false,
  economy: { casino: { enabled: false, maxBet: 500, lastResult: null, net: 0 }, market: { enabled: false, round: 0, feeRate: 0.02, quotes: {}, positions: {} } },
  economySnapshotStatus: "unknown", // unknown | fresh | stale
  selectedPlayer: null,
  selectedPlayerRelationship: "none",
  selectedPlayerView: "profile",
  selectedPlayerHistory: null,
  selectedPlayerHistoryScope: "all",
  botStatus: null,
  botProviderStatus: null,
  card: null,           // { tile, ev, kind } modal reveal
  gameOver: null,       // { winnerName, winnerId, summary[] } end screen
  finalPlacements: null,
  sound: loadSoundPreference(), // global effects toggle
  // Canonical global soundtrack preference. The hidden theme-music runtime
  // mirrors this value but never owns or replaces it (including across tabs).
  music: loadMusicPreference(),
  quickJoin: false,     // "quick table" uses all-default rules
  settings: {
    rulesProfile:    "standard",
    playerFinance:   false,
    maxPlayers:      4,       // 2 – 4
    startingCash:    1500,    // 1000 / 1500 / 2000 / 3000
    vacationPool:    false,   // free-parking jackpot on/off
    trading:         true,    // trading on/off
    auction:         true,    // auction unowned deeds on/off
    doubleGo:        false,   // $400 for landing exactly on GO
    noRentInJail:    false,   // owner can't collect while visiting
    bankruptMode:    "elim",  // legacy snapshot key; bankruptcy always eliminates/spectates
    bots:            0,        // reserved CPU seats; bot turns are added separately
    botBrain:        "ai",    // "ai" | "no-ai" (legacy "auto" normalizes to "ai")
    botDifficulty:   "table", // "house" | "table" | "expert"
    bankLoans:       false,
    bankLoanSeverity: "predatory",
    items:           false,
    itemRewards:     false,
    bankAccountUpgrades: false,
    predictionMarket: false,
    globalEvents:    false,
    casino:          false,
    flights:         false,
    market:          false,
    rulesetOverrides: [],
    boardVariant:    "standard-40",
    rulesetRevision: 1,
    marketComplexity: "basic",
    globalEventDuration: 5,
    globalEventMax:  1,
  },
  log: ["WAITING FOR GAME. CHOOSE YOUR APPEARANCE."],
  activityNotices: [],
  activityRoomCode: "",
  lastGameFeed: [],
  messages: [],
};

if (state.profiles.length) {
  state.appearance = loadActiveDesignId(state.profiles);
  state.alias = loadGuestAlias();
  state.players = buildPlayers(state.appearance, state.alias);
}
if (state.account) {
  state.alias = state.account.account.displayName;
  state.players = buildPlayers(state.appearance, state.alias);
}

try { sessionStorage.setItem("poorup-client-id", state.clientId); } catch { /* storage unavailable */ }

function activeAppearance(): AppearanceChoice {
  return state.tableAppearanceOverride ?? state.appearance;
}

function syncLocalAppearance(): void {
  const self = state.players.find((player) => player.id === "p1" || player.clientId === state.clientId);
  if (!self) return;
  const meta = getAppearanceMeta(activeAppearance());
  self.color = meta.color;
  self.textColor = meta.textColor;
  self.avatarGrid = meta.avatarGrid || undefined;
}

export {
  state,
  activeAppearance,
  syncLocalAppearance,
  saveAccountSession,
  buildPlayers,
  getProfileById,
  getAppearanceMeta,
  upsertProfile,
  deleteProfile,
  saveUnlockedAchievements,
};

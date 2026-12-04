// CLIENT SANITIZE: profile / account / preference storage layer.
// Pure localStorage readers and writers; runtime state lives in
// clientState.js, which consumes these helpers at boot.
import { FACE_SIZE } from "../public/clientSprites.js";
import type { AppearanceChoice } from "../client-v2/src/desktop/lobbySetup.js";
import type { SavedDesign } from "../client-v2/src/desktop/profileDesigns.js";

type Fields = Readonly<Record<string, unknown>>;
type Pixel = string | null;
type DesignId = Pick<SavedDesign, "id">;
interface LocalOwnedStorage {
  readonly length: number;
  key(index: number): unknown;
  removeItem(key: string): void;
}
export interface SanitizedProfile extends SavedDesign {
  readonly designName: string;
  readonly avatarGrid: readonly (readonly Pixel[])[];
}
type AccountIdentity = Fields & { readonly id: string; readonly username: string };
type AccountAchievement = Fields & { readonly id: string };

const PROFILE_KEY = "poorup.profile.v1";   // legacy single profile
const LIBRARY_KEY = "poorup.profiles.v1";  // array of saved profiles
const ACCOUNT_SESSION_KEY = "poorup.account.session.v1";
const GUEST_ALIAS_KEY = "poorup.guest.alias.v1";
const ACTIVE_DESIGN_KEY = "poorup.active-design.v1";
const SOUND_KEY = "poorup.sound.enabled.v1";
const MUSIC_KEY = "poorup.music.enabled.v1";
const POORUP_STORAGE_PREFIX = "poorup.";

const APPEARANCES = [
  { label: "CRIMSON", baseName: "MARLOWE", color: "#d74438", textColor: "#d74438" },
  { label: "COBALT", baseName: "VESPER", color: "#286ea1", textColor: "#3c8bc3" },
  { label: "AMBER", baseName: "SOLOMON", color: "#d9a62f", textColor: "#d9a62f" },
  { label: "VERDANT", baseName: "JUNIPER", color: "#35a653", textColor: "#35a653" },
];

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

function hexColor(value: unknown): string | null {
  const color = String(value || "");
  return HEX_COLOR.test(color) ? color : null;
}

function cleanDesignName(source: Fields): string {
  const raw = source.designName || source.name || "PLAYER";
  return String(raw).toUpperCase().slice(0, 12) || "PLAYER";
}

function hasValidGridRows(grid: unknown): grid is readonly (readonly unknown[])[] {
  if (!Array.isArray(grid)) return false;
  return grid.every((row: unknown) => Array.isArray(row));
}

function sanitizeGridCell(row: readonly unknown[] | undefined, x: number): Pixel {
  const value = row?.[x];
  if (typeof value !== "string") return null;
  return hexColor(value);
}

function buildFaceGrid(rows: readonly (readonly unknown[])[]): Pixel[][] {
  return Array.from({ length: FACE_SIZE }, (_, y) =>
    Array.from({ length: FACE_SIZE }, (_, x) => sanitizeGridCell(rows[y], x)),
  );
}

// Profile ids are written into markup attributes, so only the shape this
// client mints (pf_ plus a short base-36 suffix) is kept; anything else gets a fresh id.
const PROFILE_ID_RE = /^pf_[a-z0-9]{1,24}$/;
function cleanProfileId(id: unknown): string {
  if (typeof id === "string" && PROFILE_ID_RE.test(id)) return id;
  return `pf_${Math.random().toString(36).slice(2, 9)}`;
}

function sanitizeProfile(p: unknown): SanitizedProfile | null {
  if (!isRecord(p)) return null;
  const color = hexColor(p.color);
  if (!color) return null;
  if (!hasValidGridRows(p.avatarGrid)) return null;
  return {
    id: cleanProfileId(p.id),
    designName: cleanDesignName(p),
    color,
    avatarGrid: buildFaceGrid(p.avatarGrid),
  };
}

function profileDesignName(profile: unknown): string {
  const source = asFields(profile);
  return String(source?.designName || source?.name || "PLAYER").trim().toUpperCase().slice(0, 12) || "PLAYER";
}

function parseStoredLibrary(raw: string | null): SanitizedProfile[] {
  if (!raw) return [];
  const arr: unknown = JSON.parse(raw);
  if (!Array.isArray(arr)) return [];
  const rows: readonly unknown[] = arr;
  return rows.map(sanitizeProfile).filter(profile => profile !== null);
}

function migrateLegacyProfile(): SanitizedProfile[] {
  try {
    const legacy = sanitizeProfile(JSON.parse(localStorage.getItem(PROFILE_KEY) || "null"));
    if (!legacy) return [];
    saveProfilesToStorage([legacy]);
    localStorage.removeItem(PROFILE_KEY);
    return [legacy];
  } catch { /* ignore */ }
  return [];
}

function loadProfiles(): SanitizedProfile[] {
  let library: SanitizedProfile[] = [];
  try {
    library = parseStoredLibrary(localStorage.getItem(LIBRARY_KEY));
  } catch { /* ignore */ }
  if (library.length) return library;
  return migrateLegacyProfile();
}

function presetDesignIndex(raw: string): number {
  if (!/^\d+$/.test(raw)) return -1;
  const preset = Number(raw);
  if (preset < 0 || preset >= APPEARANCES.length) return -1;
  return preset;
}

function loadActiveDesignId(profiles: readonly DesignId[] = []): AppearanceChoice {
  let raw = "";
  try { raw = String(localStorage.getItem(ACTIVE_DESIGN_KEY) || ""); } catch { /* storage unavailable */ }
  const preset = presetDesignIndex(raw);
  if (preset >= 0) return preset;
  if (raw && profiles.some((profile) => profile.id === raw)) return raw;
  return profiles[0]?.id || 0;
}

function saveActiveDesignId(choice: AppearanceChoice): void {
  try { localStorage.setItem(ACTIVE_DESIGN_KEY, String(choice)); } catch { /* storage unavailable */ }
}

// A design counts as saved once the player has confirmed one as their active design.
function hasSavedActiveDesign(profiles: readonly DesignId[] = []): boolean {
  let raw = "";
  try { raw = String(localStorage.getItem(ACTIVE_DESIGN_KEY) || ""); } catch { /* storage unavailable */ }
  if (presetDesignIndex(raw) >= 0) return true;
  return Boolean(raw) && profiles.some((profile) => profile.id === raw);
}

function loadSoundPreference(): boolean {
  try { return localStorage.getItem(SOUND_KEY) === "1"; } catch { return false; }
}

function saveSoundPreference(enabled: boolean): void {
  try { localStorage.setItem(SOUND_KEY, enabled ? "1" : "0"); } catch { /* storage unavailable */ }
}

function loadMusicPreference(): boolean {
  try { return localStorage.getItem(MUSIC_KEY) === "1"; } catch { return false; }
}

function saveMusicPreference(enabled: boolean): void {
  try { localStorage.setItem(MUSIC_KEY, enabled ? "1" : "0"); } catch { /* storage unavailable */ }
}

function loadGuestAlias(): string {
  try {
    return String(localStorage.getItem(GUEST_ALIAS_KEY) || "").trim().toUpperCase().slice(0, 12);
  } catch {
    return "";
  }
}

function saveGuestAlias(alias: unknown): string {
  const value = String(alias || "").trim().toUpperCase().slice(0, 12);
  try {
    if (value) localStorage.setItem(GUEST_ALIAS_KEY, value);
    else localStorage.removeItem(GUEST_ALIAS_KEY);
  } catch { /* storage unavailable */ }
  return value;
}

const ACCOUNT_FALLBACK_COLOR = "#d74438";
const HISTORY_VISIBILITY = ["public", "friends", "private"] as const;
const REQUEST_VISIBILITY = ["everyone", "friends", "nobody"] as const;

function isRecord(value: unknown): value is Fields {
  return value !== null && typeof value === "object";
}

function asFields(value: unknown): Fields | undefined {
  return isRecord(value) ? value : undefined;
}

function statCount(source: Fields | undefined, key: string): number {
  return Number(source?.[key]) || 0;
}

function cleanAccountStats(raw: unknown) {
  const stats = asFields(raw);
  return {
    gamesPlayed: statCount(stats, "gamesPlayed"),
    wins: statCount(stats, "wins"),
    bankruptcies: statCount(stats, "bankruptcies"),
    auctionWins: statCount(stats, "auctionWins"),
    rentCollected: statCount(stats, "rentCollected"),
    eventSurvival: statCount(stats, "eventSurvival"),
    casinoNet: statCount(stats, "casinoNet"),
    marketProfit: statCount(stats, "marketProfit"),
    playerLoansGiven: statCount(stats, "playerLoansGiven"),
    playerLoansRepaid: statCount(stats, "playerLoansRepaid"),
    playerLoanDefaults: statCount(stats, "playerLoanDefaults"),
    equityDeals: statCount(stats, "equityDeals"),
    bankLoansTaken: statCount(stats, "bankLoansTaken"),
    bankLoanRepayments: statCount(stats, "bankLoanRepayments"),
    bankLoanDefaults: statCount(stats, "bankLoanDefaults"),
    patrolBest: statCount(stats, "patrolBest"),
    patrolAceRuns: statCount(stats, "patrolAceRuns"),
    patrolVerifiedBest: statCount(stats, "patrolVerifiedBest"),
    patrolVerifiedAceRuns: statCount(stats, "patrolVerifiedAceRuns"),
  };
}

function historyPlayedAt(entry: Fields): string | null {
  if (typeof entry.playedAt === "string") return entry.playedAt;
  return null;
}

function historyResult(entry: Fields): "WIN" | "ROUND" {
  if (entry.result === "WIN") return "WIN";
  return "ROUND";
}

function historyWon(entry: Fields): boolean {
  if (entry.won === true) return true;
  return entry.result === "WIN";
}

function historyCount(value: unknown): number {
  return Math.max(0, Number(value) || 0);
}

function cleanHistoryEntry(entry: Fields) {
  return {
    playedAt: historyPlayedAt(entry),
    result: historyResult(entry),
    won: historyWon(entry),
    endingCash: historyCount(entry.endingCash),
    properties: historyCount(entry.properties),
  };
}

function cleanAccountHistory(history: unknown) {
  if (!Array.isArray(history)) return [];
  const rows: readonly unknown[] = history;
  return rows.filter(isRecord).slice(0, 50).map(cleanHistoryEntry);
}

function cleanMatchHistory(history: unknown): Fields[] {
  if (!Array.isArray(history)) return [];
  const rows: readonly unknown[] = history;
  return rows.filter(isRecord).slice(0, 50);
}

function isAchievementEntry(entry: unknown): entry is AccountAchievement {
  return isRecord(entry) && typeof entry.id === "string";
}

function cleanAchievementEntry(entry: AccountAchievement) {
  return {
    id: entry.id,
    unlockedAt: typeof entry.unlockedAt === "string" ? entry.unlockedAt : null,
  };
}

function cleanAccountAchievements(achievements: unknown) {
  if (!Array.isArray(achievements)) return [];
  const rows: readonly unknown[] = achievements;
  return rows.filter(isAchievementEntry).slice(0, 100).map(cleanAchievementEntry);
}

function privacyHistory(privacy: Fields | undefined) {
  return HISTORY_VISIBILITY.find(value => value === privacy?.history) ?? "friends";
}

function privacyAchievements(privacy: Fields | undefined) {
  if (privacy?.achievements === "private") return "private";
  return "friends";
}

function privacyRequests(privacy: Fields | undefined) {
  return REQUEST_VISIBILITY.find(value => value === privacy?.friendRequests) ?? "everyone";
}

function privacyInvites(privacy: Fields | undefined) {
  if (privacy?.roomInvites === "nobody") return "nobody";
  return "friends";
}

function cleanAccountPrivacy(raw: unknown) {
  const privacy = asFields(raw);
  return {
    history: privacyHistory(privacy),
    achievements: privacyAchievements(privacy),
    friendRequests: privacyRequests(privacy),
    roomInvites: privacyInvites(privacy),
  };
}

function accountDisplayName(account: AccountIdentity): string {
  const raw = account.displayName || account.username;
  // Counted by code point so a cut never leaves half of a surrogate pair.
  return Array.from(String(raw)).slice(0, 18).join("");
}

function cleanCreatedAt(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function accountAvatarGrid(grid: unknown): Pixel[][] | null {
  if (!hasValidGridRows(grid)) return null;
  return grid.map(row => row.map(cell => typeof cell === "string" ? hexColor(cell)?.toLowerCase() ?? null : null));
}

function sanitizedAccount(account: AccountIdentity) {
  return {
    id: account.id,
    username: account.username,
    displayName: accountDisplayName(account),
    createdAt: cleanCreatedAt(account.createdAt),
    color: hexColor(account.color) ?? ACCOUNT_FALLBACK_COLOR,
    avatarGrid: accountAvatarGrid(account.avatarGrid),
    stats: cleanAccountStats(account.stats),
    history: cleanAccountHistory(account.history),
    matchHistory: cleanMatchHistory(account.matchHistory),
    achievements: cleanAccountAchievements(account.achievements),
    privacy: cleanAccountPrivacy(account.privacy),
    isAdmin: account.isAdmin === true,
    accountDeactivated: account.accountDeactivated === true,
    deletionRequestedAt: cleanCreatedAt(account.deletionRequestedAt),
    deletionDueAt: cleanCreatedAt(account.deletionDueAt),
    deletionRequestId: typeof account.deletionRequestId === "string" ? account.deletionRequestId.slice(0, 100) : null,
    recoveryEmailVerified: account.recoveryEmailVerified === true,
  };
}

function hasAccountIdentity(value: unknown): value is AccountIdentity {
  return isRecord(value) && typeof value.id === "string" && typeof value.username === "string";
}

function sanitizeAccountSession(value: unknown) {
  if (!isRecord(value)) return null;
  if (value.sessionToken !== undefined && typeof value.sessionToken !== "string") return null;
  const account = value.account;
  if (!hasAccountIdentity(account)) return null;
  return { sessionToken: typeof value.sessionToken === "string" ? value.sessionToken : "", account: sanitizedAccount(account) };
}

function persistAccountSession(session: unknown): void {
  try {
    const sanitized = sanitizeAccountSession(session);
    if (sanitized) localStorage.setItem(ACCOUNT_SESSION_KEY, JSON.stringify({ account: sanitized.account }));
    else localStorage.removeItem(ACCOUNT_SESSION_KEY);
  } catch { /* storage unavailable */ }
}

function loadAccountSession() {
  try {
    const session = sanitizeAccountSession(JSON.parse(localStorage.getItem(ACCOUNT_SESSION_KEY) || "null"));
    if (!session) return null;
    const cookieSession = { sessionToken: "", account: session.account };
    // Migrate legacy snapshots and keep only the non-secret account view.
    persistAccountSession(cookieSession);
    return cookieSession;
  } catch {
    return null;
  }
}

function saveProfilesToStorage(library: readonly SavedDesign[]): void {
  try {
    localStorage.setItem(LIBRARY_KEY, JSON.stringify(library));
  } catch { /* ignore */ }
}

/** Remove only keys owned by Poorup. Unrelated applications sharing the same
 * origin retain their storage entries. */
export function clearLocalPlayerData(storage: LocalOwnedStorage | null | undefined = globalThis.localStorage): string[] {
  if (!storage || typeof storage.length !== "number") return [];
  const removed: string[] = [];
  for (let index = storage.length - 1; index >= 0; index -= 1) {
    let key: unknown;
    try { key = storage.key(index); } catch { continue; }
    if (typeof key !== "string" || !key.startsWith(POORUP_STORAGE_PREFIX)) continue;
    try {
      storage.removeItem(key);
      removed.push(key);
    } catch {
      // Storage can be disabled or quota-bound. Keep clearing other keys.
    }
  }
  return removed;
}

const MAX_PROFILES = 4;

export {
  APPEARANCES,
  ACCOUNT_SESSION_KEY,
  sanitizeProfile,
  profileDesignName,
  loadProfiles,
  saveProfilesToStorage,
  loadActiveDesignId,
  saveActiveDesignId,
  hasSavedActiveDesign,
  loadSoundPreference,
  saveSoundPreference,
  loadMusicPreference,
  saveMusicPreference,
  loadGuestAlias,
  saveGuestAlias,
  sanitizeAccountSession,
  loadAccountSession,
  persistAccountSession,
  MAX_PROFILES,
};

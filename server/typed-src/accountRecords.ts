// Account record shape: sanitizers, normalisers, and the public and private
// views of an account.
import { USERNAME_RE, clippedList, nonNegative, num } from './accountShared.js';
import { sanitizePendingPatrolAchievementSettlements } from './accountPatrol.js';
import { cleanPlayerName, isReservedName } from '../nicknamePolicy.js';
import { sanitizeMatch } from './matchStore.js';
import type { AccountPrivacy, AccountRecord, AccountStats, AchievementRecord, AvatarGrid, MatchRecord } from './accountTypes.js';

type Data = Record<string, unknown>;

// The store historically accepted every truthy legacy record with a valid
// unique username. Type the trusted envelope at that boundary, then keep
// normalizing its loose optional fields below without rejecting old saves.
type LoadableAccount = Data & Pick<AccountRecord, 'id' | 'username' | 'passwordHash' | 'passwordSalt' | 'createdAt'>;

interface HistoryEntryView {
  matchId: string | null;
  playedAt: string | null;
  result: 'WIN' | 'ROUND';
  won: boolean;
  endingCash: number;
  properties: number;
}

type PublicHistoryEntry = Omit<HistoryEntryView, 'endingCash'>;

function accountFields(value: unknown): Data | undefined {
  // Field reads use optional chaining where the legacy code did. This view
  // deliberately makes no assumptions about values read from persisted JSON.
  return value == null ? undefined : value as Data;
}

const COLOR_RE = /^#[0-9a-f]{6}$/i;

const FACE_SIZE = 8;

export function loadableAccount(handle: string, account: unknown, accounts: Pick<Map<string, unknown>, 'has'>): account is LoadableAccount {
  return Boolean(account) && USERNAME_RE.test(handle) && !accounts.has(handle);
}

export function profileAccountId(accountOrId: unknown) {
  if (typeof accountOrId === 'string') return accountOrId;
  return (accountOrId as { id?: string } | null | undefined)?.id;
}

export function applyProfilePatch(account: AccountRecord, input: unknown) {
  const patch = input as Data;
  if (patch.displayName != null) account.displayName = normalizeDisplayName(patch.displayName, account.username);
  if (patch.color != null) account.color = normalizeColor(patch.color, account.color);
  if (patch.avatarGrid != null) account.avatarGrid = sanitizeAvatarGrid(patch.avatarGrid);
  if (patch.privacy && typeof patch.privacy === 'object') account.privacy = sanitizePrivacy({ ...account.privacy, ...patch.privacy });
}

export function normalizeUsername(value: unknown) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

export function normalizeDisplayName(value: unknown, fallback = 'PLAYER') {
  const name = cleanPlayerName(value, 18);
  if (name && !isReservedName(name)) return name;
  // The fallback is the username, which grandfathered accounts may have chosen
  // as a reserved label; it must not become the worn name either.
  return isReservedName(String(fallback)) ? `${fallback}_1` : fallback;
}

export function normalizeColor(value: unknown, fallback = '#d74438') {
  return COLOR_RE.test(String(value || '')) ? String(value).toLowerCase() : fallback;
}

export function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

export function sanitizeAvatarGrid(value: unknown): AvatarGrid {
  if (!Array.isArray(value)) return null;
  return Array.from({ length: FACE_SIZE }, (_, y) =>
    Array.from({ length: FACE_SIZE }, (_, x) => {
      const cell = value[y]?.[x];
      return typeof cell === 'string' && COLOR_RE.test(cell) ? cell.toLowerCase() : null;
    }),
  );
}

const stringOrNull = (value: unknown) => (typeof value === 'string' ? value : null);

function historyEntryView(entry: Data): HistoryEntryView {
  return {
    matchId: stringOrNull(entry.matchId),
    playedAt: stringOrNull(entry.playedAt),
    result: entry.result === 'WIN' ? 'WIN' : 'ROUND',
    won: entry.won === true || entry.result === 'WIN',
    endingCash: nonNegative(entry.endingCash),
    properties: nonNegative(entry.properties),
  };
}

export function sanitizeHistory(value: unknown): HistoryEntryView[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((entry): entry is Data => entry && typeof entry === 'object')
    .slice(0, 50)
    .map(historyEntryView);
}

// Match history is capped for profile payloads, but settlement idempotency cannot share that
// window: an old match can be replayed after it leaves the visible list. Keep a durable,
// private ledger of recent match ids that already contributed account stats.
const RECORDED_MATCH_ID_LIMIT = 500;

export function sanitizeRecordedMatchIds(value: unknown, legacyHistory: unknown[] = []) {
  const source = Array.isArray(value) ? value : legacyHistory.map(entry => accountFields(entry)?.matchId);
  // The ledger is copied into every accounts.json rewrite, so it keeps only the
  // newest ids. A replay older than that window is not recognised.
  return [...new Set(source
    .filter((entry): entry is string => typeof entry === 'string' && Boolean(entry.trim()))
    .map(entry => entry.trim().slice(0, 80)))].slice(-RECORDED_MATCH_ID_LIMIT);
}

function publicHistory(history: unknown, includePrivateHistory: boolean): PublicHistoryEntry[] {
  const sanitized = sanitizeHistory(history);
  if (includePrivateHistory) return sanitized;
  return sanitized.map(({ matchId, playedAt, result, won, properties }) => ({ matchId, playedAt, result, won, properties }));
}

export function publicAchievements(account: AccountRecord, includePrivateHistory: boolean) {
  if (!includePrivateHistory && ['private', 'friends'].includes(account.privacy?.achievements)) return [];
  const entries = Array.isArray(account.achievements) ? account.achievements : [];
  return entries.map(entry => ({ id: entry.id, unlockedAt: entry.unlockedAt || null })).slice(0, 100);
}

export function publicPlayerStats(stats: AccountStats = {}) {
  const gamesPlayed = num(stats.gamesPlayed);
  const wins = num(stats.wins);
  return {
    gamesPlayed,
    wins,
    winRate: gamesPlayed ? Math.round((wins / gamesPlayed) * 100) : 0,
    eventSurvival: num(stats.eventSurvival)
  };
}

function buildPublicAccountBase(account: AccountRecord, includePrivateHistory: boolean) {
  return {
    id: account.id,
    username: account.username,
    displayName: account.displayName,
    color: account.color,
    avatarGrid: account.avatarGrid,
    stats: { ...account.stats },
    history: publicHistory(account.history, includePrivateHistory),
    achievements: publicAchievements(account, includePrivateHistory),
    achievementsPrivate: account.privacy?.achievements === 'private',
    privacy: sanitizePrivacy(account.privacy),
    recentClearedAt: account.recentClearedAt || null,
    accountDeactivated: account.accountDeactivated === true,
    createdAt: account.createdAt,
  };
}

function applyPrivateAccountFields(target: ReturnType<typeof buildPublicAccountBase> & {
  matchHistory?: unknown[];
  deletionRequestedAt?: unknown;
  deletionDueAt?: unknown;
  deletionRequestId?: unknown;
  recoveryEmail?: unknown;
  recoveryEmailVerified?: boolean;
}, account: AccountRecord, includePrivateHistory: boolean) {
  if (includePrivateHistory) {
    target.matchHistory = clippedList(account.matchHistory, 50);
    target.deletionRequestedAt = account.deletionRequestedAt || null;
    target.deletionDueAt = account.deletionDueAt || null;
    target.deletionRequestId = account.deletionRequestId || null;
    target.recoveryEmail = account.recoveryEmail || null;
    target.recoveryEmailVerified = account.recoveryEmailVerified === true;
  } else {
    target.deletionRequestedAt = null;
    target.deletionDueAt = null;
    target.deletionRequestId = null;
    target.recoveryEmail = null;
    target.recoveryEmailVerified = false;
  }
}

type PublicAccountView = Parameters<typeof applyPrivateAccountFields>[0];
export function publicAccount(account: AccountRecord, includePrivateHistory?: boolean): PublicAccountView;
export function publicAccount(account: AccountRecord | null | undefined, includePrivateHistory?: boolean): PublicAccountView | null;
export function publicAccount(account: AccountRecord | null | undefined, includePrivateHistory = true) {
  if (!account) return null;
  const base: PublicAccountView = buildPublicAccountBase(account, includePrivateHistory);
  applyPrivateAccountFields(base, account, includePrivateHistory);
  return base;
}

// The one authoritative list of per-account stat counters, in the shape
// order the on-disk format has always used. Loaded records, fresh
// registrations and any future store all funnel through this table.
const STATS_KEYS = [
  'gamesPlayed', 'wins', 'bankruptcies', 'auctionWins', 'rentCollected',
  'eventSurvival', 'casinoNet', 'marketProfit', 'playerLoansGiven',
  'playerLoansRepaid', 'playerLoanDefaults', 'equityDeals', 'bankLoansTaken',
  'bankLoanRepayments', 'bankLoanDefaults', 'patrolBest', 'patrolAceRuns', 'patrolVerifiedBest', 'patrolVerifiedAceRuns'
];

export function sanitizeStats(stats: unknown) {
  const clean: AccountStats = {};
  STATS_KEYS.forEach((key) => {
    clean[key] = Number(accountFields(stats)?.[key]) || 0;
  });
  return clean;
}

function applyDeletionFields(normalized: Data, account: Data) {
  if (Object.prototype.hasOwnProperty.call(account, 'accountDeactivated')) {
    normalized.accountDeactivated = account.accountDeactivated === true;
  }
  if (typeof account.deletionRequestedAt === 'string') normalized.deletionRequestedAt = account.deletionRequestedAt;
  if (typeof account.deletionDueAt === 'string') normalized.deletionDueAt = account.deletionDueAt;
  if (typeof account.deletionRequestId === 'string') normalized.deletionRequestId = account.deletionRequestId.slice(0, 100);
}

function applyRecoveryFields(normalized: Data, account: Data) {
  if (typeof account.recoveryEmail === 'string') normalized.recoveryEmail = account.recoveryEmail.trim().toLowerCase().slice(0, 254);
  if (Object.prototype.hasOwnProperty.call(account, 'recoveryEmailVerified')) normalized.recoveryEmailVerified = account.recoveryEmailVerified === true;
  if (typeof account.pendingRecoveryEmail === 'string') normalized.pendingRecoveryEmail = account.pendingRecoveryEmail.trim().toLowerCase().slice(0, 254);
  if (typeof account.pendingRecoveryEmailTokenHash === 'string') normalized.pendingRecoveryEmailTokenHash = account.pendingRecoveryEmailTokenHash.slice(0, 128);
  if (typeof account.pendingRecoveryEmailExpiresAt === 'string') normalized.pendingRecoveryEmailExpiresAt = account.pendingRecoveryEmailExpiresAt;
  const consumedGeneration = Number(account.consumedPasswordResetGeneration);
  normalized.consumedPasswordResetGeneration = Number.isSafeInteger(consumedGeneration) && consumedGeneration >= 0 ? consumedGeneration : 0;
}

function applyOptionalAccountFields(normalized: Data, account: Data) {
  applyDeletionFields(normalized, account);
  applyRecoveryFields(normalized, account);
}

function buildBaseNormalizedAccount(handle: string, account: LoadableAccount): AccountRecord {
  return {
    ...account,
    username: handle,
    displayName: normalizeDisplayName(account.displayName, account.username),
    color: normalizeColor(account.color),
    avatarGrid: sanitizeAvatarGrid(account.avatarGrid),
    stats: sanitizeStats(account.stats),
    history: sanitizeHistory(account.history),
    achievements: Array.isArray(account.achievements) ? account.achievements.filter((entry): entry is AchievementRecord => entry && typeof entry.id === 'string').slice(0, 100) : [],
    matchHistory: Array.isArray(account.matchHistory) ? account.matchHistory.filter(entry => entry && typeof entry === 'object').slice(0, 50).map(sanitizeMatch) as MatchRecord[] : [],
    recordedMatchIds: sanitizeRecordedMatchIds(account.recordedMatchIds, account.matchHistory as unknown[] | undefined),
    ...(Object.prototype.hasOwnProperty.call(account, 'pendingPatrolAchievementSettlements')
      ? { pendingPatrolAchievementSettlements: sanitizePendingPatrolAchievementSettlements(account.pendingPatrolAchievementSettlements) }
      : {}),
    privacy: sanitizePrivacy(account.privacy),
    recentClearedAt: typeof account.recentClearedAt === 'string' ? account.recentClearedAt : null
  };
}

export function normalizeLoadedAccount(handle: string, account: LoadableAccount) {
  const normalized = buildBaseNormalizedAccount(handle, account);
  applyOptionalAccountFields(normalized, account);
  return normalized;
}

interface PrivacyRule<T extends string> {
  allowed: readonly T[];
  fallback: T;
}

const PRIVACY_RULES = {
  history: { allowed: ['public', 'friends', 'private'], fallback: 'friends' },
  achievements: { allowed: ['private'], fallback: 'friends' },
  friendRequests: { allowed: ['everyone', 'friends', 'nobody'], fallback: 'everyone' },
  roomInvites: { allowed: ['friends', 'nobody'], fallback: 'friends' }
} satisfies { [K in keyof AccountPrivacy]: PrivacyRule<AccountPrivacy[K]> };

function privacyValue<T extends string>(value: unknown, rule: PrivacyRule<T>): T {
  return rule.allowed.find(option => option === value) ?? rule.fallback;
}

export function sanitizePrivacy(value: unknown): AccountPrivacy {
  const source = accountFields(value);
  return {
    history: privacyValue(source?.history, PRIVACY_RULES.history),
    achievements: privacyValue(source?.achievements, PRIVACY_RULES.achievements),
    friendRequests: privacyValue(source?.friendRequests, PRIVACY_RULES.friendRequests),
    roomInvites: privacyValue(source?.roomInvites, PRIVACY_RULES.roomInvites)
  };
}

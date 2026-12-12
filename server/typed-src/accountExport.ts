// Assemble the owner's downloadable, allow-listed document. Authorization stays with the caller.
type Fields = Readonly<Record<string, unknown>>;
type ExportAccount = Fields & { username: string };
type ExportOptions = {
  account?: unknown;
  social?: { friends?: unknown; requests?: unknown; notifications?: unknown };
  retiredData?: unknown;
  matches?: readonly Fields[];
  now?(): number;
};

function isExportAccount(value: unknown): value is ExportAccount {
  return Boolean(value && typeof value === 'object' && typeof (value as Fields).username === 'string');
}

const MAX_HISTORY = 50;
const MAX_DESIGNS = 12;
const MAX_ACHIEVEMENTS = 100;

function text(value: string, max?: number): string;
function text(value: unknown, max?: number): string | null;
function text(value: unknown, max = 160) {
  return typeof value === 'string' ? value.replace(/[\u0000-\u001f]/gu, '').slice(0, max) : null;
}

function number(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function safeDate(value: unknown) {
  const parsed = Date.parse((value || '') as string);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
}

function safePrivacy(value: unknown) {
  if (!value || typeof value !== 'object') return {};
  const privacy = value as Fields;
  return Object.fromEntries(['history', 'achievements', 'friendRequests', 'roomInvites'].map(key => [key, text(privacy[key], 24)]));
}

function safeHistoryEntry(entry: Fields = {}) {
  return {
    matchId: text(entry.matchId, 80),
    playedAt: safeDate(entry.playedAt),
    result: entry.result === 'WIN' ? 'WIN' : 'ROUND',
    won: entry.won === true,
    endingCash: Math.max(0, number(entry.endingCash)),
    properties: Math.max(0, Math.floor(number(entry.properties ?? entry.propertyCount)))
  };
}

// Placement and property count are stored on the participant entries; the
// exporter's own entry is used when the record has participants.
function safeMatch(entry: Fields = {}, accountId: unknown = null) {
  const participants: readonly (Fields | null | undefined)[] | null = Array.isArray(entry.participants) ? entry.participants : null;
  const own = accountId && participants ? participants.find(participant => participant?.accountId === accountId) : null;
  if (own) entry = { ...entry, finalPlacement: own.finalPlacement, propertyCount: own.propertyCount };
  return {
    matchId: text(entry.matchId, 80),
    completedAt: safeDate(entry.completedAt),
    roundCount: Math.max(0, Math.floor(number(entry.roundCount))),
    roomVisibility: entry.roomVisibility === 'private' ? 'private' : 'public',
    finalPlacement: Number.isInteger(Number(entry.finalPlacement)) ? Math.max(1, Number(entry.finalPlacement)) : null,
    propertyCount: Math.max(0, Math.floor(number(entry.propertyCount)))
  };
}

function safeColor(value: unknown) {
  const color = value as string | null | undefined;
  return color && /^#[0-9a-f]{6}$/i.test(color) ? color.toLowerCase() : null;
}

function safeDesign(entry: Fields = {}) {
  return {
    designName: text(entry.designName, 40),
    color: safeColor(entry.color),
    avatarGrid: Array.isArray(entry.avatarGrid) ? entry.avatarGrid.slice(0, 8).map(row => Array.isArray(row) ? row.slice(0, 8).map(safeColor) : []) : null
  };
}

export function buildAccountExport({ account, social = {}, retiredData = {}, matches = [], now = Date.now }: ExportOptions = {}) {
  if (!isExportAccount(account)) throw new TypeError('An authenticated account is required.');
  const historyRows: readonly Fields[] = Array.isArray(account.history) ? account.history : [];
  const history = historyRows.slice(0, MAX_HISTORY).map(safeHistoryEntry);
  const matchRows: readonly Fields[] = Array.isArray(account.matchHistory) ? account.matchHistory : matches;
  const matchHistory = matchRows.slice(0, MAX_HISTORY).map(entry => safeMatch(entry, account.id));
  const designRows: readonly Fields[] = Array.isArray(account.designs) ? account.designs : [];
  const designs = designRows.slice(0, MAX_DESIGNS).map(safeDesign);
  const achievementRows: readonly (Fields | null | undefined)[] = Array.isArray(account.achievements) ? account.achievements : [];
  const achievements = achievementRows.slice(0, MAX_ACHIEVEMENTS).map(entry => ({ id: text(entry?.id, 80), unlockedAt: safeDate(entry?.unlockedAt) }));
  const friendCount = Array.isArray(social.friends) ? social.friends.length : 0;
  const requestCount = Array.isArray(social.requests) ? social.requests.length : 0;
  const notificationCount = Array.isArray(social.notifications) ? social.notifications.length : 0;
  const ownStats = account.stats && typeof account.stats === 'object' ? account.stats : {};
  const statistics = Object.fromEntries(Object.entries(ownStats).slice(0, 40).map(([key, value]) => [text(key, 40), number(value)]));
  return {
    schemaVersion: 1 as const,
    generatedAt: new Date(Number(now()) || Date.now()).toISOString(),
    profile: {
      username: text(account.username, 16),
      displayName: text(account.displayName, 40),
      color: safeColor(account.color),
      avatarGrid: safeDesign({ avatarGrid: account.avatarGrid }).avatarGrid,
      createdAt: safeDate(account.createdAt),
      privacy: safePrivacy(account.privacy)
    },
    designs,
    statistics,
    history,
    matchHistory,
    achievements,
    social: { friendCount, requestCount, notificationCount },
    retiredData: retiredData && typeof retiredData === 'object' ? retiredData : {},
    recoveryEmail: { address: text(account.recoveryEmail, 254), verified: account.recoveryEmailVerified === true }
  };
}

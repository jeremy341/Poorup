export type AccountStats = Record<string, number>;
export type AvatarGrid = (string | null)[][] | null;
export interface AccountPrivacy {
  history: 'public' | 'friends' | 'private';
  achievements: 'friends' | 'private';
  friendRequests: 'everyone' | 'friends' | 'nobody';
  roomInvites: 'friends' | 'nobody';
}
export interface AchievementRecord {
  id: string;
  unlockedAt?: string | null;
}
export interface AccountRecord extends Record<string, unknown> {
  id: string;
  username: string;
  displayName: string;
  color: string;
  avatarGrid: AvatarGrid;
  passwordSalt: string;
  passwordHash: string;
  passwordKdf?: ScryptParams;
  sessionTokenHash?: string | null;
  stats: AccountStats;
  history: unknown[];
  achievements: AchievementRecord[];
  matchHistory: MatchRecord[];
  recordedMatchIds: string[];
  privacy: AccountPrivacy;
  recentClearedAt: string | null;
  createdAt: string;
}
export interface PublicAccountRecord {
  id: string;
  username: string;
  displayName: string;
  color: string;
  avatarGrid: AvatarGrid;
  achievements: AchievementRecord[];
}
export interface ScryptParams {
  N: number;
  r: number;
  p: number;
}
export interface MatchParticipant extends Record<string, unknown> {
  accountId?: string | null;
}
export interface MatchContract extends Record<string, unknown> {
  fromAccountId?: string | null;
  toAccountId?: string | null;
  kind?: unknown;
  status?: unknown;
}
export interface MatchCasinoRow extends Record<string, unknown> {
  accountId?: string | null;
  net?: unknown;
}
export interface MatchMarketRow extends Record<string, unknown> {
  accountId?: string | null;
  positions?: Record<string, { realizedPnl?: unknown }>;
}
export interface MatchMeta extends Record<string, unknown> {
  gameId?: string;
  includeMatchDetails?: boolean;
  completedAt?: string;
  casino?: MatchCasinoRow[];
  market?: MatchMarketRow[];
  playerContracts?: MatchContract[];
}
export interface MatchRecord extends Record<string, unknown> {
  matchId?: string | null;
  participants?: MatchParticipant[];
  completedAt?: string;
  casino?: MatchCasinoRow[];
  market?: MatchMarketRow[];
  playerContracts?: MatchContract[];
}
export interface MatchPlayer extends Record<string, unknown> {
  id: string;
  accountId?: string | null;
  bankLoan?: { status?: unknown } | null;
}
export interface LeaderboardOptions {
  accountIds?: string[];
  limit?: number;
  since?: string | number | Date | null;
  primaryMetric?: string;
}
export interface LeaderboardRow extends Record<string, unknown> {
  accountId: string;
  displayName: string;
  value: number;
  wins: number;
}

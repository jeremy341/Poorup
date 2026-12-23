// Checked browser ranking snapshots and viewer-safe presentation contracts.
// No row filtering or verified scoring is performed here; the server owns that.
import type { PixelFace } from "./lobbySetup.js";

const BASE_LABELS = { wins: "WINS", rate: "WIN RATE", games: "GAMES", achievements: "ACHIEVEMENT SCORE", mythical: "MYTHICAL", bankruptcies: "BANKRUPTCIES", events: "EVENT SURVIVAL", auctions: "AUCTION WINS", rent: "RENT COLLECTED", casino: "CASINO NET", market: "MARKET PROFIT", playerloans: "PLAYER LOANS", equity: "EQUITY DEALS", loans: "LOAN DISCIPLINE" } as const;

export type RankingMetric = keyof typeof BASE_LABELS | "patrol";
export type RankingScope = "all" | "month" | "friends";

type NumericValue = string | number | null;
export interface RankingRow {
  readonly accountId?: string;
  readonly username?: string;
  readonly displayName?: string;
  readonly color?: string;
  readonly avatarGrid?: PixelFace["grid"] | null;
  readonly games?: number;
  readonly wins?: number;
  readonly value?: NumericValue;
  readonly trend?: { readonly direction: string; readonly delta: number };
}
export type RankingSnapshots = Readonly<Partial<Record<RankingMetric, readonly RankingRow[]>>>;
export interface LeaderboardState {
  metric: RankingMetric;
  scope: RankingScope;
  page: number;
  rows?: readonly RankingRow[];
  snapshots?: RankingSnapshots;
  generatedAt?: string | number | null;
  requestId: number;
  loading: boolean;
  stale?: boolean;
  error: string;
}

export interface RankingUser {
  readonly id?: string;
  readonly displayName?: string;
  readonly username?: string;
}
export interface RankingsState {
  readonly account?: { readonly account?: RankingUser | null } | null;
  readonly phase: string;
  readonly roomCode?: string | null;
  leaderboard: LeaderboardState;
  rankingSearchExpanded: boolean;
  rankingSearchQuery: string;
  rankingSearchLoading?: boolean;
  rankingSearchError?: string;
  rankingSearchResults?: readonly RankingUser[];
}
export interface RankingWindow<T> {
  readonly rows: readonly T[];
  readonly total: number;
  readonly page: number;
  readonly pageCount: number;
  readonly start: number;
}

interface Choice {
  readonly id: string;
  readonly label: string;
}
interface RankedPlayer {
  readonly id: string;
  readonly place: string;
  readonly avatar: PixelFace;
  readonly displayName: string;
  readonly byline: string;
  readonly trend: { readonly direction: string; readonly label: string; readonly text: string };
  readonly value: string;
}
interface SearchResult {
  readonly id: string;
  readonly displayName: string;
  readonly username: string;
}
type Lookup = { readonly kind: "idle" | "loading" | "empty" }
  | { readonly kind: "error"; readonly message: string }
  | { readonly kind: "results"; readonly players: readonly SearchResult[] };
type Ledger = { readonly kind: "rows"; readonly rows: readonly RankedPlayer[]; readonly refresh: boolean; readonly error: string | null }
  | { readonly kind: "loading" }
  | { readonly kind: "error"; readonly message: string }
  | { readonly kind: "empty"; readonly title: string; readonly hint: string; readonly showAll: boolean };

export interface RankingsPageModel {
  readonly revision: number;
  // Set for the in-game copy of the ledger, which returns to the table.
  readonly table: { readonly room: string } | null;
  readonly self: { readonly rank: string; readonly tone: "green" | "g-muted"; readonly stat: string };
  readonly syncLabel: string;
  readonly scope: { readonly id: RankingScope; readonly label: string; readonly choices: readonly Choice[] };
  readonly metric: { readonly id: RankingMetric; readonly label: string; readonly description: string; readonly choices: readonly Choice[] };
  readonly valueTone: "green" | "g300";
  readonly page: { readonly number: number; readonly total: number; readonly count: number };
  readonly search: { readonly expanded: boolean; readonly query: string; readonly lookup: Lookup };
  readonly ledger: Ledger;
}

interface SnapshotReply {
  readonly success?: boolean;
  readonly generatedAt?: string | number | null;
  readonly scope?: RankingScope;
  readonly metrics?: RankingSnapshots;
  readonly error?: string;
}

const RANKING_DESCRIPTIONS: Readonly<Record<RankingMetric, string>> = {
  wins: "Completed server rounds won. Ties are resolved by verified wins, then name.",
  rate: "Verified win percentage. Five completed games are required before a rate ranks.",
  games: "Completed server rounds. Preview, duplicate, abandoned, and bot-only games stay out.",
  achievements: "Rarity-weighted achievement score earned across completed rounds.",
  mythical: "Mythical achievements unlocked. These are announced server-wide when earned.",
  bankruptcies: "Rounds survived without being the first wallet to break.",
  events: "Global events survived, measured from server event outcomes.",
  auctions: "Verified auctions won while keeping bids and settlements legal.",
  rent: "Cash collected from property rent in completed rounds.",
  casino: "Net in-game casino result. Wager volume never grants rank points.",
  market: "Net in-game market result after disclosed fees and obligations.",
  playerloans: "Player-to-player loan offers completed and settled.",
  equity: "Equity deals completed with server-authoritative settlement.",
  loans: "Loan obligations paid on time, including proactive repayments.",
  patrol: "Best verified Patrol score from the home easter egg.",
};


export function normalizeRankingScope(scope: unknown): RankingScope {
  return scope === "month" || scope === "friends" ? scope : "all";
}

export function rankingDescription(metric: RankingMetric) {
  return RANKING_DESCRIPTIONS[metric] || "Verified server records only.";
}

export function rankingValueLabel(metric: RankingMetric, value: unknown) {
  if (metric === "rate") return `${Number(value) || 0}%`;
  if (["rent", "casino", "market"].includes(metric)) return `$${(Number(value) || 0).toLocaleString()}`;
  return String(Number(value) || 0);
}

export const RANKING_PAGE_SIZE = 10;

export function rankingsPageSlice<T>(rows: readonly T[] | null | undefined, requestedPage: unknown = 0): RankingWindow<T> {
  const list: readonly T[] = Array.isArray(rows) ? rows : [];
  const total = list.length;
  const pageCount = Math.max(1, Math.ceil(total / RANKING_PAGE_SIZE));
  const page = Math.max(0, Math.min(pageCount - 1, Math.floor(Number(requestedPage) || 0)));
  const start = page * RANKING_PAGE_SIZE;
  return { rows: list.slice(start, start + RANKING_PAGE_SIZE), total, page, pageCount, start };
}

function hasCachedRankings(leaderboard: LeaderboardState) {
  return Boolean(leaderboard.rows?.length || Object.keys(leaderboard.snapshots || {}).length);
}

function applySnapshot(leaderboard: LeaderboardState, snapshot?: SnapshotReply | null) {
  if (!snapshot?.success) {
    leaderboard.error = snapshot?.error || "Rankings are temporarily unavailable.";
    leaderboard.stale = hasCachedRankings(leaderboard);
    return;
  }
  leaderboard.error = "";
  leaderboard.snapshots = snapshot.metrics || {};
  leaderboard.generatedAt = snapshot.generatedAt || null;
  leaderboard.scope = snapshot.scope || leaderboard.scope;
  const rows = leaderboard.snapshots[leaderboard.metric];
  if (rows) leaderboard.rows = rows;
}

export function createRankingModel(getLeaderboard: () => LeaderboardState, patrolEnabled: boolean) {
  const RANKING_LABELS: Readonly<Partial<Record<RankingMetric, string>>> = { ...BASE_LABELS, ...(patrolEnabled ? { patrol: "PATROL BEST" } : {}) };
  const RANKING_ORDER = Object.keys(RANKING_LABELS) as RankingMetric[];

  function isRankingMetric(metric: unknown): metric is RankingMetric {
    return RANKING_ORDER.some(value => value === metric);
  }

  function normalizeRankingMetric(metric: unknown): RankingMetric {
    return isRankingMetric(metric) ? metric : "wins";
  }

  function applyLeaderboardSnapshot(snapshot?: SnapshotReply | null) {
    applySnapshot(getLeaderboard(), snapshot);
  }

  function leaderboardCurrentRows(snapshots: RankingSnapshots): readonly RankingRow[] {
    const leaderboard = getLeaderboard();
    const rows = snapshots[leaderboard.metric];
    if (rows) return rows;
    if (leaderboard.loading) return [];
    return leaderboard.rows || [];
  }

  return { RANKING_LABELS, RANKING_ORDER, isRankingMetric, normalizeRankingMetric, applyLeaderboardSnapshot, leaderboardCurrentRows };
}

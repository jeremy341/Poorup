const BASE_LABELS = { wins: "WINS", rate: "WIN RATE", games: "GAMES", achievements: "ACHIEVEMENT SCORE", mythical: "MYTHICAL", bankruptcies: "BANKRUPTCIES", events: "EVENT SURVIVAL", auctions: "AUCTION WINS", rent: "RENT COLLECTED", casino: "CASINO NET", market: "MARKET PROFIT", playerloans: "PLAYER LOANS", equity: "EQUITY DEALS", loans: "LOAN DISCIPLINE" };
const RANKING_DESCRIPTIONS = {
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
export function normalizeRankingScope(scope) {
    return scope === "month" || scope === "friends" ? scope : "all";
}
export function rankingDescription(metric) {
    return RANKING_DESCRIPTIONS[metric] || "Verified server records only.";
}
export function rankingValueLabel(metric, value) {
    if (metric === "rate")
        return `${Number(value) || 0}%`;
    if (["rent", "casino", "market"].includes(metric))
        return `$${(Number(value) || 0).toLocaleString()}`;
    return String(Number(value) || 0);
}
export const RANKING_PAGE_SIZE = 10;
export function rankingsPageSlice(rows, requestedPage = 0) {
    const list = Array.isArray(rows) ? rows : [];
    const total = list.length;
    const pageCount = Math.max(1, Math.ceil(total / RANKING_PAGE_SIZE));
    const page = Math.max(0, Math.min(pageCount - 1, Math.floor(Number(requestedPage) || 0)));
    const start = page * RANKING_PAGE_SIZE;
    return { rows: list.slice(start, start + RANKING_PAGE_SIZE), total, page, pageCount, start };
}
function hasCachedRankings(leaderboard) {
    return Boolean(leaderboard.rows?.length || Object.keys(leaderboard.snapshots || {}).length);
}
function applySnapshot(leaderboard, snapshot) {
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
    if (rows)
        leaderboard.rows = rows;
}
export function createRankingModel(getLeaderboard, patrolEnabled) {
    const RANKING_LABELS = { ...BASE_LABELS, ...(patrolEnabled ? { patrol: "PATROL BEST" } : {}) };
    const RANKING_ORDER = Object.keys(RANKING_LABELS);
    function isRankingMetric(metric) {
        return RANKING_ORDER.some(value => value === metric);
    }
    function normalizeRankingMetric(metric) {
        return isRankingMetric(metric) ? metric : "wins";
    }
    function applyLeaderboardSnapshot(snapshot) {
        applySnapshot(getLeaderboard(), snapshot);
    }
    function leaderboardCurrentRows(snapshots) {
        const leaderboard = getLeaderboard();
        const rows = snapshots[leaderboard.metric];
        if (rows)
            return rows;
        if (leaderboard.loading)
            return [];
        return leaderboard.rows || [];
    }
    return { RANKING_LABELS, RANKING_ORDER, isRankingMetric, normalizeRankingMetric, applyLeaderboardSnapshot, leaderboardCurrentRows };
}

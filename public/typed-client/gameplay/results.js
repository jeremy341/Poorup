// Generated from client-v2/src/gameplay; do not edit.
function playerServerId(player) {
    return player.serverId || player.id;
}
function placementsRecorded(game) {
    return !game?.started && Number(game?.roundNumber) > 0 && Boolean(game?.lastWinner?.id);
}
function isPlacementMap(source) {
    return source !== null && typeof source === 'object' && !Array.isArray(source);
}
const validPlacement = (value) => typeof value === 'number' && Number.isInteger(value) && value > 0;
export function normalizeFinalPlacements(game) {
    const source = game?.finalPlacements;
    if (!placementsRecorded(game) || !isPlacementMap(source))
        return null;
    const placements = {};
    for (const [id, value] of Object.entries(source)) {
        if (id && validPlacement(value))
            placements[id] = value;
    }
    return Object.keys(placements).length ? placements : null;
}
function legacyPlacement(player) {
    return (player.disconnected ? 2 : 0) + (player.bankrupt ? 1 : 0);
}
function placementFor(player, finalPlacements) {
    const place = finalPlacements?.[playerServerId(player)];
    return typeof place === 'number' && Number.isFinite(place) ? place : null;
}
function compareRecordedPlaces(a, b) {
    if (a === null)
        return b === null ? null : 1;
    if (b === null)
        return -1;
    return a - b;
}
function compareUnplacedRows(a, b) {
    const tierDifference = legacyPlacement(a) - legacyPlacement(b);
    if (tierDifference)
        return tierDifference;
    if (a.isWinner !== b.isWinner)
        return a.isWinner ? -1 : 1;
    return (Number(b.cash) || 0) - (Number(a.cash) || 0);
}
// A zero difference is still a recorded tie. Only two unplaced rows use
// the legacy elimination, winner and cash ordering.
function compareRankedRows(a, b) {
    const difference = compareRecordedPlaces(a.placement, b.placement) ?? compareUnplacedRows(a, b);
    return difference || a._index - b._index;
}
export function rankGameOverPlayers(players, finalPlacements = null, winnerId = null) {
    const source = Array.isArray(players) ? players : [];
    const rows = source.map((player, _index) => ({
        ...player,
        placement: placementFor(player, finalPlacements),
        isWinner: Boolean(winnerId && (playerServerId(player) === winnerId || player.id === winnerId)),
        _index,
    }));
    rows.sort(compareRankedRows);
    return rows.map(({ _index, ...row }) => row);
}
export function gameOverScore(player, endReason) {
    const roundLimit = endReason === 'round-limit';
    const raw = roundLimit ? player?.finalNetWorth : player?.cash;
    return {
        label: roundLimit ? 'NET WORTH' : 'CASH',
        value: typeof raw === 'number' && Number.isFinite(raw) ? raw : null,
    };
}
const GAME_OVER_STATUSES = [
    ['isWinner', 'WINNER'], ['bankrupt', 'OUT'], ['disconnected', 'LEFT'], ['spectating', 'RETIRED'],
];
export function gameOverPlayerStatus(player) {
    const match = GAME_OVER_STATUSES.find(([flag]) => player[flag]);
    return match?.[1] ?? 'FINISHED';
}
export function resultStandingRows(ranking, endReason) {
    return ranking.map((player, index) => {
        const { value } = gameOverScore(player, endReason);
        return {
            id: playerServerId(player), place: String(player.placement || index + 1).padStart(2, '0'),
            name: player.name, color: player.textColor, status: gameOverPlayerStatus(player), winner: player.isWinner,
            score: value === null ? 'N/A' : '$' + value.toLocaleString(),
        };
    });
}
const HIGHLIGHTS = [
    { label: 'MOST ITEMS', key: 'itemCount', format: value => `${value} HELD` },
    { label: 'BIGGEST REBATE', key: 'matchRebate', format: value => `$${value.toLocaleString()}` },
    { label: 'BEST TRADE', key: 'bestTradeNet', format: value => `+$${value.toLocaleString()}` },
];
export function gameOverHighlights(players) {
    return HIGHLIGHTS.flatMap(({ label, key, format }) => {
        const player = players.reduce((best, row) => (Number(row[key]) || 0) > (Number(best?.[key]) || 0) ? row : best, null);
        const value = player?.[key];
        return player && value !== undefined && Number(value) > 0
            ? [{ label, detail: `${player.name} · ${format(value)}` }] : [];
    });
}

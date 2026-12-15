// Pure reducers for the release balance campaign. They consume simulation
// summaries only; no player/account identifiers or live game state enter the
// report.
// Reports can also summarize older exported simulations. The JS format keeps
// coercions at the metric that owns them instead of reinterpreting whole rows.
function simulationRows(value) {
    const rows = Array.isArray(value) ? value : [];
    return rows.filter((row) => row !== null && typeof row === 'object');
}
function finite(value, fallback = 0) {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
}
function nonNegative(value) {
    return Math.max(0, finite(value));
}
// Nearest-rank percentile.
function percentile(values, fraction) {
    if (!values.length)
        return 0;
    const sorted = values.slice().sort((a, b) => a - b);
    const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * fraction) - 1));
    return sorted[index];
}
// No samples is "no data", not a median of 0: a zero reads as a real, very short game.
function median(values) {
    if (!values.length)
        return null;
    const sorted = values.slice().sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}
function ratio(numerator, denominator) {
    return denominator ? numerator / denominator : 0;
}
function deterministicRandom(seed) {
    let state = seed >>> 0;
    return () => {
        state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
        return state / 0x1_0000_0000;
    };
}
const MIN_INDEPENDENT_COMPARISON_CLUSTERS = 30;
function bootstrapInterval(values, seed) {
    const random = deterministicRandom(seed);
    const samples = Array.from({ length: 1_000 }, () => {
        let total = 0;
        for (let index = 0; index < values.length; index += 1) {
            total += values[Math.floor(random() * values.length)];
        }
        return total / values.length;
    });
    return [percentile(samples, 0.025), percentile(samples, 0.975)];
}
function pairedClusterValues(rows, valueForRow, leftPolicyId, rightPolicyId) {
    const grouped = new Map();
    rows.forEach(row => {
        const opponentPolicyIds = Array.isArray(row.opponentPolicyIds)
            ? row.opponentPolicyIds
            : (Array.isArray(row.policyBySeat) ? row.policyBySeat : []).filter(policyId => policyId !== leftPolicyId && policyId !== rightPolicyId);
        const key = JSON.stringify([
            row.seed ?? 'seed',
            [...new Set(opponentPolicyIds)].sort(),
            row.boardVariant ?? 'board'
        ]);
        grouped.set(key, [...(grouped.get(key) || []), valueForRow(row)]);
    });
    return [...grouped.values()].map(values => values.reduce((sum, value) => sum + value, 0) / values.length);
}
export function summarizePolicyComparison(matchRows = [], leftPolicyId, rightPolicyId) {
    const pairs = simulationRows(matchRows);
    const completed = pairs.filter((row) => row.ended === true
        && row.winnerPolicyId != null
        && Number.isFinite(Number(row.placementsByPolicy?.[leftPolicyId]))
        && Number.isFinite(Number(row.placementsByPolicy?.[rightPolicyId])));
    const winDeltas = pairedClusterValues(completed, row => (row.winnerPolicyId === leftPolicyId ? 1 : 0) - (row.winnerPolicyId === rightPolicyId ? 1 : 0), leftPolicyId, rightPolicyId);
    const placementDeltas = pairedClusterValues(completed, row => Number(row.placementsByPolicy[rightPolicyId]) - Number(row.placementsByPolicy[leftPolicyId]), leftPolicyId, rightPolicyId);
    const intervalStatus = winDeltas.length >= MIN_INDEPENDENT_COMPARISON_CLUSTERS
        ? 'available'
        : 'insufficient-sample';
    const mean = (values) => ratio(values.reduce((sum, value) => sum + value, 0), values.length);
    return {
        pairs: pairs.length,
        completedPairs: completed.length,
        incompletePairs: pairs.length - completed.length,
        independentCompletedClusters: winDeltas.length,
        intervalStatus,
        winRateDelta: mean(winDeltas),
        placementDelta: mean(placementDeltas),
        winRateDeltaCI95: intervalStatus === 'available' ? bootstrapInterval(winDeltas, 0x51f15e) : null,
        placementDeltaCI95: intervalStatus === 'available' ? bootstrapInterval(placementDeltas, 0x6d2b79) : null
    };
}
function summarizeIncomeComposition(rows) {
    const composed = rows.filter(row => Boolean(row.incomeComposition?.totals));
    const seatTotals = { rent: 0, market: 0, casino: 0, loans: 0 };
    let composedSeats = 0;
    composed.forEach(row => {
        const totals = row.incomeComposition.totals;
        const seats = Math.max(1, Array.isArray(row.policyBySeat) ? row.policyBySeat.length : 0);
        seatTotals.rent += Number(totals.rent) || 0;
        seatTotals.market += Number(totals.market) || 0;
        seatTotals.casino += Number(totals.casino) || 0;
        seatTotals.loans += Number(totals.loans) || 0;
        composedSeats += seats;
    });
    return composedSeats > 0
        ? {
            measuredGames: composed.length,
            perSeat: {
                rent: Math.round(seatTotals.rent / composedSeats),
                market: Math.round(seatTotals.market / composedSeats),
                casino: Math.round(seatTotals.casino / composedSeats),
                loans: Math.round(seatTotals.loans / composedSeats),
            },
        }
        : null;
}
export function summarizeBalanceCampaign(results = []) {
    const rows = simulationRows(results);
    const games = rows.length;
    const completedRows = rows.filter(row => row.completed ?? (row.ended === true && row.winnerSeat != null));
    const completed = completedRows.length;
    const winnerCounts = {};
    completedRows.forEach(row => {
        const seat = row.winnerSeat == null ? 'none' : String(row.winnerSeat);
        winnerCounts[seat] = (winnerCounts[seat] || 0) + 1;
    });
    const winnerShareBySeat = Object.fromEntries(Object.entries(winnerCounts).map(([seat, count]) => [seat, ratio(count, completed)]));
    const rounds = rows.map(row => nonNegative(row.round));
    const steps = rows.map(row => nonNegative(row.steps));
    const bankruptcies = rows.reduce((sum, row) => sum + Math.floor(nonNegative(row.bankruptcies)), 0);
    const gamesWithBankruptcy = rows.filter(row => Math.floor(nonNegative(row.bankruptcies)) > 0).length;
    const featureKeys = new Set(rows.flatMap(row => Object.keys(row.featureUsage || {})));
    const featureAdoption = Object.fromEntries([...featureKeys].sort().map(key => [key, ratio(rows.filter(row => row.featureUsage?.[key] === true).length, games)]));
    // Income composition answers where bot money comes from, averaged by seat.
    const incomeComposition = summarizeIncomeComposition(rows.filter((row) => Boolean(row.incomeComposition?.totals)));
    return {
        schemaVersion: 1,
        games,
        completed,
        boundedGames: Math.max(0, games - completed),
        completionRate: ratio(completed, games),
        winnerShareBySeat,
        bankruptcies: { total: bankruptcies, gamesWithBankruptcy, rate: ratio(gamesWithBankruptcy, games) },
        featureAdoption,
        incomeComposition,
        duration: {
            rounds: { median: median(rounds), p95: percentile(rounds, 0.95) },
            steps: { median: median(steps), p95: percentile(steps, 0.95) }
        }
    };
}

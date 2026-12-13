function isExportAccount(value) {
    return Boolean(value && typeof value === 'object' && typeof value.username === 'string');
}
const MAX_HISTORY = 50;
const MAX_DESIGNS = 12;
const MAX_ACHIEVEMENTS = 100;
function text(value, max = 160) {
    return typeof value === 'string' ? value.replace(/[\u0000-\u001f]/gu, '').slice(0, max) : null;
}
function number(value) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
}
function safeDate(value) {
    const parsed = Date.parse((value || ''));
    return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
}
function safePrivacy(value) {
    if (!value || typeof value !== 'object')
        return {};
    const privacy = value;
    return Object.fromEntries(['history', 'achievements', 'friendRequests', 'roomInvites'].map(key => [key, text(privacy[key], 24)]));
}
function safeHistoryEntry(entry = {}) {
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
function safeMatch(entry = {}, accountId = null) {
    const participants = Array.isArray(entry.participants) ? entry.participants : null;
    const own = accountId && participants ? participants.find(participant => participant?.accountId === accountId) : null;
    if (own)
        entry = { ...entry, finalPlacement: own.finalPlacement, propertyCount: own.propertyCount };
    return {
        matchId: text(entry.matchId, 80),
        completedAt: safeDate(entry.completedAt),
        roundCount: Math.max(0, Math.floor(number(entry.roundCount))),
        roomVisibility: entry.roomVisibility === 'private' ? 'private' : 'public',
        finalPlacement: Number.isInteger(Number(entry.finalPlacement)) ? Math.max(1, Number(entry.finalPlacement)) : null,
        propertyCount: Math.max(0, Math.floor(number(entry.propertyCount)))
    };
}
function safeColor(value) {
    const color = value;
    return color && /^#[0-9a-f]{6}$/i.test(color) ? color.toLowerCase() : null;
}
function safeDesign(entry = {}) {
    return {
        designName: text(entry.designName, 40),
        color: safeColor(entry.color),
        avatarGrid: Array.isArray(entry.avatarGrid) ? entry.avatarGrid.slice(0, 8).map(row => Array.isArray(row) ? row.slice(0, 8).map(safeColor) : []) : null
    };
}
function boundedRows(value, fallback, max) {
    return (Array.isArray(value) ? value : fallback).slice(0, max);
}
function socialCounts(social) {
    return {
        friendCount: boundedRows(social?.friends, [], Number.MAX_SAFE_INTEGER).length,
        requestCount: boundedRows(social?.requests, [], Number.MAX_SAFE_INTEGER).length,
        notificationCount: boundedRows(social?.notifications, [], Number.MAX_SAFE_INTEGER).length
    };
}
function safeStatistics(value) {
    const stats = value && typeof value === 'object' ? value : {};
    return Object.fromEntries(Object.entries(stats).slice(0, 40).map(([key, entry]) => [text(key, 40), number(entry)]));
}
export function buildAccountExport({ account, social = {}, retiredData = {}, matches = [], now = Date.now } = {}) {
    if (!isExportAccount(account))
        throw new TypeError('An authenticated account is required.');
    const history = boundedRows(account.history, [], MAX_HISTORY).map(safeHistoryEntry);
    const matchHistory = boundedRows(account.matchHistory, matches, MAX_HISTORY).map(entry => safeMatch(entry, account.id));
    const designs = boundedRows(account.designs, [], MAX_DESIGNS).map(safeDesign);
    const achievements = boundedRows(account.achievements, [], MAX_ACHIEVEMENTS).map(entry => ({ id: text(entry?.id, 80), unlockedAt: safeDate(entry?.unlockedAt) }));
    const { friendCount, requestCount, notificationCount } = socialCounts(social);
    const statistics = safeStatistics(account.stats);
    return {
        schemaVersion: 1,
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

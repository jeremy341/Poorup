import fs from 'node:fs';
import { writeJson } from './storeIO.js';
import { deleteRetiredPatrolStandings } from './retiredPatrolData.js';
const STANDING_FIELDS = [
    'games', 'wins', 'points', 'participation', 'mastery', 'fairTrades',
    'eventSurvival', 'debtDiscipline', 'mythical', 'bankruptcies',
    'auctionWins', 'rentCollected', 'casinoNet', 'marketProfit',
    'playerLoansGiven', 'equityDeals', 'lastMatchAt',
];
function isRecord(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function safeId(value) {
    return typeof value === 'string' && value.length > 0 && value.length <= 160 ? value : '';
}
function readExistingJson(filePath, expected) {
    if (!filePath)
        return { exists: false, value: null, bytes: null };
    let bytes;
    try {
        bytes = fs.readFileSync(filePath, 'utf8');
    }
    catch (error) {
        if (error?.code === 'ENOENT')
            return { exists: false, value: null, bytes: null };
        throw error;
    }
    const value = JSON.parse(bytes);
    if (!expected(value))
        throw new Error(`Legacy account data is invalid in ${filePath}.`);
    return { exists: true, value, bytes };
}
function ownRecord(value, id) {
    return value && Object.prototype.hasOwnProperty.call(value, id) ? value[id] : undefined;
}
function exportSeasonRecord(season, accountId) {
    if (!isRecord(season))
        return null;
    const row = season;
    const standing = safeStanding(ownRecord(row.standings, accountId));
    const claims = ownRecord(row.claims, accountId);
    if (!standing && !Array.isArray(claims))
        return null;
    return {
        id: typeof row.id === 'string' ? row.id.slice(0, 32) : '',
        ...(standing ? { standing } : {}),
        claimedRewardIds: Array.isArray(claims) ? claims.filter(item => typeof item === 'string').slice(0, 64) : [],
    };
}
function exportSeasonRecords(seasons, accountId) {
    return (seasons || []).map(season => exportSeasonRecord(season, accountId)).filter(Boolean);
}
function purgeCosmeticRecord(filePath, accountId) {
    const file = readExistingJson(filePath, isRecord);
    if (!file.exists || !Object.prototype.hasOwnProperty.call(file.value, accountId))
        return false;
    delete file.value[accountId];
    writeJson(filePath, file.value);
    return true;
}
function purgeAccountSection(section, accountId) {
    if (!section || !Object.prototype.hasOwnProperty.call(section, accountId))
        return false;
    delete section[accountId];
    return true;
}
function purgeSeasonRecord(season, accountId) {
    if (!isRecord(season))
        return false;
    const row = season;
    const standingChanged = purgeAccountSection(row.standings, accountId);
    const claimsChanged = purgeAccountSection(row.claims, accountId);
    return standingChanged || claimsChanged;
}
function purgeSeasonRecords(filePath, accountId) {
    const file = readExistingJson(filePath, Array.isArray);
    if (!file.exists)
        return false;
    let changed = false;
    for (const season of file.value) {
        changed = purgeSeasonRecord(season, accountId) || changed;
    }
    if (!changed)
        return false;
    writeJson(filePath, file.value);
    return true;
}
// Runs once at startup. A file that cannot be read is left for export and purge to report.
function scrubRetiredSeasonFile(filePath) {
    try {
        const file = readExistingJson(filePath, Array.isArray);
        if (file.exists && deleteRetiredPatrolStandings(file.value))
            writeJson(filePath, file.value);
    }
    catch (error) {
        console.error('Legacy season data could not be cleaned:', error?.code || 'unreadable file');
    }
}
function safeCosmeticData(account) {
    if (!isRecord(account))
        return null;
    const row = account;
    const owned = Array.isArray(row.owned) ? row.owned.filter(item => typeof item === 'string').slice(0, 200) : [];
    const equipped = isRecord(row.equipped)
        ? Object.fromEntries(Object.entries(row.equipped).filter(([slot, item]) => typeof slot === 'string' && typeof item === 'string').slice(0, 20))
        : {};
    const tokens = Number(row.tokens);
    return { tokens: Number.isFinite(tokens) ? Math.max(0, Math.min(100000, Math.floor(tokens))) : 0, owned, equipped };
}
function safeStanding(standing) {
    if (!isRecord(standing))
        return null;
    const output = {};
    for (const key of STANDING_FIELDS) {
        if (!Object.prototype.hasOwnProperty.call(standing, key))
            continue;
        const value = standing[key];
        if (key === 'lastMatchAt') {
            output[key] = typeof value === 'string' ? value.slice(0, 40) : null;
        }
        else if (Number.isFinite(Number(value))) {
            output[key] = Number(value);
        }
    }
    return output;
}
function snapshotFile(filePath) {
    if (!filePath)
        return { exists: false, bytes: null };
    try {
        return { exists: true, bytes: fs.readFileSync(filePath, 'utf8') };
    }
    catch (error) {
        if (error?.code === 'ENOENT')
            return { exists: false, bytes: null };
        throw error;
    }
}
function restoreFile(filePath, saved) {
    // Owner-only when the file has to be recreated; an existing file keeps its mode.
    if (filePath && saved?.exists && typeof saved.bytes === 'string')
        fs.writeFileSync(filePath, saved.bytes, { encoding: 'utf8', mode: 0o600 });
}
export class RetiredAccountStore {
    paths;
    constructor({ seasonsPath, cosmeticsPath } = {}) {
        this.paths = { seasons: seasonsPath || '', cosmetics: cosmeticsPath || '' };
        scrubRetiredSeasonFile(this.paths.seasons);
    }
    snapshot() {
        return Object.fromEntries(Object.entries(this.paths).map(([name, filePath]) => [
            name,
            snapshotFile(filePath),
        ]));
    }
    restoreSnapshot(snapshot) {
        for (const [name, saved] of Object.entries(snapshot || {})) {
            restoreFile(this.paths[name], saved);
        }
    }
    exportForAccount(accountId) {
        const id = safeId(accountId);
        if (!id)
            return {};
        const cosmeticsFile = readExistingJson(this.paths.cosmetics, isRecord);
        const seasonsFile = readExistingJson(this.paths.seasons, Array.isArray);
        const output = {};
        const cosmetics = safeCosmeticData(ownRecord(cosmeticsFile.value, id));
        if (cosmetics)
            output.cosmetics = cosmetics;
        const seasons = exportSeasonRecords(seasonsFile.value, id);
        if (seasons.length)
            output.seasons = seasons;
        return output;
    }
    purgeAccount(accountId) {
        const id = safeId(accountId);
        if (!id)
            return false;
        const cosmeticsChanged = purgeCosmeticRecord(this.paths.cosmetics, id);
        const seasonsChanged = purgeSeasonRecords(this.paths.seasons, id);
        return cosmeticsChanged || seasonsChanged;
    }
}

import fs from 'node:fs';
import { writeJson } from './storeIO.js';
import { deleteRetiredPatrolStandings } from './retiredPatrolData.js';

import type { AccountRecord } from './accountTypes.js';

type AnyRecord = Record<string, unknown>;
type SavedFile = { exists: boolean; bytes: string | null };

const STANDING_FIELDS = [
  'games', 'wins', 'points', 'participation', 'mastery', 'fairTrades',
  'eventSurvival', 'debtDiscipline', 'mythical', 'bankruptcies',
  'auctionWins', 'rentCollected', 'casinoNet', 'marketProfit',
  'playerLoansGiven', 'equityDeals', 'lastMatchAt',
];

function isRecord(value: unknown): value is AnyRecord {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function safeId(value: unknown) {
  return typeof value === 'string' && value.length > 0 && value.length <= 160 ? value : '';
}

function readExistingJson(filePath: string, expected: (value: unknown) => unknown) {
  if (!filePath) return { exists: false, value: null, bytes: null };
  let bytes;
  try {
    bytes = fs.readFileSync(filePath, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') return { exists: false, value: null, bytes: null };
    throw error;
  }
  const value = JSON.parse(bytes);
  if (!expected(value)) throw new Error(`Legacy account data is invalid in ${filePath}.`);
  return { exists: true, value, bytes };
}

function ownRecord(value: unknown, id: AccountRecord['id']) {
  return value && Object.prototype.hasOwnProperty.call(value, id) ? (value as AnyRecord)[id] : undefined;
}

function exportSeasonRecord(season: unknown, accountId: AccountRecord['id']) {
  if (!isRecord(season)) return null;
  const row = season;
  const standing = safeStanding(ownRecord(row.standings, accountId));
  const claims = ownRecord(row.claims, accountId);
  if (!standing && !Array.isArray(claims)) return null;
  return {
    id: typeof row.id === 'string' ? row.id.slice(0, 32) : '',
    ...(standing ? { standing } : {}),
    claimedRewardIds: Array.isArray(claims) ? claims.filter(item => typeof item === 'string').slice(0, 64) : [],
  };
}

function exportSeasonRecords(seasons: unknown, accountId: AccountRecord['id']) {
  return ((seasons || []) as unknown[]).map(season => exportSeasonRecord(season, accountId)).filter(Boolean);
}

function purgeCosmeticRecord(filePath: string, accountId: AccountRecord['id']) {
  const file = readExistingJson(filePath, isRecord);
  if (!file.exists || !Object.prototype.hasOwnProperty.call(file.value, accountId)) return false;
  delete (file.value as AnyRecord)[accountId];
  writeJson(filePath, file.value);
  return true;
}

function purgeAccountSection(section: unknown, accountId: AccountRecord['id']) {
  if (!section || !Object.prototype.hasOwnProperty.call(section, accountId)) return false;
  delete (section as AnyRecord)[accountId];
  return true;
}

function purgeSeasonRecord(season: unknown, accountId: AccountRecord['id']) {
  if (!isRecord(season)) return false;
  const row = season;
  const standingChanged = purgeAccountSection(row.standings, accountId);
  const claimsChanged = purgeAccountSection(row.claims, accountId);
  return standingChanged || claimsChanged;
}

function purgeSeasonRecords(filePath: string, accountId: AccountRecord['id']) {
  const file = readExistingJson(filePath, Array.isArray);
  if (!file.exists) return false;
  let changed = false;
  for (const season of file.value as unknown[]) {
    changed = purgeSeasonRecord(season, accountId) || changed;
  }
  if (!changed) return false;
  writeJson(filePath, file.value);
  return true;
}

// Runs once at startup. A file that cannot be read is left for export and purge to report.
function scrubRetiredSeasonFile(filePath: string) {
  try {
    const file = readExistingJson(filePath, Array.isArray);
    if (file.exists && deleteRetiredPatrolStandings(file.value as unknown[])) writeJson(filePath, file.value);
  } catch (error) {
    console.error('Legacy season data could not be cleaned:', (error as NodeJS.ErrnoException)?.code || 'unreadable file');
  }
}

function safeCosmeticData(account: unknown) {
  if (!isRecord(account)) return null;
  const row = account;
  const owned = Array.isArray(row.owned) ? row.owned.filter(item => typeof item === 'string').slice(0, 200) : [];
  const equipped = isRecord(row.equipped)
    ? Object.fromEntries(Object.entries(row.equipped).filter(([slot, item]) => typeof slot === 'string' && typeof item === 'string').slice(0, 20))
    : {};
  const tokens = Number(row.tokens);
  return { tokens: Number.isFinite(tokens) ? Math.max(0, Math.min(100000, Math.floor(tokens))) : 0, owned, equipped };
}

function safeStanding(standing: unknown) {
  if (!isRecord(standing)) return null;
  const output: Record<string, unknown> = {};
  for (const key of STANDING_FIELDS) {
    if (!Object.prototype.hasOwnProperty.call(standing, key)) continue;
    const value = (standing as AnyRecord)[key];
    if (key === 'lastMatchAt') {
      output[key] = typeof value === 'string' ? value.slice(0, 40) : null;
    } else if (Number.isFinite(Number(value))) {
      output[key] = Number(value);
    }
  }
  return output;
}

function snapshotFile(filePath: string) {
  if (!filePath) return { exists: false, bytes: null };
  try { return { exists: true, bytes: fs.readFileSync(filePath, 'utf8') }; }
  catch (error) { if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') return { exists: false, bytes: null }; throw error; }
}

function restoreFile(filePath: string, saved: SavedFile) {
  // Owner-only when the file has to be recreated; an existing file keeps its mode.
  if (filePath && saved?.exists && typeof saved.bytes === 'string') fs.writeFileSync(filePath, saved.bytes, { encoding: 'utf8', mode: 0o600 });
}

export class RetiredAccountStore {
  paths: Record<string, string>;

  constructor({ seasonsPath, cosmeticsPath }: { seasonsPath?: string; cosmeticsPath?: string } = {}) {
    this.paths = { seasons: seasonsPath || '', cosmetics: cosmeticsPath || '' };
    scrubRetiredSeasonFile(this.paths.seasons);
  }

  snapshot() {
    return Object.fromEntries(Object.entries(this.paths).map(([name, filePath]) => [
      name,
      snapshotFile(filePath),
    ]));
  }

  restoreSnapshot(snapshot: Record<string, SavedFile>) {
    for (const [name, saved] of Object.entries(snapshot || {})) {
      restoreFile(this.paths[name], saved);
    }
  }

  exportForAccount(accountId: AccountRecord['id']) {
    const id = safeId(accountId);
    if (!id) return {};
    const cosmeticsFile = readExistingJson(this.paths.cosmetics, isRecord);
    const seasonsFile = readExistingJson(this.paths.seasons, Array.isArray);
    const output: Record<string, unknown> = {};
    const cosmetics = safeCosmeticData(ownRecord(cosmeticsFile.value, id));
    if (cosmetics) output.cosmetics = cosmetics;
    const seasons = exportSeasonRecords(seasonsFile.value, id);
    if (seasons.length) output.seasons = seasons;
    return output;
  }

  purgeAccount(accountId: AccountRecord['id']) {
    const id = safeId(accountId);
    if (!id) return false;
    const cosmeticsChanged = purgeCosmeticRecord(this.paths.cosmetics, id);
    const seasonsChanged = purgeSeasonRecords(this.paths.seasons, id);
    return cosmeticsChanged || seasonsChanged;
  }
}

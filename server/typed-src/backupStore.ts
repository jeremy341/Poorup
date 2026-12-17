// Checksummed JSON backup helpers. Backups are opt-in through
// POORUP_BACKUP_DIR and never overwrite the live authoritative files.
import fs from 'fs';
import type { AccountRecord } from './accountTypes.js';
import path from 'path';
import crypto from 'crypto';
import { isQuarantinedStore, STORE_DIRECTORY_MODE, STORE_FILE_MODE } from './storeIO.js';

// Tiered retention, per store: the newest DEFAULT_RETENTION verified copies
// always survive. Beyond them, the newest copy of each UTC hour survives for
// HOURLY_WINDOW_MS and the newest copy of each UTC day for DAILY_WINDOW_MS.
type BackupTarget = { target: string; directory: string; file: string };
type BackupCopy = { file: string; takenAt: number; size: number };
type BackupCheck = { success: boolean; valid: boolean; reason: string | null; error?: string; digest?: string; checksum?: string; recordType?: string };
type ErasureCounts = { scrubbed: number; deleted: number; skipped: number };
const DEFAULT_RETENTION = 7;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const HOURLY_WINDOW_MS = 48 * HOUR_MS;
const DAILY_WINDOW_MS = 30 * DAY_MS;
// A candidate smaller than this share of the largest copy taken inside the
// hourly window looks like a truncated live file. Rotation pauses so the good
// copies are not pushed out; the candidate is still written for inspection.
const SHRINK_GUARD_RATIO = 0.5;
const shrinkWarned = new Set<string>();

function safePath(value: unknown) {
  return typeof value === 'string' ? path.resolve(value) : '';
}

function checksumBytes(bytes: string | Buffer) {
  return crypto.createHash('sha256').update(bytes).digest('hex');
}

function atomicWrite(filePath: BackupTarget['target'], bytes: string | Buffer, _encoding?: string) {
  const temp = `${filePath}.${process.pid}.${crypto.randomUUID()}.tmp`;
  let fd = null;
  try {
    fd = fs.openSync(temp, 'w', STORE_FILE_MODE);
    fs.writeFileSync(fd, bytes);
    fs.fchmodSync(fd, STORE_FILE_MODE);
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
    fs.renameSync(temp, filePath);
    // Flush the directory entry too: the rename is not durable until it is.
    fsyncParentDirectory(filePath);
  } catch (error) {
    // A leftover temp file holds the whole store, and nothing ever rotates or
    // erases it: it must not survive a failed write.
    try { if (fd !== null) fs.closeSync(fd); } catch { /* already closed */ }
    try { fs.unlinkSync(temp); } catch { /* best effort */ }
    throw error;
  }
}

// Best effort: Windows cannot open directory handles for fsync.
function fsyncParentDirectory(filePath: BackupTarget['target']) {
  if (process.platform === 'win32') return;
  try {
    const dirHandle = fs.openSync(path.dirname(filePath), 'r');
    try { fs.fsyncSync(dirHandle); } finally { fs.closeSync(dirHandle); }
  } catch { /* best effort */ }
}

function backupName(filePath: BackupTarget['target'], stamp: string) {
  return `${path.basename(filePath)}.${stamp}.json`;
}

// The copy time comes from the name the copy was written under, not its
// mtime: anonymizing a backup rewrites the file and would move its mtime.
const STAMP_PATTERN = /\.(\d{4}-\d{2}-\d{2}T\d{2})-(\d{2})-(\d{2})-(\d{3})Z\.json$/;

function copyTimestamp(file: string, directory: BackupTarget['directory']) {
  const match = file.match(STAMP_PATTERN);
  const parsed = match ? Date.parse(`${match[1]}:${match[2]}:${match[3]}.${match[4]}Z`) : NaN;
  return Number.isFinite(parsed) ? parsed : fs.statSync(path.join(directory, file)).mtimeMs;
}

// Copies are immutable once written, so a copy whose size and mtime are
// unchanged keeps its earlier verification. Without this, every backup run
// would re-hash up to a full retention set on the synchronous request path.
const verificationCache = new Map<string, { size: number; mtimeMs: number; result: BackupCheck }>();

function cachedVerification(file: string) {
  const stat = fs.statSync(file);
  const cached = verificationCache.get(file);
  if (cached && cached.size === stat.size && cached.mtimeMs === stat.mtimeMs) return cached.result;
  const result = verifyBackup(file);
  verificationCache.set(file, { size: stat.size, mtimeMs: stat.mtimeMs, result });
  return result;
}

// Verified copies of one store, newest first. Rotation must never treat a
// tampered or partial candidate as a valid backup, so invalid artifacts are
// left out of retention and kept for operator inspection.
function verifiedCopies(directory: BackupTarget['directory'], prefix: string) {
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory)
    .filter(file => file.startsWith(prefix) && file.endsWith('.json'))
    // A directory in the way of a copy is not a copy: reading it would throw
    // and take the whole rotation down with it.
    .filter(file => fs.statSync(path.join(directory, file)).isFile())
    .filter(file => cachedVerification(path.join(directory, file)).success)
    .map(file => ({ file, takenAt: copyTimestamp(file, directory), size: fs.statSync(path.join(directory, file)).size }))
    .sort((a, b) => b.takenAt - a.takenAt);
}

// Every copy of one store, newest first, including rejected ones so an
// operator can see why. Used by scripts/restore-backup.mjs.
export function listBackupCopies(directory: BackupTarget['directory'], storeFileName: string) {
  const dir = safePath(directory);
  if (!dir || !fs.existsSync(dir)) return [];
  const prefix = `${path.basename(String(storeFileName))}.`;
  return fs.readdirSync(dir)
    .filter(file => file.startsWith(prefix) && file.endsWith('.json'))
    .map(file => {
      const verified = verifyBackup(path.join(dir, file));
      return { file, path: path.join(dir, file), takenAt: copyTimestamp(file, dir), verified: verified.success, reason: verified.reason || null, checksum: verified.checksum || null };
    })
    .sort((a, b) => b.takenAt - a.takenAt);
}

function retainedCopies(copies: BackupCopy[], retention: number, now: number) {
  const keep = new Set(copies.slice(0, Math.max(1, retention)).map(copy => copy.file));
  const hours = new Set();
  const days = new Set();
  for (const copy of copies) {
    const age = now - copy.takenAt;
    const hour = Math.floor(copy.takenAt / HOUR_MS);
    const day = Math.floor(copy.takenAt / DAY_MS);
    if (age <= HOURLY_WINDOW_MS && !hours.has(hour)) {
      hours.add(hour);
      keep.add(copy.file);
    }
    if (age <= DAILY_WINDOW_MS && !days.has(day)) {
      days.add(day);
      keep.add(copy.file);
    }
  }
  return keep;
}

// A crash during a backup write leaves `<store>.json.<stamp>.<pid>.<id>.tmp` behind: a whole store copy that
// no rotation or age pass looks at. Anything older than a backup cycle's write window is a leftover.
const STALE_BACKUP_TEMP_MS = 10 * 60 * 1000;
function sweepStaleBackupTemps(directory: BackupTarget['directory'], prefix: string, now: number) {
  let names;
  try { names = fs.readdirSync(directory); } catch { return; }
  names.filter(name => name.startsWith(prefix) && name.endsWith('.tmp')).forEach(name => {
    const target = path.join(directory, name);
    try {
      if (now - fs.statSync(target).mtimeMs > STALE_BACKUP_TEMP_MS) fs.unlinkSync(target);
    } catch { /* the file is gone or busy; the next pass retries */ }
  });
}

function rotate(directory: BackupTarget['directory'], prefix: string, retention: number, now: number) {
  sweepStaleBackupTemps(directory, prefix, now);
  const copies = verifiedCopies(directory, prefix);
  const keep = retainedCopies(copies, retention, now);
  copies.filter(copy => !keep.has(copy.file)).forEach(copy => {
    fs.unlinkSync(path.join(directory, copy.file));
    verificationCache.delete(path.join(directory, copy.file));
    const sidecar = path.join(directory, copy.file + '.sha256');
    if (fs.existsSync(sidecar)) fs.unlinkSync(sidecar);
  });
}

// The largest copy taken inside the hourly window. A candidate far below it
// is a suspected truncation, so the guard compares against this size.
function largestRecentCopy(copies: BackupCopy[], now: number) {
  return copies
    .filter(copy => now - copy.takenAt <= HOURLY_WINDOW_MS)
    .reduce<BackupCopy | null>((best, copy) => (!best || copy.size > best.size ? copy : best), null);
}

export function backupJsonFile(sourcePath: BackupTarget['target'], backupDirectory: BackupTarget['directory'], { retention = DEFAULT_RETENTION, now = Date.now() }: { retention?: number; now?: number } = {}) {
  const source = safePath(sourcePath);
  const directory = safePath(backupDirectory);
  if (!source || !directory) return { success: false, error: 'Backup paths are required.' };
  if (isQuarantinedStore(source)) {
    // The live file may be an empty stand-in or absent after the corrupt bytes
    // were moved aside. Either way, do not rotate on an incomplete store.
    console.error(`Backup skipped for ${path.basename(source)}: the store was quarantined as corrupt at load and will not be copied until the server restarts.`);
    return { success: false, skipped: true, reason: 'quarantined-at-load', path: null, checksum: null, createdAt: null };
  }
  if (!fs.existsSync(source)) return { success: false, error: 'Source store does not exist.' };
  fs.mkdirSync(directory, { recursive: true, mode: STORE_DIRECTORY_MODE });
  const stamp = new Date(now).toISOString().replace(/[:.]/g, '-');
  const name = backupName(source, stamp);
  const destination = path.join(directory, name);
  const prefix = path.basename(source) + '.';
  const bytes = fs.readFileSync(source);
  const checksum = checksumBytes(bytes);
  const reference = largestRecentCopy(verifiedCopies(directory, prefix), now);
  const rotationSkipped = Boolean(reference) && bytes.length < reference!.size * SHRINK_GUARD_RATIO;
  atomicWrite(destination, bytes);
  atomicWrite(`${destination}.sha256`, `${checksum}  ${name}\n`, 'utf8');
  if (rotationSkipped) {
    if (!shrinkWarned.has(source)) {
      shrinkWarned.add(source);
      console.warn(`Backup rotation paused for ${path.basename(source)}: the live copy is ${bytes.length} bytes, under half of a ${reference!.size}-byte copy from the last 48 hours. Older verified copies are kept until that copy leaves the window; check the store.`);
    }
  } else {
    shrinkWarned.delete(source);
    rotate(directory, prefix, retention, now);
  }
  return { success: true, path: destination, checksum, createdAt: new Date(now).toISOString(), rotationSkipped };
}

export function backupJsonStores(storePaths: Record<string, unknown> = {}, backupDirectory: BackupTarget['directory'], options: { retention?: number; now?: number } = {}) {
  // One store that cannot be copied must not cost the stores after it their
  // backup for the cycle.
  const results = Object.entries(storePaths)
    .filter(([, filePath]) => typeof filePath === 'string')
    .map(([key, filePath]) => {
      try {
        return { key, ...backupJsonFile(filePath as string, backupDirectory, options) };
      } catch (error) {
        return { key, success: false, error: (error as NodeJS.ErrnoException)?.code || (error as Error)?.message || 'Backup failed.' };
      }
    });
  if (!results.length) return { success: false, error: 'No source stores are configured for backup.', results };
  return { success: results.every(result => result.success), results };
}

// A quarantined store may have been moved aside when preserving its corrupt
// bytes failed. Keep it in the cycle even when the live pathname is absent so
// readiness cannot mistake the missing store for a fresh, empty installation.
export function isBackupStoreCandidate(filePath: unknown) {
  return typeof filePath === 'string' && (isQuarantinedStore(filePath) || fs.existsSync(filePath));
}

// The store a copy belongs to (its file name without the time stamp).
function storeGroup(file: string) {
  return STAMP_PATTERN.test(file) ? file.replace(STAMP_PATTERN, '') : '';
}

function newestVerifiedCopyFiles(files: string[], directory: BackupTarget['directory']) {
  const newest = new Map<string, { file: string; takenAt: number }>();
  files.forEach(file => {
    if (!cachedVerification(path.join(directory, file)).success) return;
    const group = storeGroup(file);
    const takenAt = copyTimestamp(file, directory);
    if (!newest.has(group) || takenAt > newest.get(group)!.takenAt) newest.set(group, { file, takenAt });
  });
  return new Set([...newest.values()].map(entry => entry.file));
}

function quarantineInvalidBackup({ target, directory, file }: BackupTarget) {
  const pen = path.join(directory, 'quarantine');
  fs.mkdirSync(pen, { recursive: true });
  fs.renameSync(target, path.join(pen, file));
  const sidecar = `${target}.sha256`;
  if (fs.existsSync(sidecar)) fs.renameSync(sidecar, path.join(pen, `${file}.sha256`));
  console.log(`Quarantined invalid backup: ${file}`);
}

function pruneExpiredBackup(copy: BackupTarget, quarantine: boolean) {
  const { target } = copy;
  const verified = verifyBackup(target);
  if (!verified.success) {
    // Quarantine instead of keeping forever: tampered/partial files leave
    // the live set but stay inspectable under quarantine/.
    if (quarantine) quarantineInvalidBackup(copy);
    return false;
  }
  removeCopy(target);
  return true;
}

export function pruneBackupsByAge(backupDirectory: BackupTarget['directory'], { olderThan = Date.now() - 30 * 86400000, quarantine = true }: { olderThan?: number; quarantine?: boolean } = {}) {
  const directory = safePath(backupDirectory);
  if (!directory || !fs.existsSync(directory)) return 0;
  let removed = 0;
  const files = fs.readdirSync(directory).filter(file => file.endsWith('.json') && fs.statSync(path.join(directory, file)).isFile());
  // The newest verified copy of each store is never aged out: if backups stop
  // being produced, the last good copy is exactly what a restore needs.
  const protectedFiles = newestVerifiedCopyFiles(files, directory);
  // Age comes from the time stamp in the name: a copy rewritten by an erasure
  // gets a new mtime but is not any younger.
  for (const file of files) {
    if (protectedFiles.has(file) || !(copyTimestamp(file, directory) < Number(olderThan))) continue;
    const target = path.join(directory, file);
    if (pruneExpiredBackup({ target, directory, file }, quarantine)) removed += 1;
  }
  return removed;
}

// The credential fields of an account record. A hash of a password, session token or recovery token
// is as good as the secret, so it never survives an erasure. The names are the ones the stores
// actually write: 'sessionToken' alone was never persisted ('sessionTokenHash' is).
const CREDENTIAL_KEYS = new Set([
  'passwordHash',
  'passwordSalt',
  'sessionToken',
  'sessionTokenHash',
  'pendingRecoveryEmailTokenHash',
  'tokenHash'
]);

const RELATION_KEYS = ['requesterId', 'addresseeId', 'blockerId', 'blockedId', 'senderId', 'recipientId', 'reporterId', 'reportedId', 'fromId', 'toId'];

const OMIT_ACCOUNT_FIELD = Symbol('omit-account-field');
const KEEP_ACCOUNT_FIELD = Symbol('keep-account-field');

function shouldRemoveAccountRecord(record: Record<string, unknown>, accountId: AccountRecord['id']) {
  if (record.id === accountId && typeof record.username === 'string') return true;
  // A relationship row (friendship, block, invite, report, cooldown) that names the erased account on either
  // side is dropped, as socialStore.purgeAccount drops it from the live file. Without this the id survives
  // the scrub and the whole backup copy, with every other player's rows, is deleted instead.
  return RELATION_KEYS.some(key => record[key] === accountId);
}

function belongsToErasedAccount(record: Record<string, unknown>, accountId: AccountRecord['id'], inheritedOwnership: boolean) {
  const hasExplicitOwner = typeof record.accountId === 'string' && record.accountId.length > 0;
  return record.accountId === accountId || (inheritedOwnership && !hasExplicitOwner);
}

function ownedFieldReplacement(key: string, child: unknown) {
  if (key === 'accountId' || key === 'username') return null;
  switch (key) {
    case 'displayName':
    case 'displayNameAtMatch':
      return child ? 'ACCOUNT DEACTIVATED' : child;
    case 'recoveryEmail':
    case 'pendingRecoveryEmail':
      return null;
    default:
      return KEEP_ACCOUNT_FIELD;
  }
}

function isErasedAccountReference(key: string, child: unknown, accountId: AccountRecord['id']) {
  return typeof child === 'string' && child === accountId && /account.?id|owner.?id|holder.?id|player.?id/i.test(key);
}

function scrubAccountField(key: string, child: unknown, accountId: AccountRecord['id'], owned: boolean): unknown | typeof OMIT_ACCOUNT_FIELD {
  if (owned && CREDENTIAL_KEYS.has(key)) return OMIT_ACCOUNT_FIELD;
  if (key === accountId) return OMIT_ACCOUNT_FIELD;
  if (owned) {
    const replacement = ownedFieldReplacement(key, child);
    if (replacement !== KEEP_ACCOUNT_FIELD) return replacement;
  }
  if (isErasedAccountReference(key, child, accountId)) return null;
  return scrubAccount(child, accountId, owned);
}

function scrubAccountArray(value: unknown[], accountId: AccountRecord['id'], inheritedOwnership: boolean): unknown[] {
  // Only an element that scrubbed to null (the erased record) is dropped;
  // genuine nulls keep their position.
  return value.map(item => scrubAccount(item, accountId, inheritedOwnership)).filter((item, index) => !(item === null && value[index] !== null));
}

function scrubAccount(value: unknown, accountId: AccountRecord['id'], inheritedOwnership = false): unknown {
  if (Array.isArray(value)) return scrubAccountArray(value, accountId, inheritedOwnership);
  if (!value || typeof value !== 'object') return value;
  const record = value as Record<string, unknown>;
  if (shouldRemoveAccountRecord(record, accountId)) return null;
  // A record that belongs to the erased account keeps neither its id, nor its
  // name, nor its credentials. It is rebuilt field by field, so the same
  // credential rules apply to it as to any other record.
  const owned = belongsToErasedAccount(record, accountId, inheritedOwnership);
  const output: Record<string, unknown> = {};
  Object.entries(value).forEach(([key, child]) => {
    const scrubbed = scrubAccountField(key, child, accountId, owned);
    if (scrubbed !== OMIT_ACCOUNT_FIELD) output[key] = scrubbed;
  });
  return output;
}

function removeCopy(target: BackupTarget['target']) {
  fs.unlinkSync(target);
  verificationCache.delete(target);
  const sidecar = `${target}.sha256`;
  if (fs.existsSync(sidecar)) fs.unlinkSync(sidecar);
}

// A verified copy is rewritten with the account removed and re-signed. If the
// account id survives the rewrite, the copy is deleted instead: erasure must
// not depend on the scrub having found every reference.
function scrubVerifiedCopy(target: BackupTarget['target'], id: string, counts: ErasureCounts) {
  const bytes = fs.readFileSync(target);
  if (!bytes.includes(id)) return;
  const scrubbed = scrubAccount(JSON.parse(bytes.toString('utf8')), id);
  const nextBytes = Buffer.from(JSON.stringify(scrubbed, null, 2) + '\n', 'utf8');
  if (nextBytes.includes(id)) {
    removeCopy(target);
    counts.deleted += 1;
    return;
  }
  if (nextBytes.equals(bytes)) return;
  const checksum = checksumBytes(nextBytes);
  atomicWrite(target, nextBytes);
  atomicWrite(`${target}.sha256`, `${checksum}  ${path.basename(target)}\n`, 'utf8');
  counts.scrubbed += 1;
}

// Copies that cannot be verified (rotation quarantine, store .corrupt-* files,
// tampered or sidecar-less backups) are not trusted for restore, so erasure
// deletes any that still name the account rather than rewriting them.
function removeUnverifiedCopy(target: BackupTarget['target'], id: string, counts: ErasureCounts) {
  if (!fs.readFileSync(target, 'utf8').includes(id)) return;
  removeCopy(target);
  counts.deleted += 1;
}

// The sidecars a store leaves next to itself: the bytes of a file that could
// not be parsed, the records moved aside at load, and the leftovers of a
// failed atomic write. They hold a whole store, so they are erased with it.
const STORE_SIDECAR_PATTERN = /^.+\.json\.(?:corrupt|rejected)-/;
const STORE_TEMP_PATTERN = /^.+\.json\..+\.tmp$/;

function storeSidecars(directory: BackupTarget['directory']) {
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory).filter(file => STORE_SIDECAR_PATTERN.test(file) || STORE_TEMP_PATTERN.test(file));
}

// Every sidecar in the directories of the given stores, not only the ones of
// the stores themselves: a store that is not part of the erasure list still
// left copies of its bytes behind, and those copies still name the account.
function storeCopies(storeFiles: string[]) {
  const directories = [...new Set(storeFiles.map(safePath).filter(Boolean).map(store => path.dirname(store)))];
  return directories.flatMap(directory => storeSidecars(directory).map(file => path.join(directory, file)));
}

// Erases one account from every reachable backup copy: the backup set, its quarantine/ folder,
// and the .corrupt-* copies beside the given live files. Unreachable copies are counted in
// `skipped` so the caller can keep the purge pending.
export function eraseAccountFromBackups(backupDirectory: BackupTarget['directory'], accountId: AccountRecord['id'], { storeFiles = [] }: { storeFiles?: string[] } = {}) {
  const counts = { scrubbed: 0, deleted: 0, skipped: 0 };
  const directory = safePath(backupDirectory);
  const id = typeof accountId === 'string' ? accountId.trim() : '';
  if (!id) return counts;
  const copies = [];
  if (directory && fs.existsSync(directory)) {
    const pen = path.join(directory, 'quarantine');
    // A leftover temp file holds a whole copy and is never rotated or
    // verified, so it is erased like any other copy.
    const isCopy = (file: string) => file.endsWith('.json') || file.endsWith('.tmp');
    copies.push(...fs.readdirSync(directory).filter(isCopy).map(file => ({ target: path.join(directory, file), topLevel: true })));
    if (fs.existsSync(pen)) copies.push(...fs.readdirSync(pen).filter(isCopy).map(file => ({ target: path.join(pen, file), topLevel: false })));
  }
  copies.push(...storeCopies(Array.isArray(storeFiles) ? storeFiles : []).map(target => ({ target, topLevel: false })));
  for (const { target, topLevel } of copies) {
    try {
      if (topLevel && verifyBackup(target).success) scrubVerifiedCopy(target, id, counts);
      else removeUnverifiedCopy(target, id, counts);
    } catch {
      counts.skipped += 1;
    }
  }
  return counts;
}

export function anonymizeAccountInBackups(backupDirectory: BackupTarget['directory'], accountId: AccountRecord['id']) {
  return eraseAccountFromBackups(backupDirectory, accountId).scrubbed;
}

export function createBackupRetentionAdapter(backupDirectory: BackupTarget['directory'], { storeFiles = [] }: { storeFiles?: string[] } = {}) {
  return {
    pruneByAge: (options: {olderThan?: number; quarantine?: boolean}) => pruneBackupsByAge(backupDirectory, options),
    anonymizeAccount: (accountId: AccountRecord['id']) => eraseAccountFromBackups(backupDirectory, accountId, { storeFiles })
  };
}

export function verifyBackup(backupPath: BackupTarget['target']): BackupCheck {
  const file = safePath(backupPath);
  if (!file || !fs.existsSync(file)) return { success: false, valid: false, reason: 'Backup does not exist.', error: 'Backup does not exist.' };
  const bytes = fs.readFileSync(file);
  let parsed;
  try { parsed = JSON.parse(bytes.toString('utf8')); } catch { return { success: false, valid: false, reason: 'Backup is not valid JSON.', error: 'Backup is not valid JSON.' }; }
  const digest = checksumBytes(bytes);
  const sidecarPath = `${file}.sha256`;
  if (!fs.existsSync(sidecarPath)) return { success: false, valid: false, reason: 'Backup checksum sidecar is missing.', digest, checksum: digest, error: 'Backup checksum sidecar is missing.' };
  const sidecar = fs.readFileSync(sidecarPath, 'utf8').trim();
  const match = sidecar.match(/^([a-f0-9]{64})\s+(.+)$/i);
  if (!match || match[1].toLowerCase() !== digest || path.basename(match[2].trim()) !== path.basename(file)) {
    return { success: false, valid: false, reason: 'Backup checksum does not match its sidecar.', digest, checksum: digest, error: 'Backup checksum does not match its sidecar.' };
  }
  return { success: true, valid: true, reason: null, digest, checksum: digest, recordType: Array.isArray(parsed) ? 'array' : typeof parsed };
}

function restoreRoots(allowDirs: string[]) {
  return (Array.isArray(allowDirs) ? allowDirs : [])
    .filter(value => typeof value === 'string')
    .map(value => safePath(value))
    .filter(Boolean);
}

function destinationAllowed(destination: BackupTarget['target'], roots: string[]) {
  if (!roots.length) return true;
  return roots.some(root => destination === root || destination.startsWith(root + path.sep));
}

export function restoreJsonBackup(backupPath: BackupTarget['target'], destinationPath: BackupTarget['target'], { allowDirs = [] }: { allowDirs?: string[] } = {}) {
  const backup = safePath(backupPath);
  const destination = safePath(destinationPath);
  if (!backup || !destination) return { success: false, error: 'Restore paths are required.' };
  // Jail the write: raw '..' segments never resolve inside, and configured
  // allow-lists (e.g. the live data dir) bound absolute destinations.
  if (String(destinationPath).split(/[\\/]/).includes('..')) return { success: false, error: 'Restore destination is invalid.' };
  const roots = restoreRoots(allowDirs);
  if (!destinationAllowed(destination, roots)) {
    return { success: false, error: 'Restore destination is outside the allowed directories.' };
  }
  const verified = verifyBackup(backup);
  if (!verified.success) return verified;
  if (path.dirname(destination) !== path.dirname(backup) && path.basename(destination).includes('..')) return { success: false, error: 'Restore destination is invalid.' };
  fs.mkdirSync(path.dirname(destination), { recursive: true, mode: STORE_DIRECTORY_MODE });
  const temp = `${destination}.${process.pid}.${crypto.randomUUID()}.restore.tmp`;
  try {
    fs.copyFileSync(backup, temp);
    fs.chmodSync(temp, STORE_FILE_MODE);
    // Flush the copy before it replaces the live store, as writeJson does: a power loss right after the
    // rename must not leave a truncated store that the next load quarantines.
    const handle = fs.openSync(temp, 'r+');
    try { fs.fsyncSync(handle); } finally { fs.closeSync(handle); }
    fs.renameSync(temp, destination);
    fsyncParentDirectory(destination);
  } catch (error) {
    try { fs.unlinkSync(temp); } catch { /* the temp file may not exist */ }
    throw error;
  }
  return { success: true, checksum: verified.checksum, path: destination };
}

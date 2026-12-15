import crypto from 'node:crypto';
import fs from 'node:fs';
import { loadJson, writeJson } from './storeIO.js';
import { windowBucket, type RateBucket } from '../rateBuckets.js';
import type { AccountStore } from './accountStore.js';
import type { AccountRecord } from './accountTypes.js';

type Data = Record<string, unknown>;
// Preserve legacy fields and any non-current token kinds on round-trip. Only
// the hash, account ID and kind are required to enter the stored index.
type LoadedToken = Data & { tokenHash: string; accountId: string; kind: string };
type RecoveryToken = LoadedToken & { generation: number };
type TokenKind = 'email-verification' | 'password-reset';
type IssuedToken = { token: string; tokenHash: string; expiresAt: number; generation: number };
type RecoveryAccounts = Partial<Pick<AccountStore, 'getAccountById' | 'findAccountByUsername' | 'listAccounts' | 'accounts' | 'verifyPassword' | 'persist' | 'updatePasswordForRecovery'>>;
type RecoveryMail = {
  to: unknown;
  subject: string;
  template: 'recovery-email-verification' | 'recovery-email-verified' | 'password-reset';
  variables: { actionUrl?: string; username: string };
};
type RecoveryOptions = {
  accountStore?: RecoveryAccounts | null;
  mailAdapter?: { send?: (message: RecoveryMail) => { success?: boolean } | null | undefined | Promise<{ success?: boolean } | null | undefined> } | null;
  sessionStore?: { revokeAllForAccount?: (accountId: string) => unknown } | null;
  now?: () => unknown;
  publicOrigin?: string;
  filePath?: string;
};
type VerifyRequest = { accountId?: string; currentPassword?: unknown; email?: unknown };
type ResetRequest = { username?: unknown; email?: unknown };

function isLoadedToken(input: unknown): input is LoadedToken {
  const entry = input as Partial<LoadedToken> | null | undefined;
  return Boolean(entry && typeof entry.tokenHash === 'string' && typeof entry.accountId === 'string' && typeof entry.kind === 'string');
}

const TOKEN_TTL_MS = 30 * 60 * 1000;
// Password-reset mail limits. They apply to a request that would send mail
// (a verified account and address pair), once per account and once per
// address: one send per cooldown, and at most a handful per window.
const RESET_MAIL_COOLDOWN_MS = 60 * 1000;
const RESET_MAIL_WINDOW_MS = 60 * 60 * 1000;
const RESET_MAIL_MAX_PER_WINDOW = 5;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function hashToken(value: unknown) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function validEmail(value: unknown) {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return EMAIL_RE.test(email) ? email : '';
}

function validPassword(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 8 && value.length <= 72;
}

export function createAccountRecovery({ accountStore, mailAdapter, sessionStore = null, now = Date.now, publicOrigin = '', filePath = '' }: RecoveryOptions = {}) {
  const tokens = new Map<string, RecoveryToken>();
  const knownAccounts = new Map<string, AccountRecord>();
  const latestEmailVerificationGeneration = new Map<string, number>();
  // Every token carries a generation. It orders the requests of one account, so
  // a slow older delivery can tell that a newer request already took over.
  let generation = 0;
  const resetCooldowns = new Map<string, RateBucket>();
  const resetWindows = new Map<string, RateBucket>();

  // True when a reset mail to this account or address is not allowed right
  // now. Otherwise the send is recorded against both keys.
  function resetMailThrottled(keys: string[]) {
    const at = Number(now()) || Date.now();
    const cooling = keys.map(key => windowBucket(resetCooldowns, key, at, RESET_MAIL_COOLDOWN_MS));
    const windows = keys.map(key => windowBucket(resetWindows, key, at, RESET_MAIL_WINDOW_MS));
    if (cooling.some(bucket => bucket.count >= 1) || windows.some(bucket => bucket.count >= RESET_MAIL_MAX_PER_WINDOW)) return true;
    [...cooling, ...windows].forEach(bucket => { bucket.count += 1; });
    return false;
  }

  function persistTokens() {
    if (!filePath) return;
    writeJson(filePath, [...tokens.values()].map(entry => ({ ...entry })));
  }

  function restoreToken(entry: LoadedToken) {
    const candidate = Number(entry.generation);
    // Entries written before generation tracking remain usable until the
    // account has a durable watermark. Thereafter they fail closed because
    // their position relative to a successful reset cannot be established.
    const entryGeneration = Number.isSafeInteger(candidate) && candidate >= 0 ? candidate : 0;
    const account = getAccount(entry.accountId);
    const watermark = Number(account?.consumedPasswordResetGeneration) || 0;
    if (entry.kind === 'password-reset' && watermark > 0 && entryGeneration <= watermark) return true;
    tokens.set(entry.tokenHash, { ...entry, generation: entryGeneration });
    generation = Math.max(generation, entryGeneration);
    return false;
  }

  function loadTokens() {
    if (!filePath || !fs.existsSync(filePath)) return;
    const loaded: unknown[] = loadJson(filePath, value => Array.isArray(value)).value || [];
    generation = Math.max(generation, accountGenerationFloor());
    const removedConsumedReset = loaded.filter(isLoadedToken).slice(0, 5000).map(restoreToken).some(Boolean);
    if (removedConsumedReset) {
      try { persistTokens(); } catch { /* the account watermark still rejects these entries on every restart */ }
    }
  }

  function issue(accountId: string, kind: TokenKind, metadata: { email?: string } = {}): IssuedToken {
    const raw = crypto.randomBytes(32).toString('base64url');
    const issuedAt = Number(now()) || Date.now();
    const accountWatermark = Number(getAccount(accountId)?.consumedPasswordResetGeneration);
    generation = Math.max(generation, accountGenerationFloor(), Number.isSafeInteger(accountWatermark) && accountWatermark >= 0 ? accountWatermark : 0);
    const entry = { tokenHash: hashToken(raw), accountId, kind, issuedAt, expiresAt: issuedAt + TOKEN_TTL_MS, ...metadata, generation: ++generation };
    tokens.set(entry.tokenHash, entry);
    // A token that was not saved is not kept: nobody has received it yet, and
    // after a restart it would not exist anyway.
    try {
      persistTokens();
    } catch (error) {
      tokens.delete(entry.tokenHash);
      throw error;
    }
    return { token: raw, tokenHash: entry.tokenHash, expiresAt: entry.expiresAt, generation: entry.generation };
  }

  // The generation that owns the pending recovery state of an account: the
  // request whose token the pending address was issued with.
  function pendingGeneration(account: AccountRecord | null) {
    const hash = account?.pendingRecoveryEmailTokenHash;
    const entry = typeof hash === 'string' && hash ? tokens.get(hash) : null;
    return entry && Number.isFinite(entry.generation) ? entry.generation : -1;
  }

  // Drops the older tokens of one kind for an account. The removed entries are
  // returned, so a failed write can put them back.
  function supersede(accountId: string, kind: TokenKind, keepGeneration: number) {
    const removed: [string, RecoveryToken][] = [];
    for (const [hash, entry] of [...tokens]) {
      if (entry?.kind !== kind || entry?.accountId !== accountId) continue;
      if (!(Number(entry.generation) < keepGeneration)) continue;
      tokens.delete(hash);
      removed.push([hash, entry]);
    }
    return removed;
  }

  function getAccount(accountId: string | undefined) {
    return accountStore?.getAccountById?.(accountId as string) || null;
  }

  function accountGenerationFloor() {
    const accounts = typeof accountStore?.listAccounts === 'function'
      ? accountStore.listAccounts()
      : accountStore?.accounts instanceof Map
        ? [...accountStore.accounts.values()]
        : [...knownAccounts.values()];
    return accounts.reduce((floor, account) => {
      const value = Number(account?.consumedPasswordResetGeneration);
      return Number.isSafeInteger(value) && value >= 0 ? Math.max(floor, value) : floor;
    }, 0);
  }

  function findAccount(username: unknown) {
    if (typeof accountStore?.findAccountByUsername === 'function') return accountStore.findAccountByUsername(username);
    const normalized = typeof username === 'string' ? username.trim().toLowerCase() : '';
    if (accountStore?.accounts instanceof Map) return [...accountStore.accounts.values()].find(account => account?.username === normalized) || null;
    return knownAccounts.get(normalized) || null;
  }

  // Links are built only from the configured public origin. A link with no
  // origin is never sent, so no token is issued without one.
  function actionLink(route: string, token: string) {
    return `${String(publicOrigin).replace(/\/$/, '')}${route}?token=${encodeURIComponent(token)}`;
  }

  async function deliver(message: RecoveryMail) {
    try {
      const result = await mailAdapter?.send?.(message);
      return result?.success === true;
    } catch {
      return false;
    }
  }

  function discardUndeliveredVerification(tokenHash: string) {
    tokens.delete(tokenHash);
    try { persistTokens(); } catch { /* No matching pending account state can confirm this entry. */ }
  }

  function newerVerificationExists(account: AccountRecord, issuedGeneration: number) {
    const latest = latestEmailVerificationGeneration.get(account.id) || 0;
    return latest > issuedGeneration || pendingGeneration(account) >= issuedGeneration;
  }

  async function requestEmailVerification({ accountId, currentPassword, email }: VerifyRequest = {}) {
    const account = getAccount(accountId);
    // A pending deletion is final for the account's contact details.
    if (account?.accountDeactivated === true) return { success: false, code: 'ACCOUNT_DELETION_PENDING', error: 'Account deletion is pending.' };
    const address = validEmail(email);
    if (!account || !address || !accountStore?.verifyPassword?.(account, currentPassword)) return { success: false, code: 'RECOVERY_REQUEST_INVALID' };
    if (!publicOrigin) return { success: false, code: 'RECOVERY_LINK_UNAVAILABLE', error: 'Recovery email is not available on this server.' };
    let issued;
    try {
      issued = issue(account.id, 'email-verification', { email: address });
    } catch {
      return { success: false, code: 'RECOVERY_MAIL_UNAVAILABLE', error: 'The verification email could not be sent. Try again shortly.' };
    }
    const delivered = await deliver({ to: address, subject: 'Verify your Poorup recovery email', template: 'recovery-email-verification', variables: { actionUrl: actionLink('/account/recovery/verify', issued.token), username: account.username } });
    if (!delivered) {
      // A failed send must not leave a live token nobody received.
      discardUndeliveredVerification(issued.tokenHash);
      return { success: false, code: 'RECOVERY_MAIL_UNAVAILABLE', error: 'The verification email could not be sent. Try again shortly.' };
    }
    return savePendingVerification(account, address, issued);
  }

  function savePendingVerification(account: AccountRecord, address: string, issued: IssuedToken) {
    // The pending state belongs to the newest request: a slow older delivery
    // must not take it back, even if the newer link was already consumed.
    if (newerVerificationExists(account, issued.generation)) {
      discardUndeliveredVerification(issued.tokenHash);
      return { success: true, expiresAt: issued.expiresAt };
    }
    const previous = {
      pendingRecoveryEmail: account.pendingRecoveryEmail,
      pendingRecoveryEmailTokenHash: account.pendingRecoveryEmailTokenHash,
      pendingRecoveryEmailExpiresAt: account.pendingRecoveryEmailExpiresAt,
    };
    account.pendingRecoveryEmail = address;
    account.pendingRecoveryEmailTokenHash = hashToken(issued.token);
    account.pendingRecoveryEmailExpiresAt = issued.expiresAt;
    try {
      accountStore?.persist?.();
    } catch {
      Object.assign(account, previous);
      discardUndeliveredVerification(issued.tokenHash);
      return { success: false, code: 'RECOVERY_MAIL_UNAVAILABLE', error: 'The verification request could not be saved. Try again shortly.' };
    }
    latestEmailVerificationGeneration.set(account.id, issued.generation);
    knownAccounts.set(account.username, account);
    // Only remove older tokens after the new pending state is durable. If the
    // cleanup fails, the account's pending hash rejects them after restart.
    if (supersede(account.id, 'email-verification', issued.generation).length) {
      try { persistTokens(); } catch { /* the pending state is already stored */ }
    }
    return { success: true, expiresAt: issued.expiresAt };
  }

  // An owner-bound caller (the signed-in socket) must match the requesting
  // account. The mail link has no session, so the token itself proves the
  // mailbox and is checked without an account binding.
  function unexpiredToken(token: unknown, kind: RecoveryToken['kind']) {
    const entry = tokens.get(hashToken(token));
    if (!entry || entry.kind !== kind) return null;
    if (Number(entry.expiresAt) <= (Number(now()) || Date.now())) return null;
    return entry;
  }

  function ownsVerification(account: AccountRecord, entry: RecoveryToken) {
    if (account.pendingRecoveryEmail !== entry.email) return false;
    if (entry.generation > 0 || account.pendingRecoveryEmailTokenHash) {
      return account.pendingRecoveryEmailTokenHash === entry.tokenHash;
    }
    return true;
  }

  async function consumeEmailVerification(token: unknown, { accountId = null }: { accountId?: string | null } = {}) {
    const entry = unexpiredToken(token, 'email-verification');
    if (!entry) return false;
    if (accountId && entry.accountId !== accountId) return false;
    const account = getAccount(entry.accountId);
    if (account?.accountDeactivated === true) return false;
    if (!account || !ownsVerification(account, entry)) return false;
    return confirmRecoveryAddress(account, entry);
  }

  async function confirmRecoveryAddress(account: AccountRecord, entry: RecoveryToken) {
    const previous = {
      recoveryEmail: account.recoveryEmail,
      recoveryEmailVerified: account.recoveryEmailVerified,
      pendingRecoveryEmail: account.pendingRecoveryEmail,
      pendingRecoveryEmailTokenHash: account.pendingRecoveryEmailTokenHash,
      pendingRecoveryEmailExpiresAt: account.pendingRecoveryEmailExpiresAt,
    };
    account.recoveryEmail = entry.email;
    account.recoveryEmailVerified = true;
    account.pendingRecoveryEmail = null;
    account.pendingRecoveryEmailTokenHash = null;
    account.pendingRecoveryEmailExpiresAt = null;
    try {
      accountStore?.persist?.();
    } catch {
      Object.assign(account, previous);
      return false;
    }
    tokens.delete(entry.tokenHash);
    try { persistTokens(); } catch { /* the durable account state rejects this stale token after restart */ }
    await deliver({ to: entry.email, subject: 'Poorup recovery email verified', template: 'recovery-email-verified', variables: { username: account.username } });
    return true;
  }

  async function requestPasswordReset({ username, email }: ResetRequest = {}) {
    const account = findAccount(username);
    const address = validEmail(email);
    const matches = account && address && account.recoveryEmailVerified === true && account.recoveryEmail === address;
    // A throttled request is answered and costs like an unmatched pair: no
    // token, no mail, and the same write, so the caller learns nothing.
    if (!matches || !publicOrigin || resetMailThrottled([`account:${account.id}`, `address:${address}`])) {
      // A match pays for a synchronous token-file write; an unmatched pair does
      // the same write (of the unchanged set), so latency does not tell them apart.
      try { persistTokens(); } catch { /* the response must not depend on the disk */ }
      return { success: true, sent: false };
    }
    // The link delivered earlier stays usable until its replacement arrives:
    // a failed mail must not leave the owner without a way in.
    let issued;
    try {
      issued = issue(account.id, 'password-reset');
    } catch {
      // Nothing was saved or mailed, so the previous reset token stays valid.
      return { success: true, sent: false };
    }
    // Delivery is not awaited: a matched address would otherwise answer slower
    // than an unmatched one by the mail round trip.
    void deliver({ to: address, subject: 'Reset your Poorup password', template: 'password-reset', variables: { actionUrl: actionLink('/account/recovery/reset', issued.token), username: account.username } }).then((delivered) => {
      if (!delivered) {
        // The replacement never arrived: drop its token, keep the old link.
        tokens.delete(issued.tokenHash);
        try { persistTokens(); } catch { /* the in-memory revocation still stands */ }
        return;
      }
      // The replacement is delivered, so the older links are dead from now on.
      const removed = supersede(account.id, 'password-reset', issued.generation);
      if (!removed.length) return;
      try {
        persistTokens();
      } catch {
        // The file still lists the older links: keep them alive in memory too.
        for (const [hash, entry] of removed) tokens.set(hash, entry);
      }
    });
    return { success: true, sent: true, expiresAt: issued.expiresAt };
  }

  function activePasswordReset(token: unknown, newPassword: unknown) {
    const entry = unexpiredToken(token, 'password-reset');
    if (!entry || !validPassword(newPassword)) return null;
    return entry;
  }

  function nextConsumedGeneration(account: AccountRecord, entry: RecoveryToken) {
    const marker = Number(account.consumedPasswordResetGeneration) || 0;
    const entryGeneration = Number(entry.generation) || 0;
    if (entryGeneration > 0 && entryGeneration <= marker) return null;
    // A legacy token without a generation consumes the next durable value;
    // this also invalidates every reset token issued before the completion.
    return Math.max(generation, accountGenerationFloor(), marker, entryGeneration) + (entryGeneration === 0 ? 1 : 0);
  }

  function applyPasswordReset(account: AccountRecord, newPassword: unknown, consumedGeneration: number) {
    if (typeof accountStore?.updatePasswordForRecovery !== 'function') return false;
    try {
      if (sessionStore) {
        if (typeof sessionStore.revokeAllForAccount !== 'function') return false;
        // Revocation is persisted before the credential changes. If it fails,
        // the password and token remain untouched so the user can retry.
        sessionStore.revokeAllForAccount(account.id);
      }
      return accountStore.updatePasswordForRecovery(account.id, newPassword, consumedGeneration) === true;
    } catch {
      return false;
    }
  }

  async function consumePasswordReset(token: unknown, newPassword: unknown) {
    const entry = activePasswordReset(token, newPassword);
    if (!entry) return false;
    const account = getAccount(entry.accountId);
    if (!account) return false;
    const consumedGeneration = nextConsumedGeneration(account, entry);
    if (consumedGeneration === null || !applyPasswordReset(account, newPassword, consumedGeneration)) return false;
    generation = Math.max(generation, consumedGeneration);
    tokens.delete(entry.tokenHash);
    // The account write is the durable consumed-token marker. This cleanup
    // removes the token hash when available, but cannot make it replayable.
    try { persistTokens(); } catch { /* the account watermark remains authoritative */ }
    return true;
  }

  function prune() {
    const timestamp = Number(now()) || Date.now();
    let removed = 0;
    for (const [key, entry] of tokens) if (Number(entry.expiresAt) <= timestamp) { tokens.delete(key); removed += 1; }
    if (removed) persistTokens();
    return removed;
  }

  // Erasure: a verification token holds the account's address, so it goes with
  // the account instead of waiting for expiry.
  function purgeAccount(accountId: string) {
    let removed = 0;
    for (const [key, entry] of tokens) if (entry.accountId === accountId) { tokens.delete(key); removed += 1; }
    if (removed) persistTokens();
    return removed;
  }

  loadTokens();
  return { requestEmailVerification, consumeEmailVerification, requestPasswordReset, consumePasswordReset, prune, purgeAccount, tokenCount: () => tokens.size };
}

export { hashToken };

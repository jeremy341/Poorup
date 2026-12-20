import crypto from 'node:crypto';
import { isQuarantinedStore, loadJson, writeJson } from './storeIO.js';

export const ADMIN_MCP_CREDENTIAL_STORE_VERSION = 1;
export const ADMIN_MCP_CREDENTIAL_LIMIT = 20;
export const ADMIN_MCP_CREDENTIAL_MAX_NAME_LENGTH = 80;
export const ADMIN_MCP_CREDENTIAL_MAX_EXPIRY_DAYS = 365;

export type AdminMcpCredentialScope = 'read' | 'operate';
export type AdminMcpCredentialDescriptor = {
  id: string;
  name: string;
  scope: AdminMcpCredentialScope;
  createdAt: string;
  expiresAt: string;
};
export type AdminMcpCredentialIdentity = {
  accountId: string;
  tokenId: string;
  scope: AdminMcpCredentialScope;
};
export type AdminMcpCredentialIssueInput = {
  name: unknown;
  scope: unknown;
  expiresInDays: unknown;
};
export type AdminMcpCredentialStore = Readonly<{
  list(accountId: string): AdminMcpCredentialDescriptor[];
  issue(accountId: string, input: AdminMcpCredentialIssueInput): { token: string; credential: AdminMcpCredentialDescriptor };
  revoke(accountId: string, id: string): boolean;
  authenticate(authorizationHeader: unknown): AdminMcpCredentialIdentity | null;
  revokeAll(accountId: string): number;
}>;

type StoredToken = AdminMcpCredentialDescriptor & {
  accountId: string;
  tokenHash: string;
};
type StoreData = { version: typeof ADMIN_MCP_CREDENTIAL_STORE_VERSION; tokens: StoredToken[] };
type StoreOptions = { filePath: string; now?: () => number };
type StoreErrorCode = 'INVALID_INPUT' | 'TOKEN_LIMIT';

export class AdminMcpCredentialError extends Error {
  readonly code: StoreErrorCode;

  constructor(message: string, code: StoreErrorCode) {
    super(message);
    this.name = 'AdminMcpCredentialError';
    this.code = code;
  }
}

const ACCOUNT_ID = /^[^\u0000-\u001f\u007f]{1,128}$/;
const TOKEN_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TOKEN_HASH = /^[0-9a-f]{64}$/;
const TOKEN_PREFIX = 'pupmcp_';
const MAX_STORED_TOKENS = 10_000;
const MAX_AUTHORIZATION_LENGTH = 128;
const STORED_TOKEN_KEYS = ['accountId', 'createdAt', 'expiresAt', 'id', 'name', 'scope', 'tokenHash'];
const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;

type StoreContext = {
  filePath: string;
  now: () => number;
  data: StoreData;
};
type ValidIssueInput = {
  name: string;
  scope: AdminMcpCredentialScope;
  expiresInDays: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function canonicalIso(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) && new Date(parsed).toISOString() === value;
}

function hasExpectedStoredTokenFields(value: Record<string, unknown>) {
  const keys = Object.keys(value).sort();
  return keys.length === STORED_TOKEN_KEYS.length
    && keys.every((key, index) => key === STORED_TOKEN_KEYS[index]);
}

function isCredentialScope(value: unknown): value is AdminMcpCredentialScope {
  return value === 'read' || value === 'operate';
}

function isStoredTokenId(value: unknown) {
  return typeof value === 'string' && TOKEN_ID.test(value);
}

function isStoredAccountId(value: unknown) {
  return typeof value === 'string' && ACCOUNT_ID.test(value) && value.trim() === value;
}

function hasStoredTokenIdentity(value: Record<string, unknown>) {
  return isStoredTokenId(value.id) && isStoredAccountId(value.accountId);
}

function isStoredCredentialName(value: unknown) {
  return typeof value === 'string'
    && value.length > 0
    && value.length <= ADMIN_MCP_CREDENTIAL_MAX_NAME_LENGTH
    && value.trim() === value
    && !/[\u0000-\u001f\u007f]/.test(value);
}

function hasStoredTokenPresentation(value: Record<string, unknown>) {
  return isStoredCredentialName(value.name) && isCredentialScope(value.scope);
}

function hasStoredTokenLifetime(value: Record<string, unknown>) {
  if (!canonicalIso(value.createdAt) || !canonicalIso(value.expiresAt)) return false;
  return Date.parse(value.expiresAt) > Date.parse(value.createdAt);
}

function hasStoredTokenHash(value: Record<string, unknown>) {
  return typeof value.tokenHash === 'string' && TOKEN_HASH.test(value.tokenHash);
}

function validStoredToken(value: unknown): value is StoredToken {
  if (!isRecord(value) || !hasExpectedStoredTokenFields(value)) return false;
  return hasStoredTokenIdentity(value)
    && hasStoredTokenPresentation(value)
    && hasStoredTokenLifetime(value)
    && hasStoredTokenHash(value);
}

function validStoreData(value: unknown): value is StoreData {
  if (!isRecord(value) || value.version !== ADMIN_MCP_CREDENTIAL_STORE_VERSION || !Array.isArray(value.tokens)) return false;
  if (value.tokens.length > MAX_STORED_TOKENS || !value.tokens.every(validStoredToken)) return false;
  const ids = new Set<string>();
  for (const token of value.tokens) {
    if (ids.has(token.id)) return false;
    ids.add(token.id);
  }
  return true;
}

function accountId(value: unknown) {
  if (typeof value !== 'string') throw new AdminMcpCredentialError('An account is required.', 'INVALID_INPUT');
  const cleaned = value.trim();
  if (!ACCOUNT_ID.test(cleaned)) throw new AdminMcpCredentialError('The account ID is invalid.', 'INVALID_INPUT');
  return cleaned;
}

function descriptor(token: StoredToken): AdminMcpCredentialDescriptor {
  // Keep this explicit: storage-only data such as the account ID and token hash
  // must never drift into browser list responses.
  return {
    id: token.id,
    name: token.name,
    scope: token.scope,
    createdAt: token.createdAt,
    expiresAt: token.expiresAt,
  };
}

function tokenDigest(token: string) {
  return crypto.createHash('sha256').update(token, 'utf8').digest();
}

function requireStorePath(filePath: unknown): string {
  if (typeof filePath !== 'string' || !filePath.trim()) throw new Error('Admin MCP credentials require a durable store path.');
  if (isQuarantinedStore(filePath)) throw new Error('Admin MCP credential storage is quarantined and requires operator review.');
  return filePath;
}

function loadStoreData(filePath: string): StoreData {
  const loaded = loadJson(filePath, validStoreData);
  if (loaded.corrupt || isQuarantinedStore(filePath)) {
    throw new Error('Admin MCP credential storage is corrupt and requires operator review.');
  }
  if (loaded.value !== null) {
    if (!validStoreData(loaded.value)) throw new Error('Admin MCP credential storage is invalid.');
    return loaded.value;
  }
  if (loaded.missing === true) return { version: ADMIN_MCP_CREDENTIAL_STORE_VERSION, tokens: [] };
  throw new Error('Admin MCP credential storage could not be loaded.');
}

function currentTime(now: () => number) {
  const value = now();
  if (!Number.isFinite(value)) throw new Error('The credential clock is invalid.');
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw new Error('The credential clock is invalid.');
  return date.getTime();
}

function save(context: StoreContext, tokens: StoredToken[]) {
  // StoreIO writes through a fsynced temporary file and atomic rename. Memory
  // only changes after that durable write succeeds.
  writeJson(context.filePath, { version: ADMIN_MCP_CREDENTIAL_STORE_VERSION, tokens });
  context.data = { version: ADMIN_MCP_CREDENTIAL_STORE_VERSION, tokens };
}

function listCredentials(context: StoreContext, forAccount: unknown): AdminMcpCredentialDescriptor[] {
  const owner = accountId(forAccount);
  return context.data.tokens
    .filter(token => token.accountId === owner)
    .map(descriptor)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
}

function requireIssueRecord(input: AdminMcpCredentialIssueInput): Record<string, unknown> {
  if (!isRecord(input)) throw new AdminMcpCredentialError('Credential details are required.', 'INVALID_INPUT');
  return input;
}

function requireCredentialName(value: unknown): string {
  if (typeof value !== 'string' || value.length > ADMIN_MCP_CREDENTIAL_MAX_NAME_LENGTH * 2) {
    throw new AdminMcpCredentialError(`The name must be ${ADMIN_MCP_CREDENTIAL_MAX_NAME_LENGTH} characters or fewer.`, 'INVALID_INPUT');
  }
  const name = value.trim();
  if (!name || name.length > ADMIN_MCP_CREDENTIAL_MAX_NAME_LENGTH || /[\u0000-\u001f\u007f]/.test(name)) {
    throw new AdminMcpCredentialError(`The name must be 1 to ${ADMIN_MCP_CREDENTIAL_MAX_NAME_LENGTH} printable characters.`, 'INVALID_INPUT');
  }
  return name;
}

function requireCredentialScope(value: unknown): AdminMcpCredentialScope {
  if (!isCredentialScope(value)) {
    throw new AdminMcpCredentialError('Choose the read or operate scope.', 'INVALID_INPUT');
  }
  return value;
}

function isValidExpiryDays(value: unknown): value is number {
  return typeof value === 'number'
    && Number.isInteger(value)
    && value >= 1
    && value <= ADMIN_MCP_CREDENTIAL_MAX_EXPIRY_DAYS;
}

function requireExpiryDays(value: unknown): number {
  if (!isValidExpiryDays(value)) {
    throw new AdminMcpCredentialError(`Expiry must be a whole number from 1 to ${ADMIN_MCP_CREDENTIAL_MAX_EXPIRY_DAYS} days.`, 'INVALID_INPUT');
  }
  return value;
}

function validateIssueInput(input: AdminMcpCredentialIssueInput): ValidIssueInput {
  const record = requireIssueRecord(input);
  return {
    name: requireCredentialName(record.name),
    scope: requireCredentialScope(record.scope),
    expiresInDays: requireExpiryDays(record.expiresInDays),
  };
}

function requireCredentialCapacity(context: StoreContext, owner: string, createdAt: string) {
  const activeCount = context.data.tokens.filter(token => token.accountId === owner && token.expiresAt > createdAt).length;
  if (activeCount >= ADMIN_MCP_CREDENTIAL_LIMIT) {
    throw new AdminMcpCredentialError(`Each administrator may have at most ${ADMIN_MCP_CREDENTIAL_LIMIT} active credentials.`, 'TOKEN_LIMIT');
  }
}

function createCredentialRecord(owner: string, input: ValidIssueInput, timestamp: number) {
  const id = crypto.randomUUID();
  const token = `${TOKEN_PREFIX}${crypto.randomBytes(32).toString('base64url')}`;
  const createdAt = new Date(timestamp).toISOString();
  const expiresAt = new Date(timestamp + input.expiresInDays * MILLISECONDS_PER_DAY).toISOString();
  const record: StoredToken = {
    id,
    accountId: owner,
    name: input.name,
    scope: input.scope,
    createdAt,
    expiresAt,
    tokenHash: tokenDigest(token).toString('hex'),
  };
  return { token, createdAt, record };
}

function retainUnexpiredCredentials(tokens: StoredToken[], createdAt: string) {
  return tokens.filter(existing => existing.expiresAt > createdAt);
}

function issueCredential(context: StoreContext, forAccount: unknown, input: AdminMcpCredentialIssueInput) {
  const owner = accountId(forAccount);
  const validatedInput = validateIssueInput(input);
  const timestamp = currentTime(context.now);
  const createdAt = new Date(timestamp).toISOString();
  requireCredentialCapacity(context, owner, createdAt);

  const issued = createCredentialRecord(owner, validatedInput, timestamp);
  const candidate = [...retainUnexpiredCredentials(context.data.tokens, createdAt), issued.record];
  if (candidate.length > MAX_STORED_TOKENS) throw new AdminMcpCredentialError('The credential store is at capacity.', 'TOKEN_LIMIT');
  save(context, candidate);
  return { token: issued.token, credential: descriptor(issued.record) };
}

function revokeCredential(context: StoreContext, forAccount: unknown, credentialId: unknown) {
  const owner = accountId(forAccount);
  if (typeof credentialId !== 'string' || !TOKEN_ID.test(credentialId)) return false;
  const index = context.data.tokens.findIndex(token => token.id === credentialId && token.accountId === owner);
  if (index < 0) return false;
  const candidate = [...context.data.tokens.slice(0, index), ...context.data.tokens.slice(index + 1)];
  save(context, candidate);
  return true;
}

function parseBearerCredential(authorizationHeader: unknown): string | null {
  if (typeof authorizationHeader !== 'string' || authorizationHeader.length > MAX_AUTHORIZATION_LENGTH) return null;
  const match = /^Bearer ([A-Za-z0-9_-]+)$/i.exec(authorizationHeader);
  if (!match || !match[1].startsWith(TOKEN_PREFIX)) return null;
  return match[1];
}

function findActiveCredential(context: StoreContext, tokenValue: string): StoredToken | null {
  const digest = tokenDigest(tokenValue);
  const timestamp = currentTime(context.now);
  const at = new Date(timestamp).toISOString();
  let matched: StoredToken | null = null;
  for (const token of context.data.tokens) {
    const expected = Buffer.from(token.tokenHash, 'hex');
    const equal = crypto.timingSafeEqual(digest, expected);
    if (equal && token.expiresAt > at) matched = token;
  }
  return matched;
}

function authenticateCredential(context: StoreContext, authorizationHeader: unknown): AdminMcpCredentialIdentity | null {
  const tokenValue = parseBearerCredential(authorizationHeader);
  if (tokenValue === null) return null;
  const matched = findActiveCredential(context, tokenValue);
  return matched ? { accountId: matched.accountId, tokenId: matched.id, scope: matched.scope } : null;
}

function revokeAllCredentials(context: StoreContext, forAccount: unknown) {
  const owner = accountId(forAccount);
  const candidate = context.data.tokens.filter(token => token.accountId !== owner);
  const revoked = context.data.tokens.length - candidate.length;
  if (revoked > 0) save(context, candidate);
  return revoked;
}

export function createAdminMcpTokenStore({ filePath, now = () => Date.now() }: StoreOptions) {
  const path = requireStorePath(filePath);
  const context: StoreContext = { filePath: path, now, data: loadStoreData(path) };
  return Object.freeze({
    authenticate: (authorizationHeader: unknown) => authenticateCredential(context, authorizationHeader),
    issue: (forAccount: unknown, input: AdminMcpCredentialIssueInput) => issueCredential(context, forAccount, input),
    list: (forAccount: unknown) => listCredentials(context, forAccount),
    revoke: (forAccount: unknown, credentialId: unknown) => revokeCredential(context, forAccount, credentialId),
    revokeAll: (forAccount: unknown) => revokeAllCredentials(context, forAccount),
  });
}

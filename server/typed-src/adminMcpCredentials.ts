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

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function canonicalIso(value: unknown) {
  if (typeof value !== 'string') return false;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) && new Date(parsed).toISOString() === value;
}

function validStoredToken(value: unknown): value is StoredToken {
  if (!isRecord(value)) return false;
  const expected = ['accountId', 'createdAt', 'expiresAt', 'id', 'name', 'scope', 'tokenHash'];
  const keys = Object.keys(value).sort();
  if (keys.length !== expected.length || keys.some((key, index) => key !== expected[index])) return false;
  return typeof value.id === 'string' && TOKEN_ID.test(value.id)
    && typeof value.accountId === 'string' && ACCOUNT_ID.test(value.accountId) && value.accountId.trim() === value.accountId
    && typeof value.name === 'string' && value.name.length > 0 && value.name.length <= ADMIN_MCP_CREDENTIAL_MAX_NAME_LENGTH
    && value.name.trim() === value.name && !/[\u0000-\u001f\u007f]/.test(value.name)
    && (value.scope === 'read' || value.scope === 'operate')
    && canonicalIso(value.createdAt) && canonicalIso(value.expiresAt)
    && Date.parse(value.expiresAt as string) > Date.parse(value.createdAt as string)
    && typeof value.tokenHash === 'string' && TOKEN_HASH.test(value.tokenHash);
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

export function createAdminMcpTokenStore({ filePath, now = () => Date.now() }: StoreOptions) {
  if (typeof filePath !== 'string' || !filePath.trim()) throw new Error('Admin MCP credentials require a durable store path.');
  if (isQuarantinedStore(filePath)) throw new Error('Admin MCP credential storage is quarantined and requires operator review.');

  let data: StoreData = { version: ADMIN_MCP_CREDENTIAL_STORE_VERSION, tokens: [] };
  const loaded = loadJson(filePath, validStoreData);
  if (loaded.corrupt || isQuarantinedStore(filePath)) {
    throw new Error('Admin MCP credential storage is corrupt and requires operator review.');
  }
  if (loaded.value !== null) {
    if (!validStoreData(loaded.value)) throw new Error('Admin MCP credential storage is invalid.');
    data = loaded.value;
  } else if (loaded.missing !== true) {
    throw new Error('Admin MCP credential storage could not be loaded.');
  }

  function currentTime() {
    const value = now();
    if (!Number.isFinite(value)) throw new Error('The credential clock is invalid.');
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) throw new Error('The credential clock is invalid.');
    return date.getTime();
  }

  function save(tokens: StoredToken[]) {
    // StoreIO writes through a fsynced temporary file and atomic rename. Memory
    // only changes after that durable write succeeds.
    writeJson(filePath, { version: ADMIN_MCP_CREDENTIAL_STORE_VERSION, tokens });
    data = { version: ADMIN_MCP_CREDENTIAL_STORE_VERSION, tokens };
  }

  function list(forAccount: unknown): AdminMcpCredentialDescriptor[] {
    const owner = accountId(forAccount);
    return data.tokens
      .filter(token => token.accountId === owner)
      .map(descriptor)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
  }

  function issue(forAccount: unknown, input: AdminMcpCredentialIssueInput) {
    const owner = accountId(forAccount);
    if (!isRecord(input)) throw new AdminMcpCredentialError('Credential details are required.', 'INVALID_INPUT');
    if (typeof input.name !== 'string' || input.name.length > ADMIN_MCP_CREDENTIAL_MAX_NAME_LENGTH * 2) {
      throw new AdminMcpCredentialError(`The name must be ${ADMIN_MCP_CREDENTIAL_MAX_NAME_LENGTH} characters or fewer.`, 'INVALID_INPUT');
    }
    const name = input.name.trim();
    if (!name || name.length > ADMIN_MCP_CREDENTIAL_MAX_NAME_LENGTH || /[\u0000-\u001f\u007f]/.test(name)) {
      throw new AdminMcpCredentialError(`The name must be 1 to ${ADMIN_MCP_CREDENTIAL_MAX_NAME_LENGTH} printable characters.`, 'INVALID_INPUT');
    }
    if (input.scope !== 'read' && input.scope !== 'operate') {
      throw new AdminMcpCredentialError('Choose the read or operate scope.', 'INVALID_INPUT');
    }
    const expiresInDays = input.expiresInDays;
    if (typeof expiresInDays !== 'number' || !Number.isInteger(expiresInDays) || expiresInDays < 1 || expiresInDays > ADMIN_MCP_CREDENTIAL_MAX_EXPIRY_DAYS) {
      throw new AdminMcpCredentialError(`Expiry must be a whole number from 1 to ${ADMIN_MCP_CREDENTIAL_MAX_EXPIRY_DAYS} days.`, 'INVALID_INPUT');
    }

    const timestamp = currentTime();
    const active = data.tokens.filter(token => token.expiresAt > new Date(timestamp).toISOString());
    const ownedActive = active.filter(token => token.accountId === owner).length;
    if (ownedActive >= ADMIN_MCP_CREDENTIAL_LIMIT) {
      throw new AdminMcpCredentialError(`Each administrator may have at most ${ADMIN_MCP_CREDENTIAL_LIMIT} active credentials.`, 'TOKEN_LIMIT');
    }

    const id = crypto.randomUUID();
    const token = `${TOKEN_PREFIX}${crypto.randomBytes(32).toString('base64url')}`;
    const createdAt = new Date(timestamp).toISOString();
    const expiresAt = new Date(timestamp + expiresInDays * 24 * 60 * 60 * 1000).toISOString();
    const record: StoredToken = {
      id,
      accountId: owner,
      name,
      scope: input.scope,
      createdAt,
      expiresAt,
      tokenHash: tokenDigest(token).toString('hex'),
    };
    const candidate = [...data.tokens.filter(existing => existing.expiresAt > createdAt), record];
    if (candidate.length > MAX_STORED_TOKENS) throw new AdminMcpCredentialError('The credential store is at capacity.', 'TOKEN_LIMIT');
    save(candidate);
    return { token, credential: descriptor(record) };
  }

  function revoke(forAccount: unknown, credentialId: unknown) {
    const owner = accountId(forAccount);
    if (typeof credentialId !== 'string' || !TOKEN_ID.test(credentialId)) return false;
    const index = data.tokens.findIndex(token => token.id === credentialId && token.accountId === owner);
    if (index < 0) return false;
    const candidate = [...data.tokens.slice(0, index), ...data.tokens.slice(index + 1)];
    save(candidate);
    return true;
  }

  function authenticate(authorizationHeader: unknown): AdminMcpCredentialIdentity | null {
    if (typeof authorizationHeader !== 'string' || authorizationHeader.length > MAX_AUTHORIZATION_LENGTH) return null;
    const match = /^Bearer ([A-Za-z0-9_-]+)$/i.exec(authorizationHeader);
    if (!match || !match[1].startsWith(TOKEN_PREFIX)) return null;
    const digest = tokenDigest(match[1]);
    const timestamp = currentTime();
    const at = new Date(timestamp).toISOString();
    let matched: StoredToken | null = null;
    for (const token of data.tokens) {
      const expected = Buffer.from(token.tokenHash, 'hex');
      const equal = crypto.timingSafeEqual(digest, expected);
      if (equal && token.expiresAt > at) matched = token;
    }
    return matched ? { accountId: matched.accountId, tokenId: matched.id, scope: matched.scope } : null;
  }

  function revokeAll(forAccount: unknown) {
    const owner = accountId(forAccount);
    const candidate = data.tokens.filter(token => token.accountId !== owner);
    const revoked = data.tokens.length - candidate.length;
    if (revoked > 0) save(candidate);
    return revoked;
  }

  return Object.freeze({ authenticate, issue, list, revoke, revokeAll });
}

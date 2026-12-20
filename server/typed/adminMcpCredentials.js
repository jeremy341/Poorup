import crypto from 'node:crypto';
import { isQuarantinedStore, loadJson, writeJson } from './storeIO.js';
export const ADMIN_MCP_CREDENTIAL_STORE_VERSION = 1;
export const ADMIN_MCP_CREDENTIAL_LIMIT = 20;
export const ADMIN_MCP_CREDENTIAL_MAX_NAME_LENGTH = 80;
export const ADMIN_MCP_CREDENTIAL_MAX_EXPIRY_DAYS = 365;
export class AdminMcpCredentialError extends Error {
    code;
    constructor(message, code) {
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
function isRecord(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}
function canonicalIso(value) {
    if (typeof value !== 'string')
        return false;
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) && new Date(parsed).toISOString() === value;
}
function hasExpectedStoredTokenFields(value) {
    const keys = Object.keys(value).sort();
    return keys.length === STORED_TOKEN_KEYS.length
        && keys.every((key, index) => key === STORED_TOKEN_KEYS[index]);
}
function isCredentialScope(value) {
    return value === 'read' || value === 'operate';
}
function isStoredTokenId(value) {
    return typeof value === 'string' && TOKEN_ID.test(value);
}
function isStoredAccountId(value) {
    return typeof value === 'string' && ACCOUNT_ID.test(value) && value.trim() === value;
}
function hasStoredTokenIdentity(value) {
    return isStoredTokenId(value.id) && isStoredAccountId(value.accountId);
}
function isStoredCredentialName(value) {
    return typeof value === 'string'
        && value.length > 0
        && value.length <= ADMIN_MCP_CREDENTIAL_MAX_NAME_LENGTH
        && value.trim() === value
        && !/[\u0000-\u001f\u007f]/.test(value);
}
function hasStoredTokenPresentation(value) {
    return isStoredCredentialName(value.name) && isCredentialScope(value.scope);
}
function hasStoredTokenLifetime(value) {
    if (!canonicalIso(value.createdAt) || !canonicalIso(value.expiresAt))
        return false;
    return Date.parse(value.expiresAt) > Date.parse(value.createdAt);
}
function hasStoredTokenHash(value) {
    return typeof value.tokenHash === 'string' && TOKEN_HASH.test(value.tokenHash);
}
function validStoredToken(value) {
    if (!isRecord(value) || !hasExpectedStoredTokenFields(value))
        return false;
    return hasStoredTokenIdentity(value)
        && hasStoredTokenPresentation(value)
        && hasStoredTokenLifetime(value)
        && hasStoredTokenHash(value);
}
function validStoreData(value) {
    if (!isRecord(value) || value.version !== ADMIN_MCP_CREDENTIAL_STORE_VERSION || !Array.isArray(value.tokens))
        return false;
    if (value.tokens.length > MAX_STORED_TOKENS || !value.tokens.every(validStoredToken))
        return false;
    const ids = new Set();
    for (const token of value.tokens) {
        if (ids.has(token.id))
            return false;
        ids.add(token.id);
    }
    return true;
}
function accountId(value) {
    if (typeof value !== 'string')
        throw new AdminMcpCredentialError('An account is required.', 'INVALID_INPUT');
    const cleaned = value.trim();
    if (!ACCOUNT_ID.test(cleaned))
        throw new AdminMcpCredentialError('The account ID is invalid.', 'INVALID_INPUT');
    return cleaned;
}
function descriptor(token) {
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
function tokenDigest(token) {
    return crypto.createHash('sha256').update(token, 'utf8').digest();
}
function requireStorePath(filePath) {
    if (typeof filePath !== 'string' || !filePath.trim())
        throw new Error('Admin MCP credentials require a durable store path.');
    if (isQuarantinedStore(filePath))
        throw new Error('Admin MCP credential storage is quarantined and requires operator review.');
    return filePath;
}
function loadStoreData(filePath) {
    const loaded = loadJson(filePath, validStoreData);
    if (loaded.corrupt || isQuarantinedStore(filePath)) {
        throw new Error('Admin MCP credential storage is corrupt and requires operator review.');
    }
    if (loaded.value !== null) {
        if (!validStoreData(loaded.value))
            throw new Error('Admin MCP credential storage is invalid.');
        return loaded.value;
    }
    if (loaded.missing === true)
        return { version: ADMIN_MCP_CREDENTIAL_STORE_VERSION, tokens: [] };
    throw new Error('Admin MCP credential storage could not be loaded.');
}
function currentTime(now) {
    const value = now();
    if (!Number.isFinite(value))
        throw new Error('The credential clock is invalid.');
    const date = new Date(value);
    if (!Number.isFinite(date.getTime()))
        throw new Error('The credential clock is invalid.');
    return date.getTime();
}
function save(context, tokens) {
    // StoreIO writes through a fsynced temporary file and atomic rename. Memory
    // only changes after that durable write succeeds.
    writeJson(context.filePath, { version: ADMIN_MCP_CREDENTIAL_STORE_VERSION, tokens });
    context.data = { version: ADMIN_MCP_CREDENTIAL_STORE_VERSION, tokens };
}
function listCredentials(context, forAccount) {
    const owner = accountId(forAccount);
    return context.data.tokens
        .filter(token => token.accountId === owner)
        .map(descriptor)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
}
function requireIssueRecord(input) {
    if (!isRecord(input))
        throw new AdminMcpCredentialError('Credential details are required.', 'INVALID_INPUT');
    return input;
}
function requireCredentialName(value) {
    if (typeof value !== 'string' || value.length > ADMIN_MCP_CREDENTIAL_MAX_NAME_LENGTH * 2) {
        throw new AdminMcpCredentialError(`The name must be ${ADMIN_MCP_CREDENTIAL_MAX_NAME_LENGTH} characters or fewer.`, 'INVALID_INPUT');
    }
    const name = value.trim();
    if (!name || name.length > ADMIN_MCP_CREDENTIAL_MAX_NAME_LENGTH || /[\u0000-\u001f\u007f]/.test(name)) {
        throw new AdminMcpCredentialError(`The name must be 1 to ${ADMIN_MCP_CREDENTIAL_MAX_NAME_LENGTH} printable characters.`, 'INVALID_INPUT');
    }
    return name;
}
function requireCredentialScope(value) {
    if (!isCredentialScope(value)) {
        throw new AdminMcpCredentialError('Choose the read or operate scope.', 'INVALID_INPUT');
    }
    return value;
}
function isValidExpiryDays(value) {
    return typeof value === 'number'
        && Number.isInteger(value)
        && value >= 1
        && value <= ADMIN_MCP_CREDENTIAL_MAX_EXPIRY_DAYS;
}
function requireExpiryDays(value) {
    if (!isValidExpiryDays(value)) {
        throw new AdminMcpCredentialError(`Expiry must be a whole number from 1 to ${ADMIN_MCP_CREDENTIAL_MAX_EXPIRY_DAYS} days.`, 'INVALID_INPUT');
    }
    return value;
}
function validateIssueInput(input) {
    const record = requireIssueRecord(input);
    return {
        name: requireCredentialName(record.name),
        scope: requireCredentialScope(record.scope),
        expiresInDays: requireExpiryDays(record.expiresInDays),
    };
}
function requireCredentialCapacity(context, owner, createdAt) {
    const activeCount = context.data.tokens.filter(token => token.accountId === owner && token.expiresAt > createdAt).length;
    if (activeCount >= ADMIN_MCP_CREDENTIAL_LIMIT) {
        throw new AdminMcpCredentialError(`Each administrator may have at most ${ADMIN_MCP_CREDENTIAL_LIMIT} active credentials.`, 'TOKEN_LIMIT');
    }
}
function createCredentialRecord(owner, input, timestamp) {
    const id = crypto.randomUUID();
    const token = `${TOKEN_PREFIX}${crypto.randomBytes(32).toString('base64url')}`;
    const createdAt = new Date(timestamp).toISOString();
    const expiresAt = new Date(timestamp + input.expiresInDays * MILLISECONDS_PER_DAY).toISOString();
    const record = {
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
function retainUnexpiredCredentials(tokens, createdAt) {
    return tokens.filter(existing => existing.expiresAt > createdAt);
}
function issueCredential(context, forAccount, input) {
    const owner = accountId(forAccount);
    const validatedInput = validateIssueInput(input);
    const timestamp = currentTime(context.now);
    const createdAt = new Date(timestamp).toISOString();
    requireCredentialCapacity(context, owner, createdAt);
    const issued = createCredentialRecord(owner, validatedInput, timestamp);
    const candidate = [...retainUnexpiredCredentials(context.data.tokens, createdAt), issued.record];
    if (candidate.length > MAX_STORED_TOKENS)
        throw new AdminMcpCredentialError('The credential store is at capacity.', 'TOKEN_LIMIT');
    save(context, candidate);
    return { token: issued.token, credential: descriptor(issued.record) };
}
function revokeCredential(context, forAccount, credentialId) {
    const owner = accountId(forAccount);
    if (typeof credentialId !== 'string' || !TOKEN_ID.test(credentialId))
        return false;
    const index = context.data.tokens.findIndex(token => token.id === credentialId && token.accountId === owner);
    if (index < 0)
        return false;
    const candidate = [...context.data.tokens.slice(0, index), ...context.data.tokens.slice(index + 1)];
    save(context, candidate);
    return true;
}
function parseBearerCredential(authorizationHeader) {
    if (typeof authorizationHeader !== 'string' || authorizationHeader.length > MAX_AUTHORIZATION_LENGTH)
        return null;
    const match = /^Bearer ([A-Za-z0-9_-]+)$/i.exec(authorizationHeader);
    if (!match || !match[1].startsWith(TOKEN_PREFIX))
        return null;
    return match[1];
}
function findActiveCredential(context, tokenValue) {
    const digest = tokenDigest(tokenValue);
    const timestamp = currentTime(context.now);
    const at = new Date(timestamp).toISOString();
    let matched = null;
    for (const token of context.data.tokens) {
        const expected = Buffer.from(token.tokenHash, 'hex');
        const equal = crypto.timingSafeEqual(digest, expected);
        if (equal && token.expiresAt > at)
            matched = token;
    }
    return matched;
}
function authenticateCredential(context, authorizationHeader) {
    const tokenValue = parseBearerCredential(authorizationHeader);
    if (tokenValue === null)
        return null;
    const matched = findActiveCredential(context, tokenValue);
    return matched ? { accountId: matched.accountId, tokenId: matched.id, scope: matched.scope } : null;
}
function revokeAllCredentials(context, forAccount) {
    const owner = accountId(forAccount);
    const candidate = context.data.tokens.filter(token => token.accountId !== owner);
    const revoked = context.data.tokens.length - candidate.length;
    if (revoked > 0)
        save(context, candidate);
    return revoked;
}
export function createAdminMcpTokenStore({ filePath, now = () => Date.now() }) {
    const path = requireStorePath(filePath);
    const context = { filePath: path, now, data: loadStoreData(path) };
    return Object.freeze({
        authenticate: (authorizationHeader) => authenticateCredential(context, authorizationHeader),
        issue: (forAccount, input) => issueCredential(context, forAccount, input),
        list: (forAccount) => listCredentials(context, forAccount),
        revoke: (forAccount, credentialId) => revokeCredential(context, forAccount, credentialId),
        revokeAll: (forAccount) => revokeAllCredentials(context, forAccount),
    });
}

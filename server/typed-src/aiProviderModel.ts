import crypto from 'node:crypto';
import net from 'node:net';
import { isNonPublicIpv4, isNonPublicIpv6 } from './ipAllowlist.js';

export const PROVIDER_PROTOCOLS = Object.freeze(['auto', 'chat', 'responses'] as const);
export type ProviderProtocol = typeof PROVIDER_PROTOCOLS[number];
export type ProviderTestResult = {
  ok: boolean;
  protocol: ProviderProtocol | null;
  latencyMs: number;
  testedAt: string | null;
  reason: typeof PROBE_FAILURE_REASONS[number] | null;
};
const PROBE_FAILURE_REASONS = ['auth', 'quota', 'timeout', 'network', 'invalid-response', 'unsupported', 'provider'] as const;
type ProviderInput = Record<string, unknown>;
type Settings = { production?: boolean; allowPrivateEndpoints?: boolean };

function isOneOf<V>(values: readonly V[], value: unknown): value is V {
  return values.some(item => item === value);
}

export const PROVIDER_CONFIG_VERSION = 1;
const MAX_ID_LENGTH = 64;
const MAX_LABEL_LENGTH = 80;
const MAX_MODEL_LENGTH = 120;
const MAX_URL_LENGTH = 400;
export const DEFAULT_TIMEOUT_MS = 4_000;
const DEFAULT_DECISION_BUDGET = 240;
const PRIVATE_HOSTS = new Set(['localhost', 'metadata.google.internal']);
export const DEFAULT_PROVIDER_ENDPOINT = 'https://api.deepseek.com/chat/completions';
// The private-endpoint opt-in has one name, POORUP_AI_ALLOW_PRIVATE.
// The legacy name still counts, and logs one deprecation warning.
const LEGACY_ALLOW_PRIVATE_ENV = 'POORUP_AI_ALLOW_PRIVATE_ENDPOINTS';
let legacyAllowPrivateWarned = false;

function envFlag(value: unknown) {
  return String(value ?? '').trim().toLowerCase() === 'true';
}

export function allowPrivateEndpointsFromEnv(env = process.env) {
  if (envFlag(env?.POORUP_AI_ALLOW_PRIVATE)) return true;
  if (!String(env?.[LEGACY_ALLOW_PRIVATE_ENV] ?? '').trim()) return false;
  if (!legacyAllowPrivateWarned) {
    legacyAllowPrivateWarned = true;
    console.warn(`${LEGACY_ALLOW_PRIVATE_ENV} is deprecated; set POORUP_AI_ALLOW_PRIVATE instead.`);
  }
  return envFlag(env[LEGACY_ALLOW_PRIVATE_ENV]);
}

export class ProviderConfigError extends Error {
  declare readonly code: string;

  constructor(message: string, code = 'INVALID_PROVIDER_CONFIG') {
    super(message);
    this.name = 'ProviderConfigError';
    this.code = code;
  }
}

export function text(value: unknown, fallback = '', max = 200) {
  return String(value ?? fallback).replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max);
}

export function providerId(value: unknown, fallback = '') {
  const normalized = text(value, fallback, MAX_ID_LENGTH).toLowerCase().replace(/[^a-z0-9_-]/g, '-').replace(/-+/g, '-').replace(/^[-_]+|[-_]+$/g, '');
  if (!normalized) throw new ProviderConfigError('A provider profile id is required.', 'PROFILE_ID_REQUIRED');
  return normalized.slice(0, MAX_ID_LENGTH);
}

function slugFromLabel(label: string) {
  return providerId(label || 'provider').replace(/^-+|-+$/g, '').slice(0, MAX_ID_LENGTH) || 'provider';
}

export function isPrivateHost(hostname: unknown) {
  const host = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
  if (PRIVATE_HOSTS.has(host) || host.endsWith('.localhost')) return true;
  if (host.endsWith('.local') || host.endsWith('.internal')) return true;
  const ipVersion = net.isIP(host);
  if (ipVersion === 4) return isNonPublicIpv4(host);
  if (ipVersion === 6) return isNonPublicIpv6(host);
  return false;
}

export function detectProtocolFromUrl(value: unknown): 'chat' | 'responses' | null {
  try {
    const pathname = new URL(String(value || '')).pathname.toLowerCase().replace(/\/+$/, '');
    if (pathname.endsWith('/chat/completions')) return 'chat';
    if (pathname.endsWith('/responses')) return 'responses';
    return null;
  } catch {
    return null;
  }
}

export function normalizeProviderUrl(value: unknown, { production = false, allowPrivateEndpoints = !production }: Settings = {}) {
  const raw = text(value, '', MAX_URL_LENGTH);
  if (!raw) throw new ProviderConfigError('A provider base URL is required.', 'BASE_URL_REQUIRED');
  const url = parseProviderUrl(raw);
  assertProviderUrlShape(url, production);
  if (!allowPrivateEndpoints && isPrivateHost(url.hostname)) throw new ProviderConfigError('Private or link-local provider endpoints require explicit opt-in.', 'BASE_URL_PRIVATE_HOST');
  url.pathname = url.pathname.replace(/\/{2,}/g, '/').replace(/\/+$/, '') || '/';
  return url.toString().replace(/\/$/, '');
}

function parseProviderUrl(raw: string) {
  try {
    return new URL(raw);
  } catch {
    throw new ProviderConfigError('Enter a valid HTTP or HTTPS provider URL.', 'BASE_URL_INVALID');
  }
}

function assertProviderUrlShape(url: URL, production: boolean) {
  assertProviderUrlProtocol(url);
  assertProviderUrlCredentials(url);
  assertProviderUrlQuery(url);
  if (production && url.protocol !== 'https:') throw new ProviderConfigError('HTTPS is required for provider URLs in production.', 'BASE_URL_HTTPS_REQUIRED');
}

function assertProviderUrlProtocol(url: URL) {
  if (!['http:', 'https:'].includes(url.protocol)) throw new ProviderConfigError('Provider URL must use HTTP or HTTPS.', 'BASE_URL_PROTOCOL');
}

function assertProviderUrlCredentials(url: URL) {
  if (url.username || url.password) throw new ProviderConfigError('Provider URL must not include embedded credentials.', 'BASE_URL_CREDENTIALS');
}

function assertProviderUrlQuery(url: URL) {
  if (url.search || url.hash) throw new ProviderConfigError('Provider URL must not include a query string or fragment.', 'BASE_URL_QUERY');
}

export function deriveProviderEndpoint(baseUrl: unknown, protocol: unknown = 'chat') {
  const safeProtocol = protocol === 'responses' ? 'responses' : 'chat';
  const url = new URL(String(baseUrl));
  const pathname = url.pathname.replace(/\/+$/, '');
  if (pathname.endsWith('/chat/completions') || pathname.endsWith('/responses')) return url.toString();
  url.pathname = `${pathname || ''}/${safeProtocol === 'responses' ? 'responses' : 'chat/completions'}`.replace(/\/{2,}/g, '/');
  return url.toString();
}

function normalizeProtocol(value: unknown): ProviderProtocol {
  const normalized = text(value, 'auto', 16).toLowerCase().replace(/[_ -]+/g, '-');
  if (normalized === 'chat-completions' || normalized === 'chatcompletion') return 'chat';
  if (normalized === 'response' || normalized === 'response-api') return 'responses';
  return isOneOf(PROVIDER_PROTOCOLS, normalized) ? normalized : 'auto';
}

function boundedNumber(value: unknown, fallback: number, min: number, max: number) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, Math.floor(parsed))) : fallback;
}

export function normalizeProviderConfig(input: ProviderInput = {}, options: Settings = {}) {
  const production = options.production ?? input.production === true;
  const allowPrivateEndpoints = options.allowPrivateEndpoints ?? (input.allowPrivateEndpoints === true || !production);
  const label = text(input.label || input.name, '', MAX_LABEL_LENGTH);
  if (!label) throw new ProviderConfigError('A provider profile name is required.', 'PROFILE_LABEL_REQUIRED');
  const id = providerId(input.id, slugFromLabel(label));
  const baseUrl = normalizeProviderUrl(input.baseUrl || input.endpoint, { production, allowPrivateEndpoints });
  const model = text(input.model, '', MAX_MODEL_LENGTH);
  if (!model) throw new ProviderConfigError('A model name is required.', 'MODEL_REQUIRED');
  return {
    id,
    label,
    baseUrl,
    allowPrivateEndpoints,
    model,
    protocol: normalizeProtocol(input.protocol),
    timeoutMs: boundedNumber(input.timeoutMs, DEFAULT_TIMEOUT_MS, 1_000, 60_000),
    maxDecisionsPerGame: boundedNumber(input.maxDecisionsPerGame, DEFAULT_DECISION_BUDGET, 1, 10_000),
    enabled: input.enabled !== false,
  };
}

export function deriveCipherKey(masterKey: unknown) {
  const value = text(masterKey, '', 512);
  if (value.length < 32) return null;
  return crypto.createHash('sha256').update(value, 'utf8').digest();
}

export function encryptApiKey(apiKey: unknown, masterKey: unknown) {
  const value = text(apiKey, '', 2_000);
  if (!value) throw new ProviderConfigError('An API key is required.', 'API_KEY_REQUIRED');
  const key = deriveCipherKey(masterKey);
  if (!key) throw new ProviderConfigError('POORUP_AI_CONFIG_KEY is required before storing API keys.', 'CONFIG_KEY_REQUIRED');
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return `v1:${iv.toString('base64url')}:${cipher.getAuthTag().toString('base64url')}:${ciphertext.toString('base64url')}`;
}

export function decryptApiKey(payload: unknown, masterKey: unknown) {
  const parts = String(payload || '').split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') throw new ProviderConfigError('Stored provider key is invalid.', 'API_KEY_CIPHERTEXT_INVALID');
  const key = deriveCipherKey(masterKey);
  if (!key) throw new ProviderConfigError('POORUP_AI_CONFIG_KEY is required to decrypt provider keys.', 'CONFIG_KEY_REQUIRED');
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(parts[1], 'base64url'));
    decipher.setAuthTag(Buffer.from(parts[2], 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(parts[3], 'base64url')), decipher.final()]).toString('utf8');
  } catch {
    throw new ProviderConfigError('Stored provider key could not be decrypted.', 'API_KEY_DECRYPT_FAILED');
  }
}

export function safeTestResult(input: ProviderInput): ProviderTestResult;
export function safeTestResult(input: unknown): ProviderTestResult | null;
export function safeTestResult(input: unknown): ProviderTestResult | null {
  if (!input || typeof input !== 'object') return null;
  const value = input as ProviderInput;
  const reason = isOneOf(PROBE_FAILURE_REASONS, value.reason) ? value.reason : null;
  return {
    ok: value.ok === true,
    protocol: isOneOf(PROVIDER_PROTOCOLS, value.protocol) ? value.protocol : null,
    latencyMs: boundedNumber(value.latencyMs, 0, 0, 120_000),
    testedAt: typeof value.testedAt === 'string' ? value.testedAt.slice(0, 40) : null,
    reason,
  };
}

// The connection a probe described: the endpoint, the model, the protocol and
// the key. A probe that finished after any of them changed, it does not speak
// for the profile it is about to mark as tested.
export function connectionFingerprint(input: unknown) {
  if (!input || typeof input !== 'object') return null;
  const record = input as ProviderInput;
  return JSON.stringify([record.baseUrl || '', record.model || '', record.protocol || '', record.keyCipher || record.apiKey || '']);
}

export function redactProviderConfig(config: ProviderInput = {}) {
  const test = safeTestResult(config.lastTest);
  return {
    id: text(config.id, '', MAX_ID_LENGTH),
    label: text(config.label, '', MAX_LABEL_LENGTH),
    baseUrl: text(config.baseUrl, '', MAX_URL_LENGTH),
    model: text(config.model, '', MAX_MODEL_LENGTH),
    protocol: normalizeProtocol(config.protocol),
    detectedProtocol: isOneOf(PROVIDER_PROTOCOLS, config.detectedProtocol) && config.detectedProtocol !== 'auto' ? config.detectedProtocol : null,
    timeoutMs: boundedNumber(config.timeoutMs, DEFAULT_TIMEOUT_MS, 1_000, 60_000),
    maxDecisionsPerGame: boundedNumber(config.maxDecisionsPerGame, DEFAULT_DECISION_BUDGET, 1, 10_000),
    enabled: config.enabled !== false,
    keyConfigured: Boolean(config.apiKey || config.keyCipher || config.keyConfigured),
    lastTest: test,
    source: config.source === 'environment' ? 'environment' : 'profile',
    readOnly: config.readOnly === true,
    createdAt: typeof config.createdAt === 'string' ? config.createdAt.slice(0, 40) : null,
    updatedAt: typeof config.updatedAt === 'string' ? config.updatedAt.slice(0, 40) : null,
  };
}

function envProviderApiKey(env: NodeJS.ProcessEnv) {
  return text(env.POORUP_AI_API_KEY || env.DEEPSEEK_API_KEY, '', 2_000);
}

function envProviderBaseUrl(env: NodeJS.ProcessEnv) {
  return text(env.POORUP_AI_BASE_URL || env.DEEPSEEK_API_URL || DEFAULT_PROVIDER_ENDPOINT, '', MAX_URL_LENGTH);
}

function environmentProviderInput(env: NodeJS.ProcessEnv, baseUrl: string, apiKey: string) {
  return {
    id: 'environment',
    label: 'Environment default',
    baseUrl,
    model: env.POORUP_AI_MODEL || env.DEEPSEEK_MODEL || 'deepseek-v4-flash',
    protocol: env.POORUP_AI_PROTOCOL || env.DEEPSEEK_API_FORMAT || 'auto',
    timeoutMs: env.POORUP_AI_TIMEOUT_MS || env.DEEPSEEK_TIMEOUT_MS,
    maxDecisionsPerGame: env.POORUP_AI_DECISIONS || env.POORUP_BOT_AI_DECISIONS || DEFAULT_DECISION_BUDGET,
    apiKey,
  };
}

export function envProfile(env = process.env, production = false) {
  const apiKey = envProviderApiKey(env);
  const baseUrl = envProviderBaseUrl(env);
  if (!apiKey || !baseUrl) return null;
  try {
    return {
      ...normalizeProviderConfig(environmentProviderInput(env, baseUrl, apiKey), { production, allowPrivateEndpoints: !production || allowPrivateEndpointsFromEnv(env) }),
      apiKey,
      source: 'environment',
      readOnly: true,
    };
  } catch {
    return null;
  }
}

// The environment provider exactly as the manager would apply it, or null when
// it does not validate. The advisor is seeded only from this.
export function environmentProviderProfile(env = process.env) {
  return envProfile(env, String(env?.NODE_ENV || '').trim().toLowerCase() === 'production');
}

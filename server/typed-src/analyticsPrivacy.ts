import crypto from 'node:crypto';

type FieldMap = Record<string, unknown>;
type Primitive = string | number | boolean | null;
type SanitizedValue = Primitive | SanitizedValue[] | { [key: string]: SanitizedValue };
type SanitizedObject = Record<string, SanitizedValue>;
type SanitizedRow = Record<string, SanitizedValue | undefined> & { pseudonymId?: string | null };
type PseudonymScope = {
  seasonId?: unknown;
  rulesetRevision?: unknown;
  balanceRevision?: unknown;
};
type PseudonymOptions = { key?: unknown; version?: unknown };
type Pseudonymizer = ReturnType<typeof createPseudonymizer>;
type RowOptions = {
  pseudonymizer?: Pick<Pseudonymizer, 'pseudonymize' | 'pseudonymizeExpanded'> | null;
  scope?: PseudonymScope | null;
  trusted?: boolean;
};

export const MIN_COHORT = 5;
export const PSEUDONYM_VERSION = 'hmac-v1';

const FORBIDDEN_KEYS = new Set([
  'displayname', 'username', 'accountid', 'clientid', 'roomcode', 'chat', 'message', 'text',
  'hiddencards', 'privateloanterms', 'opponentsecrets', 'password', 'sessiontoken', 'rawpayload',
  'rawevent', 'rawdata', 'display_name', 'account_id', 'client_id', 'room_code', 'session_token',
  'hidden_cards', 'private_loan_terms', 'opponent_secrets', 'raw_payload', 'raw_event', 'raw_data'
]);

// Rows are kept narrow. The projection owns formulas; this boundary only permits
// values that can be displayed as aggregate evidence.
const ALLOWED_ROW_KEYS = new Set([
  'pseudonymId', 'suppressed', 'suppressionReason', 'dimension', 'dimensionKey', 'label', 'name',
  'id', 'feature', 'eventId', 'rulesetPreset', 'boardVariant', 'marketComplexity', 'botMode',
  'provider', 'seasonId', 'rulesetRevision', 'balanceRevision', 'observations', 'sampleSize',
  'count', 'value', 'numerator', 'denominator', 'rate', 'delta', 'relativeDelta', 'relativeRateDelta', 'percentagePointDelta',
  'matches', 'started', 'completed', 'stalled', 'completionRate', 'medianDuration', 'p95Duration',
  'durationMedian', 'durationP95', 'wins', 'winShare', 'placementMedian', 'fallback', 'fallbackRate',
  'decisions', 'actions', 'eligibility', 'eligible', 'used', 'adoption', 'volatility', 'liquidations',
  'marginPositions', 'shortDefaults', 'shortPositions', 'optionExercises', 'collateralizedOptions',
  'negativeCashPreventions', 'warnings', 'active', 'warningToActive', 'turnout', 'recovered',
  'recoveryRate', 'combinations', 'rarity', 'unlocks', 'rewardClaims', 'associationLabel',
  'exposed', 'control', 'minimumCohort'
]);

function validAccountId(accountId: unknown) {
  if (typeof accountId !== 'string') return null;
  const value = accountId.trim();
  if (!value || value.length > 160 || /[\u0000-\u001f\u007f]/u.test(value)) return null;
  return value;
}

function cleanScopeValue(value: unknown, fallback = '') {
  if (value === null || value === undefined) return fallback;
  const clean = String(value).trim().slice(0, 120);
  return clean || fallback;
}

function scopeString(scope: PseudonymScope = {}) {
  return [
    cleanScopeValue(scope.seasonId, 'unseasoned'),
    cleanScopeValue(scope.rulesetRevision, '0'),
    cleanScopeValue(scope.balanceRevision, '0')
  ].join('|');
}

function safeKey(key: unknown) {
  if (typeof key === 'string') return key.trim() || null;
  if (Buffer.isBuffer(key) && key.length) return key;
  return null;
}

export function createPseudonymizer({ key, version = PSEUDONYM_VERSION }: PseudonymOptions = {}) {
  const secret = safeKey(key);
  const pseudonymVersion = typeof version === 'string' && version.trim() ? version.trim().slice(0, 40) : PSEUDONYM_VERSION;

  function digest(accountId: unknown, scope: PseudonymScope, length = 12) {
    const id = validAccountId(accountId);
    if (!secret || !id) return null;
    const value = crypto.createHmac('sha256', secret).update(`${scopeString(scope)}:${id}`, 'utf8').digest('base64url');
    return `P-${value.slice(0, length).toUpperCase()}`;
  }

  return Object.freeze({
    version: pseudonymVersion,
    pseudonymize(accountId: unknown, scope: PseudonymScope = {}) { return digest(accountId, scope); },
    // Used only when a response detects a truncated digest collision. The
    // longer form is still scoped and keyed, and never reveals the raw ID.
    pseudonymizeExpanded(accountId: unknown, scope: PseudonymScope = {}) { return digest(accountId, scope, 18); }
  });
}

export function suppressedRow(reason: unknown = 'MIN_COHORT') {
  return { suppressed: true as const, suppressionReason: String(reason || 'MIN_COHORT').slice(0, 40) };
}

function safePrimitive(value: unknown): Primitive | undefined {
  if (value === null) return null;
  if (typeof value === 'boolean' || typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return undefined;
}

// Free-text display keys pass the allowlist (dimension labels),
// but must never carry identity: redact anything shaped like an address.
const FREE_TEXT_KEYS = new Set(['name', 'label', 'id', 'feature', 'eventid', 'dimensionkey']);

function redactIdentityLike(value: string, key: string) {
  if (typeof value !== 'string' || !FREE_TEXT_KEYS.has(String(key || '').toLowerCase())) return value;
  if (/[^@\s]+@[^@\s]+\.[^@\s]+/.test(value)) return '[redacted]';
  return value;
}

type AnalyticsValuePolicy = Readonly<{
  maxDepth: number;
  arrayLimit: number;
  objectLimit: number;
  redactFreeText: boolean;
}>;

const ROW_VALUE_POLICY = { maxDepth: 12, arrayLimit: 100, objectLimit: 80, redactFreeText: true } satisfies AnalyticsValuePolicy;
const RESPONSE_VALUE_POLICY = { maxDepth: 20, arrayLimit: 200, objectLimit: 200, redactFreeText: false } satisfies AnalyticsValuePolicy;

function sanitizeAnalyticsValue(value: unknown, key: string, policy: AnalyticsValuePolicy, depth = 0): SanitizedValue | undefined {
  if (FORBIDDEN_KEYS.has(key.toLowerCase()) || depth > policy.maxDepth) return undefined;
  const primitive = safePrimitive(value);
  if (primitive !== undefined) {
    return policy.redactFreeText && typeof primitive === 'string' ? redactIdentityLike(primitive, key) : primitive;
  }
  if (Array.isArray(value)) {
    return value.slice(0, policy.arrayLimit)
      .map(item => sanitizeAnalyticsValue(item, '', policy, depth + 1))
      .filter(item => item !== undefined);
  }
  if (!value || typeof value !== 'object') return undefined;
  const result: SanitizedObject = {};
  Object.entries(value).slice(0, policy.objectLimit).forEach(([childKey, childValue]) => {
    const clean = sanitizeAnalyticsValue(childValue, childKey, policy, depth + 1);
    if (clean !== undefined) result[childKey] = clean;
  });
  return result;
}

function rowPseudonym(fields: FieldMap, { pseudonymizer, scope, trusted }: RowOptions) {
  if (trusted && typeof fields.pseudonymId === 'string' && fields.pseudonymId) return fields.pseudonymId.slice(0, 40);
  if (!pseudonymizer || !scope || !fields.accountId) return null;
  return pseudonymizer.pseudonymize(fields.accountId, scope);
}

function publicRowKey(key: string) {
  if (key === 'accountId' || key === 'pseudonymId') return false;
  return ALLOWED_ROW_KEYS.has(key) && !FORBIDDEN_KEYS.has(key.toLowerCase());
}

function copyPublicRowFields(fields: FieldMap, output: SanitizedRow) {
  Object.entries(fields).forEach(([key, value]) => {
    if (!publicRowKey(key)) return;
    const clean = sanitizeAnalyticsValue(value, key, ROW_VALUE_POLICY);
    if (clean !== undefined) output[key] = clean;
  });
}

export function sanitizeAnalyticsRow(row: unknown = {}, { pseudonymizer, scope, trusted = false }: RowOptions = {}): SanitizedRow {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return suppressedRow('INVALID_ROW');
  const fields = row as FieldMap;
  const output: SanitizedRow = {};
  const pseudonymId = rowPseudonym(fields, { pseudonymizer, scope, trusted });
  if (pseudonymId) output.pseudonymId = pseudonymId;
  copyPublicRowFields(fields, output);
  return output;
}

function isPseudonymCollision(previous: unknown, source: unknown) {
  return Boolean(previous && source && previous !== source);
}

export function sanitizeAnalyticsRows(rows: unknown, options: RowOptions = {}) {
  const input: ReadonlyArray<unknown> = Array.isArray(rows) ? rows : [];
  const pseudonyms = new Map<string, unknown>();
  return input.slice(0, 100).map(row => {
    const clean = sanitizeAnalyticsRow(row, options);
    if (!clean.pseudonymId) return clean;
    const previous = pseudonyms.get(clean.pseudonymId);
    const source = (row as FieldMap | null | undefined)?.accountId;
    const collision = isPseudonymCollision(previous, source);
    if (collision && options.pseudonymizer && options.scope) {
      clean.pseudonymId = options.pseudonymizer.pseudonymizeExpanded(source, options.scope);
    } else if (source) {
      pseudonyms.set(clean.pseudonymId, source);
    }
    return clean;
  });
}

export function sanitizeAnalyticsResponse(value: unknown): SanitizedValue {
  return sanitizeAnalyticsValue(value, '', RESPONSE_VALUE_POLICY) || {};
}

export { FORBIDDEN_KEYS };

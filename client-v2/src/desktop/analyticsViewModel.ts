import { ANALYTICS_RANGES, isCatalogMember, resolveTab } from './analyticsCatalog.js';
import type { AnalyticsRange, AnalyticsTab } from './analyticsCatalog.js';

export const MIN_COHORT = 5;

export const METRIC_LABELS = Object.freeze({
  'active-sockets': 'Active sockets', 'active-rooms': 'Active rooms', 'active-rounds': 'Active rounds',
  'room-reconnects': 'Room reconnects', 'restore-failures': 'Room restore failures', 'action-latency-ms': 'Action latency',
  'error-count': 'Server errors', 'bot-fallbacks': 'Bot fallbacks', 'maintenance-transitions': 'Maintenance transitions',
  'backup-failures': 'Backup failures',
});

const FORBIDDEN_KEYS = new Set(['displayname', 'username', 'accountid', 'clientid', 'roomcode', 'chat', 'message', 'text', 'hiddencards', 'privateloanterms', 'opponentsecrets', 'password', 'sessiontoken', 'raw', 'payload', 'event', 'data', 'rawpayload', 'rawevent', 'rawdata', 'ipaddress', 'rawip', 'useragent', 'rawuseragent', 'display_name', 'account_id', 'client_id', 'room_code', 'session_token', 'hidden_cards', 'private_loan_terms', 'opponent_secrets', 'raw_payload', 'raw_event', 'raw_data', 'ip_address', 'raw_ip', 'user_agent', 'raw_user_agent']);
const DYNAMIC_CLIENT_FIELDS = new Set(['features', 'events', 'market', 'bots', 'achievements', 'unlockRarity', 'outcomeDistribution', 'adoption', 'actions', 'combinations']);
const ALLOWED_CLIENT_FIELDS = new Set(['id', 'label', 'value', 'y', 'unit', 'sampleSize', 'observations', 'count', 'numerator', 'denominator', 'rate', 'delta', 'relativeDelta', 'relativeRateDelta', 'percentagePointDelta', 'comparison', 'definition', 'generatedAt', 'period', 'p95', 'source', 'started', 'starts', 'completed', 'completions', 'stalled', 'stalls', 'matches', 'startedMatches', 'completedMatches', 'stalledMatches', 'completionRate', 'medianDuration', 'p95Duration', 'durationMedian', 'durationP95', 'wins', 'winShare', 'placementBaseline', 'placementMedian', 'medianPlacement', 'fallback', 'fallbackRate', 'decisions', 'actions', 'actionAdoption', 'auctionDecisions', 'legalActionTaxonomy', 'feature', 'eventId', 'rulesetPreset', 'boardVariant', 'marketComplexity', 'botMode', 'provider', 'state', 'thresholds', 'warn', 'bad', 'eligibility', 'eligible', 'used', 'adoption', 'volatility', 'liquidations', 'liquidation', 'liquidationRate', 'shortDefaults', 'shortDefaultRate', 'shortDefault', 'shortPositions', 'optionExercises', 'optionExerciseRate', 'optionExercise', 'collateralizedOptions', 'negativeCashPreventions', 'negativeCashPrevention', 'warnings', 'active', 'warningToActive', 'turnout', 'recovered', 'recoveryRate', 'combinations', 'rarity', 'unlockRarity', 'outcomeDistribution', 'bankruptcies', 'comebacks', 'reconnectRate', 'afkRate', 'denominators', 'competitiveMetricsExcludeBotOnly', 'rewardClaims', 'associationLabel', 'exposed', 'control', 'minimumCohort', 'suppressed', 'suppressionReason', 'schemaVersion', 'fresh', 'stale', 'empty', 'lagSeconds', 'eventCoverage', 'queueDepth', 'pendingWrites', 'rejectedEvents', 'suppressionCount', 'revisionCoverage', 'filters', 'series', 'breakdowns', 'overview', 'dataQuality', 'metrics', 'kpis', 'cards', 'rows', 'pseudonymId', 'pseudonymVersion', 'range', 'tab', 'association', 'dimension', 'metric', 'scope']);

export type MetricName = keyof typeof METRIC_LABELS;
export const ALLOWED_METRICS: ReadonlySet<string> = new Set<MetricName>(
  Object.keys(METRIC_LABELS) as MetricName[]
);

const BOARDS = ['all', 'standard-40', 'metro-52'] as const;
const MARKETS = ['all', 'basic', 'margin', 'shorting', 'derivatives'] as const;
const BOT_MODES = ['all', 'ai', 'no-ai', 'human'] as const;
const DIMENSIONS = ['feature', 'ruleset', 'board', 'event', 'bot'] as const;

export interface AnalyticsQuery {
  range: AnalyticsRange;
  boardVariant: typeof BOARDS[number];
  marketComplexity: typeof MARKETS[number];
  botMode: typeof BOT_MODES[number];
  minimumCohort: typeof MIN_COHORT;
  tab: AnalyticsTab;
  dimension: '' | typeof DIMENSIONS[number];
  metric: string;
}

export type AnalyticsRecord = Record<string, unknown>;
type SafeValue = null | boolean | string | number | SafeValue[] | { [key: string]: SafeValue };

export function reportFields(value: unknown): AnalyticsRecord {
  return value && typeof value === 'object' ? value as AnalyticsRecord : {};
}

function finite(value: unknown, fallback: number): number;
function finite(value: unknown): number | null;
function finite(value: unknown, fallback: number | null = null) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function enumValue<T extends string, F extends string>(value: unknown, allowed: readonly T[], fallback: F): T | F {
  const normalized = String(value || fallback).trim().toLowerCase();
  return isCatalogMember(allowed, normalized) ? normalized : fallback;
}

function normalizeRange(value: unknown, fallback: AnalyticsRange = 'hour'): AnalyticsRange {
  const key = String(value || fallback).trim().toLowerCase();
  if (key === 'season') return 'month';
  return isCatalogMember(ANALYTICS_RANGES, key) ? key : fallback;
}

export function normalizeAnalyticsQuery(input: unknown = {}): AnalyticsQuery {
  const source = reportFields(input);
  return {
    range: normalizeRange(source.range),
    boardVariant: enumValue(source.boardVariant, BOARDS, 'all'),
    marketComplexity: enumValue(source.marketComplexity, MARKETS, 'all'),
    botMode: enumValue(source.botMode, BOT_MODES, 'all'),
    minimumCohort: MIN_COHORT,
    tab: resolveTab(source.tab || source.view),
    dimension: enumValue(source.dimension, DIMENSIONS, ''),
    metric: typeof source.metric === 'string' ? source.metric.replace(/[^a-zA-Z0-9:_-]/g, '').slice(0, 80) : '',
  };
}

function safePrimitive(value: unknown): SafeValue | undefined {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return value;
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function cleanSafeArray(values: readonly unknown[], key: string, depth: number) {
  return values.slice(0, 200).map(item => cleanSafeValue(item, '', depth + 1, key)).filter(item => item !== undefined);
}

function cleanSafeObject(value: object, key: string, depth: number, parentKey: string) {
  const output: Record<string, SafeValue> = {};
  Object.entries(value).slice(0, 200).forEach(([childKey, childValue]) => {
    if (!ALLOWED_CLIENT_FIELDS.has(childKey) && !DYNAMIC_CLIENT_FIELDS.has(key) && !DYNAMIC_CLIENT_FIELDS.has(parentKey)) return;
    const child = cleanSafeValue(childValue, childKey, depth + 1, key);
    if (child !== undefined) output[childKey] = child;
  });
  return output;
}

function cleanSafeValue(value: unknown, key = '', depth = 0, parentKey = ''): SafeValue | undefined {
  if (FORBIDDEN_KEYS.has(String(key).toLowerCase()) || depth > 20) return undefined;
  const primitive = safePrimitive(value);
  if (primitive !== undefined || value === null) return primitive;
  if (Array.isArray(value)) return cleanSafeArray(value, key, depth);
  if (!value || typeof value !== 'object') return undefined;
  return cleanSafeObject(value, key, depth, parentKey);
}

interface MetricEntry {
  type?: string;
  updatedAt?: string;
  count?: number;
  total?: number;
  last?: number;
  min?: number;
  max?: number;
  value?: number;
}

function copyMetricTextFields(source: AnalyticsRecord, output: MetricEntry) {
  for (const key of ['type', 'updatedAt'] as const) {
    const text = source[key];
    if (typeof text === 'string') output[key] = text.slice(0, 80);
  }
}

function copyMetricNumberFields(source: AnalyticsRecord, output: MetricEntry) {
  for (const key of ['count', 'total', 'last', 'min', 'max', 'value'] as const) {
    const number = finite(source[key]);
    if (number !== null) output[key] = number;
  }
}

function cleanMetricEntry(value: unknown): MetricEntry | null {
  if (!value || Object.prototype.toString.call(value) !== '[object Object]') return null;
  const source = reportFields(value);
  const output: MetricEntry = {};
  copyMetricTextFields(source, output);
  copyMetricNumberFields(source, output);
  return output;
}

function cleanMetrics(value: unknown) {
  const metrics: Partial<Record<MetricName, MetricEntry>> = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return metrics;
  for (const [name, entry] of Object.entries(value)) {
    if (!ALLOWED_METRICS.has(name)) continue;
    const clean = cleanMetricEntry(entry);
    if (clean) metrics[name as MetricName] = clean;
  }
  return metrics;
}

const safeList = (value: unknown, limit: number) => Array.isArray(value)
  ? value.slice(0, limit).map(item => cleanSafeValue(item)).filter((item): item is SafeValue => Boolean(item))
  : [];

export function normalizeAnalyticsSnapshot(value: unknown = {}) {
  const source = reportFields(value);
  const filters = normalizeAnalyticsQuery(source.filters || source);
  const schemaVersion = Number(source.schemaVersion);
  return {
    schemaVersion: Number.isFinite(schemaVersion) && schemaVersion > 0 ? schemaVersion : 1,
    range: normalizeRange(source.range, filters.range),
    generatedAt: typeof source.generatedAt === 'string' ? source.generatedAt.slice(0, 80) : '',
    pseudonymVersion: typeof source.pseudonymVersion === 'string' ? source.pseudonymVersion.slice(0, 40) : '',
    boardVariant: enumValue(source.boardVariant, BOARDS, filters.boardVariant),
    filters,
    suppression: {
      minimumCohort: MIN_COHORT,
      suppressedPanels: Math.max(0, Math.floor(finite(reportFields(source.suppression).suppressedPanels, 0))),
    },
    overview: cleanSafeValue(source.overview, 'overview') || {},
    association: cleanSafeValue(source.association, 'association') || null,
    series: safeList(source.series, 168),
    breakdowns: safeList(source.breakdowns, 100),
    dataQuality: cleanSafeValue(source.dataQuality, 'dataQuality') || {},
    metrics: cleanMetrics(source.metrics),
  };
}
export type AnalyticsSnapshot = ReturnType<typeof normalizeAnalyticsSnapshot>;

// One locale-independent formatter for every operator-console number: dot decimal, comma thousands.
export function formatAdminNumber(value: unknown, maximumFractionDigits = 2) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 'N/A';
  return new Intl.NumberFormat('en-US', { maximumFractionDigits }).format(number);
}

export function metricValue(value: unknown) {
  const entry = reportFields(value);
  return finite(entry.value ?? entry.last ?? entry.total, 0);
}

export function isAnalyticsPath(pathname: unknown) { return /^\/admin\/(?:analytics|legacy)\/?$/.test(String(pathname || '').split('?')[0] ?? ''); }

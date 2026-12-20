import { summarizeRuntimeMetrics } from './metricsRegistry.js';
import * as privacy from '../analyticsPrivacy.js';
import {
  normalizeAnalyticsQuery,
  buildOverview,
  buildMatchHealth,
  buildRulesetBoard,
  buildEconomy,
  buildEventsRarity,
  buildBots,
  buildDataQuality,
  buildAssociation
} from './analyticsProjection.js';

type Packet = Record<string, unknown>;
type Query = ReturnType<typeof normalizeAnalyticsQuery>;
type ProjectionSnapshot = Omit<NonNullable<Parameters<typeof buildOverview>[0]>, 'query'>;
type Quality = NonNullable<ProjectionSnapshot['quality']> & {
  oldestAt?: unknown;
  liveGeneratedAt?: string;
  activeRooms?: number;
};
type SeriesRow = { at: string | number; started?: unknown; completed?: unknown };
type ActorRow = {
  pseudonymVersion?: unknown;
  observations?: unknown;
  scope?: Partial<Record<ActorScopeKey, unknown>> | null;
};
type Snapshot = ProjectionSnapshot & {
  quality?: Quality;
  series?: SeriesRow[];
  actorRollups?: ActorRow[] | Record<string, ActorRow>;
};
type Health = { loaded?: boolean; fresh?: boolean; empty?: boolean };
type AnalyticsRollup = (Snapshot & {
  health?(): Health;
  query?(query: Query): Snapshot | null | undefined;
}) | null | undefined;
type Range = keyof typeof RANGE_MS;
type LiveReading = { value?: unknown; last?: unknown; count?: unknown; byLabels?: Record<string, { count?: unknown } | null> };
type LiveSnapshot = { range?: string; generatedAt?: string; metrics?: Record<string, LiveReading | null> };
type AnalyticsRegistry = (Omit<NonNullable<Parameters<typeof summarizeRuntimeMetrics>[0]>, 'snapshotMetrics'> & {
  snapshotMetrics?(range: string): LiveSnapshot;
}) | null | undefined;
type ReportOptions = {
  rollup?: AnalyticsRollup;
  registry?: AnalyticsRegistry;
  accountId?: unknown;
  adminIds?: unknown;
  query?: unknown;
  includeStale?: boolean;
};
type JsonReport = Packet & { success: true };
type Pseudonymizer = {
  readonly version: string;
  pseudonymize(accountId: unknown, scope?: unknown): string | null;
  pseudonymizeExpanded(accountId: unknown, scope?: unknown): string | null;
};
// Keep the existing privacy implementation as the serialization boundary;
// only declare the functions this API consumes.
const { createPseudonymizer, MIN_COHORT, PSEUDONYM_VERSION, sanitizeAnalyticsResponse, sanitizeAnalyticsRows, suppressedRow } =
  privacy as typeof privacy & {
    PSEUDONYM_VERSION: string;
    createPseudonymizer(options?: { key?: string | Buffer | null }): Pseudonymizer;
    sanitizeAnalyticsResponse(value: unknown): unknown;
    sanitizeAnalyticsRows(rows: ActorRow[], options: { pseudonymizer: Pseudonymizer; scope: Query; trusted: true }): Packet[];
  };

const MAX_ADMIN_IDS = 32;
export const ANALYTICS_SCHEMA_VERSION = 1;
export const ANALYTICS_NO_STORE_HEADERS = Object.freeze({ 'Cache-Control': 'no-store', Pragma: 'no-cache' });

function cleanId(value: unknown) {
  if (typeof value !== 'string') return '';
  return value.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
}

export function normalizeAdminIds(value: unknown) {
  const values = Array.isArray(value) ? value : String(value || '').split(',');
  return [...new Set(values.map(cleanId).filter(Boolean))].slice(0, MAX_ADMIN_IDS);
}

export function isAdminAccount(accountId: unknown, adminIds: unknown) {
  const id = cleanId(accountId);
  return Boolean(id && normalizeAdminIds(adminIds).includes(id));
}

/** Stamp owner-session account payloads with a boolean operator flag. Never add this to public social projections. */
export function withAdminFlag<T extends { id?: unknown }>(account: T, adminIds: unknown): T & { isAdmin: boolean };
export function withAdminFlag<T extends null | undefined>(account: T, adminIds: unknown): T;
export function withAdminFlag(account: unknown, adminIds: unknown): unknown {
  if (!account || typeof account !== 'object') return account;
  return { ...account, isAdmin: isAdminAccount((account as { id?: unknown }).id, adminIds) };
}

function safeRange(range: unknown): Range {
  // 'season' is the retired name for the 30 day window.
  const value = String(range) === 'season' ? 'month' : String(range);
  return ['hour', 'day', 'week', 'month'].includes(value) ? value as Range : 'hour';
}

const RANGE_MS = Object.freeze({ hour: 3_600_000, day: 86_400_000, week: 7 * 86_400_000, month: 30 * 86_400_000 });

function metricSnapshot(registry: AnalyticsRegistry, range: Range): LiveSnapshot {
  return registry?.snapshotMetrics?.(range) || {
    range,
    generatedAt: new Date(0).toISOString(),
    metrics: {}
  };
}

export function buildAnalyticsSummary(registry: AnalyticsRegistry, accountId: unknown, adminIds: unknown, range: unknown = 'hour') {
  if (!isAdminAccount(accountId, adminIds)) return failure(403, 'Forbidden.');
  const normalizedRange = safeRange(range);
  const snapshot = metricSnapshot(registry, normalizedRange);
  return {
    success: true as const,
    range: snapshot.range || normalizedRange,
    generatedAt: snapshot.generatedAt,
    metrics: snapshot.metrics && typeof snapshot.metrics === 'object' ? snapshot.metrics : {},
  };
}

export function setAnalyticsNoStoreHeaders<T>(response: T): T {
  const target = response as { setHeader?(key: string, value: string): unknown } | null | undefined;
  if (!target || typeof target.setHeader !== 'function') return response;
  Object.entries(ANALYTICS_NO_STORE_HEADERS).forEach(([key, value]) => target.setHeader!(key, value));
  return response;
}

function failure(status: number, error: string) {
  return { success: false as const, status, error };
}

function rollupHealth(rollup: AnalyticsRollup): Health {
  try {
    if (typeof rollup?.health === 'function') return rollup.health();
    const dimensions = rollup?.dimensions || {};
    return { loaded: Boolean(rollup), fresh: Object.keys(dimensions).length > 0 };
  } catch {
    return { loaded: false, fresh: false };
  }
}

function selectRollupSnapshot(rollup: AnalyticsRollup, query: Query): Snapshot | null {
  if (typeof rollup?.query === 'function') {
    const snapshot = rollup.query(query);
    return snapshot && typeof snapshot === 'object' ? snapshot : null;
  }
  return rollup && typeof rollup === 'object' ? rollup : null;
}

function qualityWithLiveMetrics(snapshot: Snapshot, live: LiveSnapshot, registry: AnalyticsRegistry): Quality {
  const runtime = summarizeRuntimeMetrics(registry);
  // Runtime numbers can explicitly be null. The projection's numeric
  // readers already treat these as missing, just like persisted snapshots.
  const quality: Quality = { ...(snapshot.quality || {}), liveGeneratedAt: live.generatedAt, ...(runtime ? { live: runtime as Quality['live'] } : {}) };
  const activeRooms = live.metrics!['active-rooms'];
  if (activeRooms) quality.activeRooms = Number(activeRooms.value ?? activeRooms.last) || 0;
  return quality;
}

function snapshotWithLiveMetrics(rollup: AnalyticsRollup, registry: AnalyticsRegistry, query: Query): Snapshot | null {
  const snapshot = selectRollupSnapshot(rollup, query);
  if (!snapshot) return null;
  const live = registry?.snapshotMetrics?.(query.range);
  if (!live?.metrics) return snapshot;
  const quality = qualityWithLiveMetrics(snapshot, live, registry);
  return { ...snapshot, quality };
}

function precedingWindow(current: Snapshot, duration: number) {
  const generated = Date.parse(current?.generatedAt as string);
  const oldest = Date.parse(current?.quality?.oldestAt as string);
  if (!Number.isFinite(generated) || !Number.isFinite(oldest)) return null;
  // Buckets are whole hours and the current window includes the one straddling
  // its start, so the previous window ends an hour earlier to keep each bucket
  // in exactly one of the two.
  const to = generated - duration - 3_600_000;
  const from = generated - 2 * duration;
  if (oldest > from) return null;
  return { from: new Date(from).toISOString(), to: new Date(to).toISOString() };
}

// Only compare a complete preceding window, never a shortened one.
function previousPeriodSnapshot(rollup: AnalyticsRollup, query: Query, current: Snapshot) {
  const duration = (RANGE_MS as Readonly<Record<string, number | undefined>>)[query.range];
  if (!duration) return null;
  if (query.from || query.to) return null;
  if (typeof rollup?.query !== 'function') return null;
  const window = precedingWindow(current, duration);
  return window ? rollup.query({ ...query, ...window }) : null;
}

function pad(value: number) { return String(value).padStart(2, '0'); }

// Matches started per hour (hour/day windows) or per UTC day (week/month).
function activitySeries(snapshot: Snapshot, query: Query) {
  const points = Array.isArray(snapshot?.series) ? snapshot.series : [];
  const daily = query.range === 'week' || query.range === 'month';
  const groups = new Map<string, { label: string; value: number; completed?: number; unit: string }>();
  points.forEach((point) => {
    const date = new Date(point?.at);
    if (Number.isNaN(date.getTime())) return;
    const day = `${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
    const label = daily ? day : `${day} ${pad(date.getUTCHours())}:00`;
    const group = groups.get(label) ?? { label, value: 0, unit: 'matches' };
    group.value += Math.max(0, Number(point.started) || 0);
    if (typeof point.completed === 'number' && Number.isFinite(point.completed)) {
      group.completed = (group.completed ?? 0) + Math.max(0, point.completed);
    }
    groups.set(label, group);
  });
  return [...groups.values()];
}

type EnvelopeParts = {
  snapshot: Snapshot;
  query: Query;
  overview: Packet;
  series?: ReturnType<typeof activitySeries>;
  breakdowns?: Packet[];
  association?: ReturnType<typeof buildAssociation> | null;
  dataQuality: ReturnType<typeof buildDataQuality>;
  pseudonymVersion?: string;
};

function responseEnvelope({ snapshot, query, overview, series = [], breakdowns = [], association = null, dataQuality, pseudonymVersion = PSEUDONYM_VERSION }: EnvelopeParts): JsonReport {
  const response = {
    success: true,
    schemaVersion: ANALYTICS_SCHEMA_VERSION,
    generatedAt: snapshot?.generatedAt || new Date().toISOString(),
    seasonId: query.seasonId,
    rulesetRevision: query.rulesetRevision,
    balanceRevision: query.balanceRevision,
    boardVariant: query.boardVariant,
    filters: {
      range: query.range,
      seasonId: query.seasonId,
      rulesetRevision: query.rulesetRevision,
      balanceRevision: query.balanceRevision,
      boardVariant: query.boardVariant,
      rulesetPreset: query.rulesetPreset,
      marketComplexity: query.marketComplexity,
      botMode: query.botMode,
      provider: query.provider,
      eventId: query.eventId,
      tab: query.tab,
      dimension: query.dimension,
      metric: query.metric
    },
    pseudonymVersion,
    suppression: { minimumCohort: MIN_COHORT, suppressedPanels: breakdowns.filter(item => item?.suppressed).length },
    overview,
    association,
    series: Array.isArray(series) ? series.slice(0, query.range === 'hour' ? 168 : 90) : [],
    breakdowns: Array.isArray(breakdowns) ? breakdowns.slice(0, 100) : [],
    dataQuality
  };
  // The fixed envelope includes a primitive success flag, which the
  // privacy serializer retains while redacting the untrusted content.
  return sanitizeAnalyticsResponse(response) as JsonReport;
}

function viewFor(snapshot: Snapshot, query: Query) {
  switch (query.tab) {
    case 'match-health': return buildMatchHealth(snapshot, query);
    case 'rulesets': return buildRulesetBoard(snapshot, query);
    case 'economy': return buildEconomy(snapshot, query);
    case 'events': return buildEventsRarity(snapshot, query);
    case 'bots': return buildBots(snapshot, query);
    case 'quality': return buildDataQuality(snapshot, query);
    default: return buildOverview(snapshot, query);
  }
}

function reportAssociation(snapshot: Snapshot, query: Query) {
  return query.dimension === 'feature' ? buildAssociation(snapshot, query, query.metric) : null;
}

export function buildAnalyticsBalance({ rollup, registry, accountId, adminIds, query: queryInput = {}, includeStale = false }: ReportOptions = {}) {
  if (!isAdminAccount(accountId, adminIds)) return failure(403, 'Forbidden.');
  const query = normalizeAnalyticsQuery(queryInput);
  const health = rollupHealth(rollup);
  if (health.loaded === false) return failure(503, 'Rollup unavailable.');
  // The Desk opts in to retained aggregates and displays their freshness.
  // Keep the existing availability policy for callers that require fresh reports.
  const stale = health.fresh === false && health.empty !== true;
  const liveOnly = stale && query.tab === 'overview' && Boolean(summarizeRuntimeMetrics(registry));
  if (stale && !liveOnly && !includeStale) return failure(503, 'Rollup unavailable.');
  const snapshot = snapshotWithLiveMetrics(rollup, registry, query);
  if (!snapshot) return failure(503, 'Rollup unavailable.');
  const overview = buildOverview(snapshot, query, { previous: previousPeriodSnapshot(rollup, query, snapshot) });
  const view = viewFor(snapshot, query);
  const breakdowns = query.tab === 'overview' ? [] : [view];
  const series = activitySeries(snapshot, query);
  const association = reportAssociation(snapshot, query);
  return responseEnvelope({ snapshot, query, overview, series, breakdowns, association, dataQuality: buildDataQuality(snapshot, query) });
}

function actorRows(snapshot: Snapshot) {
  const rows = snapshot.actorRollups;
  return Array.isArray(rows) ? rows : Object.values(rows || {});
}

function actorMeetsCohort(row: ActorRow, version: string) {
  if (row?.pseudonymVersion !== version) return false;
  return Number(row?.observations) >= MIN_COHORT;
}

function drilldownRows(snapshot: Snapshot, query: Query, pseudonymizer: Pseudonymizer): Packet[] {
  if (!process.env.POORUP_ANALYTICS_PSEUDONYM_KEY) return [suppressedRow('PSEUDONYM_UNAVAILABLE')];
  const eligible = actorRows(snapshot).filter(row => actorMeetsCohort(row, pseudonymizer.version) && actorMatchesQuery(row, query));
  if (!eligible.length) return [suppressedRow('MIN_COHORT')];
  return sanitizeAnalyticsRows(eligible, { pseudonymizer, scope: query, trusted: true });
}

function drilldownUnavailable(health: Health) {
  if (health.loaded === false) return true;
  return health.fresh === false && health.empty !== true;
}

export function buildAnalyticsDrilldown({ rollup, accountId, adminIds, query: queryInput = {} }: Omit<ReportOptions, 'registry' | 'includeStale'> = {}) {
  if (!isAdminAccount(accountId, adminIds)) return failure(403, 'Forbidden.');
  const query = normalizeAnalyticsQuery(queryInput);
  if (drilldownUnavailable(rollupHealth(rollup))) return failure(503, 'Rollup unavailable.');
  const snapshot = snapshotWithLiveMetrics(rollup, null, query);
  if (!snapshot) return failure(503, 'Rollup unavailable.');
  const pseudonymizer = createPseudonymizer({ key: process.env.POORUP_ANALYTICS_PSEUDONYM_KEY });
  const breakdowns = drilldownRows(snapshot, query, pseudonymizer);
  return responseEnvelope({
    snapshot, query, overview: {}, series: [], breakdowns, association: reportAssociation(snapshot, query),
    dataQuality: buildDataQuality(snapshot, query), pseudonymVersion: pseudonymizer.version,
  });
}

const ACTOR_SCOPE_FIELDS = ['seasonId', 'rulesetRevision', 'balanceRevision', 'boardVariant', 'rulesetPreset', 'marketComplexity', 'eventId', 'actionId', 'botMode', 'provider'] as const;
type ActorScopeKey = (typeof ACTOR_SCOPE_FIELDS)[number];
type ActorScope = NonNullable<ActorRow['scope']>;
type ActorQuery = Query & { actionId?: unknown };

function actorScopeFieldIsSelected(expected: unknown) {
  if (expected === undefined || expected === null) return false;
  return expected !== '' && expected !== 'all';
}

function actorScopeMatches(scope: ActorScope, query: ActorQuery) {
  return ACTOR_SCOPE_FIELDS.every(field => {
    const expected = query[field];
    if (!actorScopeFieldIsSelected(expected)) return true;
    return String(expected).toLowerCase() === String(scope[field] ?? '').toLowerCase();
  });
}

function panelScopeMatches(expected: string, scope: ActorScope, field: ActorScopeKey) {
  if (!expected || expected === 'all') return true;
  return expected === scope[field];
}

function eventPanelMatches(scope: ActorScope, expected: string) {
  if (!scope.eventId) return false;
  return !expected || expected === scope.eventId;
}

// The chosen panel may additionally require an exact scope or a labelled row.
function actorPanelMatches(scope: ActorScope, query: Query) {
  switch (query.dimension) {
    case 'board': return panelScopeMatches(query.boardVariant, scope, 'boardVariant');
    case 'ruleset': return panelScopeMatches(query.rulesetPreset, scope, 'rulesetPreset');
    case 'event': return eventPanelMatches(scope, query.eventId);
    case 'bot': return Boolean(scope.botMode) && panelScopeMatches(query.botMode, scope, 'botMode');
    default: return true;
  }
}

function actorMatchesQuery(row: ActorRow, query: ActorQuery) {
  const scope = row?.scope || {};
  return actorScopeMatches(scope, query) && actorPanelMatches(scope, query);
}

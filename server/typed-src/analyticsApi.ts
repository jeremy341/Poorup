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
type SeriesRow = { at: string | number; started?: unknown };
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

function snapshotWithLiveMetrics(rollup: AnalyticsRollup, registry: AnalyticsRegistry, query: Query): Snapshot | null {
  let snapshot = null;
  if (typeof rollup?.query === 'function') snapshot = rollup.query(query);
  else if (rollup && typeof rollup === 'object') snapshot = rollup;
  if (!snapshot || typeof snapshot !== 'object') return null;
  const live = registry?.snapshotMetrics?.(query.range);
  if (!live?.metrics) return snapshot;
  const runtime = summarizeRuntimeMetrics(registry);
  // Runtime numbers can explicitly be null. The projection's numeric
  // readers already treat these as missing, just like persisted snapshots.
  const quality: Quality = { ...(snapshot.quality || {}), liveGeneratedAt: live.generatedAt, ...(runtime ? { live: runtime as Quality['live'] } : {}) };
  const activeRooms = live.metrics['active-rooms'];
  if (activeRooms) quality.activeRooms = Number(activeRooms.value ?? activeRooms.last) || 0;
  return { ...snapshot, quality };
}

// The window just before the selected one, for the "vs previous" delta. Only
// returned when the stored history reaches back past its start; otherwise the
// comparison would silently describe a shorter period.
function previousPeriodSnapshot(rollup: AnalyticsRollup, query: Query, current: Snapshot) {
  const duration = (RANGE_MS as Readonly<Record<string, number | undefined>>)[query.range];
  if (!duration || query.from || query.to || typeof rollup?.query !== 'function') return null;
  const generated = Date.parse(current?.generatedAt as string);
  const oldest = Date.parse(current?.quality?.oldestAt as string);
  if (!Number.isFinite(generated) || !Number.isFinite(oldest)) return null;
  // Buckets are whole hours and the current window includes the one straddling
  // its start, so the previous window ends an hour earlier to keep each bucket
  // in exactly one of the two.
  const to = generated - duration - 3_600_000;
  const from = generated - 2 * duration;
  if (oldest > from) return null;
  return rollup.query({ ...query, from: new Date(from).toISOString(), to: new Date(to).toISOString() });
}

function pad(value: number) { return String(value).padStart(2, '0'); }

// Matches started per hour (hour/day windows) or per UTC day (week/month).
function activitySeries(snapshot: Snapshot, query: Query) {
  const points = Array.isArray(snapshot?.series) ? snapshot.series : [];
  const daily = query.range === 'week' || query.range === 'month';
  const groups = new Map<string, number>();
  points.forEach((point) => {
    const date = new Date(point?.at);
    if (Number.isNaN(date.getTime())) return;
    const day = `${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
    const label = daily ? day : `${day} ${pad(date.getUTCHours())}:00`;
    groups.set(label, (groups.get(label) || 0) + Math.max(0, Number(point.started) || 0));
  });
  return [...groups.entries()].map(([label, value]) => ({ label, value, unit: 'matches' }));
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

export function buildAnalyticsBalance({ rollup, registry, accountId, adminIds, query: queryInput = {} }: ReportOptions = {}) {
  if (!isAdminAccount(accountId, adminIds)) return failure(403, 'Forbidden.');
  const query = normalizeAnalyticsQuery(queryInput);
  const health = rollupHealth(rollup);
  if (health.loaded === false) return failure(503, 'Rollup unavailable.');
  // An empty rollup (no matches ever recorded) answers an honest empty snapshot, not an error.
  // A rollup with data that has gone quiet is "stale". The Status tab still has live numbers,
  // but every other tab is built from the rollup alone and stays unavailable.
  const stale = health.fresh === false && health.empty !== true;
  const liveOnly = stale && query.tab === 'overview' && Boolean(summarizeRuntimeMetrics(registry));
  if (stale && !liveOnly) return failure(503, 'Rollup unavailable.');
  const snapshot = snapshotWithLiveMetrics(rollup, registry, query);
  if (!snapshot) return failure(503, 'Rollup unavailable.');
  const overview = buildOverview(snapshot, query, { previous: previousPeriodSnapshot(rollup, query, snapshot) });
  const view = viewFor(snapshot, query);
  const breakdowns = query.tab === 'overview' ? [] : [view];
  const series = activitySeries(snapshot, query);
  const association = query.dimension === 'feature' ? buildAssociation(snapshot, query, query.metric) : null;
  return responseEnvelope({ snapshot, query, overview, series, breakdowns, association, dataQuality: buildDataQuality(snapshot, query) });
}

export function buildAnalyticsDrilldown({ rollup, accountId, adminIds, query: queryInput = {} }: Omit<ReportOptions, 'registry'> = {}) {
  if (!isAdminAccount(accountId, adminIds)) return failure(403, 'Forbidden.');
  const query = normalizeAnalyticsQuery(queryInput);
  const health = rollupHealth(rollup);
  if (health.loaded === false || (health.fresh === false && health.empty !== true)) return failure(503, 'Rollup unavailable.');
  const snapshot = snapshotWithLiveMetrics(rollup, null, query);
  if (!snapshot) return failure(503, 'Rollup unavailable.');
  const pseudonymizer = createPseudonymizer({ key: process.env.POORUP_ANALYTICS_PSEUDONYM_KEY });
  let breakdowns;
  if (!process.env.POORUP_ANALYTICS_PSEUDONYM_KEY) {
    breakdowns = [suppressedRow('PSEUDONYM_UNAVAILABLE')];
  } else {
    const actors = Array.isArray(snapshot.actorRollups)
      ? snapshot.actorRollups
      : Object.values(snapshot.actorRollups || {});
    const eligible = actors.filter(row => row?.pseudonymVersion === pseudonymizer.version && Number(row?.observations) >= MIN_COHORT && actorMatchesQuery(row, query));
    breakdowns = eligible.length ? sanitizeAnalyticsRows(eligible, { pseudonymizer, scope: query, trusted: true }) : [suppressedRow('MIN_COHORT')];
  }
  const association = query.dimension === 'feature' ? buildAssociation(snapshot, query, query.metric) : null;
  return responseEnvelope({ snapshot, query, overview: {}, series: [], breakdowns, association, dataQuality: buildDataQuality(snapshot, query), pseudonymVersion: pseudonymizer.version });
}

const ACTOR_SCOPE_FIELDS = ['seasonId', 'rulesetRevision', 'balanceRevision', 'boardVariant', 'rulesetPreset', 'marketComplexity', 'eventId', 'actionId', 'botMode', 'provider'] as const;
type ActorScopeKey = (typeof ACTOR_SCOPE_FIELDS)[number];

function actorMatchesQuery(row: ActorRow, query: Query & { actionId?: unknown }) {
  const scope = row?.scope || {};
  for (const name of ACTOR_SCOPE_FIELDS) {
    const expected = query[name];
    if (expected === undefined || expected === null || expected === '' || expected === 'all') continue;
    if (String(expected).toLowerCase() !== String(scope[name] ?? '').toLowerCase()) return false;
  }
  if (!query.dimension) return true;
  if (query.dimension === 'board') return !query.boardVariant || query.boardVariant === 'all' || query.boardVariant === scope.boardVariant;
  if (query.dimension === 'ruleset') return !query.rulesetPreset || query.rulesetPreset === 'all' || query.rulesetPreset === scope.rulesetPreset;
  if (query.dimension === 'event') return Boolean(scope.eventId) && (!query.eventId || query.eventId === scope.eventId);
  if (query.dimension === 'bot') return Boolean(scope.botMode) && (!query.botMode || query.botMode === 'all' || query.botMode === scope.botMode);
  return true;
}

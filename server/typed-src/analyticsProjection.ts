import { MIN_COHORT, suppressedRow } from '../analyticsPrivacy.js';

type Bag = Record<string, unknown>;
type Counters = Record<string, number>;
type DurationInput = { count?: unknown; sum?: unknown; values?: unknown; samples?: unknown; histogram?: unknown };
type Duration = { count: number; sum: number; values: number[] };
type FeatureInput = { eligible?: unknown; used?: unknown; observations?: unknown };
type Feature = { eligible: number; used: number; observations: number };
type EventInput = { eligible?: unknown; warnings?: unknown; active?: unknown; choices?: unknown; voters?: unknown; recovered?: unknown; durationSeconds?: DurationInput; combinations?: Bag };
type Event = { eligible: number; warnings: number; active: number; choices: number; voters: number; recovered: number; durationSeconds: Duration; combinations: Counters };
type BotInput = { botMode?: string; provider?: string; matches?: unknown; completed?: unknown; wins?: unknown; decisions?: unknown; fallback?: unknown; placements?: unknown; actions?: Bag };
type Bot = { botMode?: string; provider?: string; matches: number; completed: number; wins: number; decisions: number; fallback: number; placements: number[]; actions: Counters };
type MarketInput = {
  volatility?: DurationInput; liquidations?: unknown; marginPositions?: unknown; shortDefaults?: unknown; shortPositions?: unknown;
  optionExercises?: unknown; collateralizedOptions?: unknown; negativeCashPreventions?: unknown;
};
type OutcomeGroup = { observations?: unknown; count?: unknown; successes?: unknown; completed?: unknown; wins?: unknown };
type AssociationInput = { exposed?: OutcomeGroup; control?: OutcomeGroup };
type Dimension = Bag & Partial<Record<(typeof MATCH_COUNTERS)[number], unknown>> & {
  dimensionKey?: string; seasonId?: string; rulesetRevision?: number; balanceRevision?: number; boardVariant?: string;
  rulesetPreset?: string; marketComplexity?: string; eventId?: string; botMode?: string; provider?: string;
  durationSeconds?: DurationInput; features?: Record<string, FeatureInput>; events?: Record<string, EventInput>; market?: MarketInput;
  achievements?: Bag; competitiveAchievements?: Bag; outcomes?: Bag; bots?: Record<string, BotInput>;
  associations?: Record<string, AssociationInput>;
};
type DimensionEntry = { key: string; value: Dimension; dimensions: Dimension };
type Live = { socketErrorCount?: number; errorCount?: number; actionCount?: number; activeSockets?: number; latencyP95Ms?: number | null; latencySamples?: number; peakSockets24h?: number };
type Quality = {
  live?: Live; fresh?: boolean; empty?: boolean; stale?: boolean; lagSeconds?: number; eventCoverage?: unknown;
  queueDepth?: number; pendingWrites?: number; rejectedEvents?: number; suppressionCount?: number; revisionCoverage?: unknown;
};
type Snapshot = { generatedAt?: unknown; schemaVersion?: unknown; dimensions?: Dimension[] | Record<string, Dimension>; actorRollups?: unknown; quality?: Quality };
type Rollup = Snapshot & { query?: (query: AnalyticsQuery) => unknown };
type RollupInput = Rollup | null | undefined;
type AnalyticsQuery = ReturnType<typeof normalizeAnalyticsQuery>;

// 'season' is accepted so old bookmarks keep working, but it is the same 30 day
// window as 'month' (see normalizeAnalyticsQuery); the console only offers four.
const RANGES = new Set(['hour', 'day', 'week', 'month', 'season']);
const TABS = new Set(['overview', 'match-health', 'rulesets', 'economy', 'events', 'bots', 'quality']);
const BOARDS = new Set(['all', 'standard-40', 'metro-52']);
const RULESETS = new Set(['all', 'classic', 'after-hours', 'custom']);
const MARKETS = new Set(['all', 'basic', 'margin', 'shorting', 'derivatives']);
const BOT_MODES = new Set(['all', 'ai', 'no-ai', 'human']);
const PROVIDERS = new Set(['all', 'ai', 'deepseek', 'deterministic', 'fallback', 'house', 'openai', 'unknown']);

function stringValue(value: unknown, fallback = '') {
  return value === null || value === undefined ? fallback : String(value).trim().slice(0, 120);
}

function enumValue(value: unknown, allowed: ReadonlySet<string>, fallback: string) {
  const normalized = stringValue(value, fallback).toLowerCase();
  return allowed.has(normalized) ? normalized : fallback;
}

function revision(value: unknown) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? Math.min(1_000_000, Math.floor(number)) : null;
}

function dateValue(value: unknown) {
  if (value === null || value === undefined || value === '') return null;
  const date = value instanceof Date ? value : new Date(value as string | number);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function dateWindow(_range: string, from: unknown, to: unknown) {
  const explicitFrom = dateValue(from);
  const explicitTo = dateValue(to);
  if (explicitFrom || explicitTo) return { from: explicitFrom, to: explicitTo };
  // The storage seam owns the clock. Leaving omitted bounds open here keeps
  // deterministic projections/test fixtures from being filtered against the
  // wall clock of a different process.
  return { from: null, to: null };
}

export function normalizeAnalyticsQuery(input: unknown = {}) {
  const source: Bag = input && typeof input === 'object' ? input as Bag : {};
  const requestedRange = enumValue(source.range, RANGES, 'hour');
  const range = requestedRange === 'season' ? 'month' : requestedRange;
  const window = dateWindow(range, source.from, source.to);
  const eventId = stringValue(source.eventId, '').replace(/[^a-zA-Z0-9:_-]/g, '').slice(0, 80);
  const tab = enumValue(source.tab || source.view, TABS, 'overview');
  return {
    range,
    from: window.from,
    to: window.to,
    seasonId: stringValue(source.seasonId, '').replace(/[|\u0000-\u001f]/gu, '').slice(0, 80),
    rulesetRevision: revision(source.rulesetRevision),
    balanceRevision: revision(source.balanceRevision),
    boardVariant: enumValue(source.boardVariant, BOARDS, 'all'),
    rulesetPreset: enumValue(source.rulesetPreset, RULESETS, 'all'),
    marketComplexity: enumValue(source.marketComplexity, MARKETS, 'all'),
    botMode: enumValue(source.botMode, BOT_MODES, 'all'),
    provider: enumValue(source.provider, PROVIDERS, 'all'),
    eventId,
    dimension: enumValue(source.dimension, new Set(['feature', 'ruleset', 'board', 'event', 'bot']), ''),
    metric: stringValue(source.metric, '').replace(/[^a-zA-Z0-9:_-]/g, '').slice(0, 80),
    tab,
    minimumCohort: MIN_COHORT
  };
}

function number(value: unknown, fallback = 0) {
  if (value === null || value === undefined) return fallback;
  const result = Number(value);
  return Number.isFinite(result) ? result : fallback;
}

function durationValues(duration: DurationInput | null | undefined): number[] {
  if (!duration || typeof duration !== 'object') return [];
  if (Array.isArray(duration.values)) return duration.values.map(value => number(value)).filter(value => Number.isFinite(value)).sort((a, b) => a - b).slice(0, 4096);
  if (Array.isArray(duration.samples)) return duration.samples.map(value => number(value)).filter(value => Number.isFinite(value)).sort((a, b) => a - b).slice(0, 4096);
  if (duration.histogram && typeof duration.histogram === 'object') {
    const values: number[] = [];
    Object.entries(duration.histogram).sort((a, b) => number(a[0]) - number(b[0])).forEach(([bucket, count]) => {
      const repeats = Math.min(4096 - values.length, Math.max(0, Math.floor(number(count))));
      for (let index = 0; index < repeats; index += 1) values.push(number(bucket));
    });
    return values;
  }
  return [];
}

function percentile(duration: DurationInput, p: number) {
  const values = durationValues(duration);
  if (!values.length) return null;
  const index = Math.min(values.length - 1, Math.max(0, Math.ceil(values.length * p) - 1));
  return values[index];
}

function median(duration: DurationInput) {
  const values = durationValues(duration);
  if (!values.length) return null;
  const middle = Math.floor(values.length / 2);
  return values.length % 2 ? values[middle] : (values[middle - 1] + values[middle]) / 2;
}

function measure(numerator: unknown, denominator: unknown, extra: Bag = {}) {
  const n = Math.max(0, number(numerator));
  const d = Math.max(0, number(denominator));
  return { value: d ? n / d : null, numerator: n, denominator: d, ...extra };
}

function valueMeasure(value: unknown, denominator: unknown = null, extra: Bag = {}) {
  const n = number(value, NaN);
  return { value: Number.isFinite(n) ? n : null, ...(denominator === null ? {} : { denominator: Math.max(0, number(denominator)) }), ...extra };
}

function dimensionFromKey(key: unknown) {
  const parts = String(key || '').split('|');
  return { seasonId: parts[0] || 'unseasoned', rulesetRevision: number(parts[1]), balanceRevision: number(parts[2]), boardVariant: parts[3] || 'standard-40', rulesetPreset: parts[4] || 'classic', marketComplexity: parts[5] || 'basic', eventId: parts[6] || '', actionId: parts[7] || '', botMode: parts[8] || '', provider: parts[9] || '' };
}

function rollupSnapshot(rollup: RollupInput, query: AnalyticsQuery): Snapshot {
  if (!rollup) return { dimensions: {}, actorRollups: {}, quality: {}, generatedAt: new Date(0).toISOString() };
  if (typeof rollup.query === 'function') {
    const result = rollup.query(query);
    return result && typeof result === 'object' ? result as Snapshot : { dimensions: {}, actorRollups: {}, quality: {} };
  }
  return rollup;
}

function dimensionsOf(snapshot: Snapshot): DimensionEntry[] {
  const source = snapshot?.dimensions;
  if (Array.isArray(source)) return source.map((item, index) => ({ key: item?.dimensionKey || String(index), value: item, dimensions: item }));
  if (!source || typeof source !== 'object') return [];
  return Object.entries(source).map(([key, value]) => ({ key, value: value || {}, dimensions: { ...dimensionFromKey(key), ...(value || {}) } }));
}

const TEXT_DIMENSIONS = ['boardVariant', 'rulesetPreset', 'marketComplexity', 'eventId', 'botMode', 'provider'] as const;

function textDimensionMatches(expected: unknown, actual: unknown) {
  if (!expected || expected === 'all') return true;
  return String(expected).toLowerCase() === String(actual || '').toLowerCase();
}

function revisionMatches(expected: number | null, actual: unknown) {
  return expected === null || number(expected) === number(actual);
}

function matchesQuery(dimensions: Dimension, query: AnalyticsQuery) {
  if (!textDimensionMatches(query.seasonId, dimensions.seasonId)) return false;
  if (!revisionMatches(query.rulesetRevision, dimensions.rulesetRevision)) return false;
  if (!revisionMatches(query.balanceRevision, dimensions.balanceRevision)) return false;
  return TEXT_DIMENSIONS.every(field => textDimensionMatches(query[field], dimensions[field]));
}

function selectedDimensions(rollup: RollupInput, query: AnalyticsQuery) {
  const snapshot = rollupSnapshot(rollup, query);
  return { snapshot, entries: dimensionsOf(snapshot).filter(entry => matchesQuery(entry.dimensions, query)) };
}

const MATCH_COUNTERS = ['started', 'completed', 'stalled', 'botOnlyMatches', 'reconnects', 'afk', 'bankruptcies', 'comebacks', 'rewardClaims'] as const;
const MARKET_COUNTERS = ['liquidations', 'marginPositions', 'shortDefaults', 'shortPositions', 'optionExercises', 'collateralizedOptions', 'negativeCashPreventions'] as const;
const FEATURE_COUNTERS = ['eligible', 'used', 'observations'] as const;
const EVENT_COUNTERS = ['eligible', 'warnings', 'active', 'choices', 'voters', 'recovered'] as const;
const BOT_COUNTERS = ['matches', 'completed', 'wins', 'decisions', 'fallback'] as const;
const SAMPLE_LIMIT = 4096;

function emptyDuration(): Duration {
  return { count: 0, sum: 0, values: [] };
}

function newAggregate() {
  return {
    started: 0, completed: 0, stalled: 0, botOnlyMatches: 0,
    competitiveCompleted: 0, competitiveSeen: false, competitiveRewardClaims: 0, competitiveRewardSeen: false,
    reconnects: 0, afk: 0, bankruptcies: 0, comebacks: 0, rewardClaims: 0,
    durationSeconds: emptyDuration(),
    features: {} as Record<string, Feature>,
    events: {} as Record<string, Event>,
    market: {
      volatility: emptyDuration(), liquidations: 0, marginPositions: 0, shortDefaults: 0, shortPositions: 0,
      optionExercises: 0, collateralizedOptions: 0, negativeCashPreventions: 0,
    },
    achievements: {} as Counters, competitiveAchievements: {} as Counters, bots: {} as Record<string, Bot>,
  };
}
type Aggregate = ReturnType<typeof newAggregate>;

function addCounters<Key extends string>(target: Record<Key, number>, source: Partial<Record<Key, unknown>> | null | undefined, keys: readonly Key[]) {
  keys.forEach(key => { target[key] += Math.max(0, number(source?.[key])); });
}

function addLooseCounters(target: Counters, source: Bag | undefined) {
  Object.entries(source || {}).forEach(([key, count]) => { target[key] = (target[key] || 0) + Math.max(0, number(count)); });
}

function appendSamples(target: number[], source: unknown) {
  if (!Array.isArray(source)) return;
  target.push(...source.slice(0, SAMPLE_LIMIT - target.length).map(number));
}

function addDuration(target: Duration, source: DurationInput | null | undefined) {
  if (!source || typeof source !== 'object') return;
  target.count += Math.max(0, number(source.count));
  target.sum += number(source.sum);
  appendSamples(target.values, source.values);
}

function addMatchSummary(target: Aggregate, value: Dimension) {
  addCounters(target, value, MATCH_COUNTERS);
  if (Object.hasOwn(value, 'competitiveCompleted')) {
    target.competitiveSeen = true;
    target.competitiveCompleted += Math.max(0, number(value.competitiveCompleted));
  }
  if (Object.hasOwn(value, 'competitiveRewardClaims')) {
    target.competitiveRewardSeen = true;
    target.competitiveRewardClaims += Math.max(0, number(value.competitiveRewardClaims));
  }
  addDuration(target.durationSeconds, value.durationSeconds);
}

function addMarket(target: Aggregate['market'], market: MarketInput | undefined) {
  addDuration(target.volatility, market?.volatility);
  addCounters(target, market, MARKET_COUNTERS);
}

function addFeatures(target: Aggregate['features'], features: Dimension['features']) {
  Object.entries(features || {}).forEach(([key, feature]) => {
    const item = target[key] || { eligible: 0, used: 0, observations: 0 };
    addCounters(item, feature, FEATURE_COUNTERS);
    target[key] = item;
  });
}

function addEvents(target: Aggregate['events'], events: Dimension['events']) {
  Object.entries(events || {}).forEach(([key, event]) => {
    const item = target[key] || { eligible: 0, warnings: 0, active: 0, choices: 0, voters: 0, recovered: 0, durationSeconds: emptyDuration(), combinations: {} };
    addCounters(item, event, EVENT_COUNTERS);
    addDuration(item.durationSeconds, event.durationSeconds);
    addLooseCounters(item.combinations, event.combinations);
    target[key] = item;
  });
}

function addBots(target: Aggregate['bots'], bots: Dimension['bots']) {
  Object.entries(bots || {}).forEach(([key, bot]) => {
    const item = target[key] || { botMode: bot.botMode, provider: bot.provider, matches: 0, completed: 0, wins: 0, decisions: 0, fallback: 0, placements: [], actions: {} };
    addCounters(item, bot, BOT_COUNTERS);
    appendSamples(item.placements, bot.placements);
    addLooseCounters(item.actions, bot.actions);
    target[key] = item;
  });
}

function aggregate(entries: DimensionEntry[]) {
  const result = newAggregate();
  entries.forEach(({ value }) => {
    addMatchSummary(result, value);
    addMarket(result.market, value.market);
    addFeatures(result.features, value.features);
    addEvents(result.events, value.events);
    addLooseCounters(result.achievements, value.achievements);
    addLooseCounters(result.competitiveAchievements, value.competitiveAchievements);
    addBots(result.bots, value.bots);
  });
  if (!result.competitiveSeen) result.competitiveCompleted = Math.max(0, result.completed - result.botOnlyMatches);
  if (!result.competitiveRewardSeen) result.competitiveRewardClaims = result.competitiveCompleted > 0 ? result.rewardClaims : 0;
  return result;
}

function startedCount(data: { started?: unknown; completed?: unknown; stalled?: unknown }) { return Math.max(0, number(data?.started), number(data?.completed) + number(data?.stalled)); }

function generated(snapshot: Snapshot) { return typeof snapshot?.generatedAt === 'string' ? snapshot.generatedAt : new Date().toISOString(); }

// In display order. Live tiles read the metrics registry; match tiles read the rollup window.
const OVERVIEW_COPY = {
  'online-now': { label: 'Online now', unit: 'connections', definition: 'Browser connections open right now (live gauge; resets when the server restarts).' },
  'error-rate': { label: 'Error rate', unit: 'percent', definition: 'Unhandled player action errors divided by the player actions handled since the server started. HTTP request failures are counted apart.' },
  'p95-action-latency': { label: 'P95 action latency', unit: 'milliseconds', definition: '95th percentile of the server time spent on each of the most recent player actions (up to 1024, since the server started).' },
  'completion-rate': { label: 'Completion rate', unit: 'percent', definition: 'Completed matches divided by started matches in the selected window.' },
  started: { label: 'Matches started', unit: 'matches', definition: 'Matches that began in the selected window.' },
  'peak-24h': { label: 'Peak in 24h', unit: 'connections', definition: 'Most browser connections open at once in the last 24 hours (or since the server started, if that is newer).' },
};
export const OVERVIEW_KPI_IDS = Object.freeze(Object.keys(OVERVIEW_COPY));

function kpi(id: keyof typeof OVERVIEW_COPY, value: number | null, extra: Bag = {}) {
  const { label, unit, definition } = OVERVIEW_COPY[id];
  const item: { id: string; label: string; value: number | null; unit: string; definition: string } & Bag = { id, label, value, unit, definition, ...extra };
  Object.keys(item).forEach(key => { if (item[key] === undefined) delete item[key]; });
  return item;
}

// Period-over-period change, only when the caller supplied the previous window.
function periodComparison(current: number | null, previous: number | null, period: string) {
  if (!Number.isFinite(current) || !Number.isFinite(previous)) return undefined;
  return { value: previous, delta: current! - previous!, period };
}

// Every board starts from the same three things: the normalized query, the rollup window it selects, and that window's aggregate.
function aggregatedWindow(rollup: RollupInput, queryInput: unknown) {
  const query = normalizeAnalyticsQuery(queryInput);
  const { snapshot, entries } = selectedDimensions(rollup, query);
  return { query, snapshot, entries, data: aggregate(entries) };
}

function matchCountsAreKnown(started: number, quality: Quality | undefined) {
  // A stale zero is “no data”; an empty rollup is a verified zero.
  if (started > 0) return true;
  return quality?.fresh !== false || quality?.empty === true;
}

function previousMatchCounts(previous: RollupInput, query: AnalyticsQuery) {
  if (!previous) return { started: null, completion: null };
  const data = aggregate(selectedDimensions(previous, query).entries);
  const started = startedCount(data);
  return { started, completion: started > 0 ? measure(data.completed, started).value : null };
}

function matchOverviewCards(data: Aggregate, snapshot: Snapshot, query: AnalyticsQuery, previous: RollupInput) {
  const started = startedCount(data);
  const completion = measure(data.completed, started);
  const known = matchCountsAreKnown(started, snapshot?.quality);
  const prior = previousMatchCounts(previous, query);
  const period = `previous ${query.range}`;
  return [
    kpi('completion-rate', known ? completion.value : null, {
      numerator: completion.numerator, denominator: completion.denominator,
      comparison: periodComparison(completion.value, prior.completion, period),
    }),
    kpi('started', known ? started : null, { comparison: periodComparison(started, prior.started, period) }),
  ];
}

function playerErrorCard(live: Live) {
  // HTTP errors share the old error counter but are not failed player actions.
  const socketErrors = live.socketErrorCount ?? Number(live.errorCount || 0);
  if (!(live.actionCount! > 0)) return kpi('error-rate', null);
  const numerator = Number(socketErrors || 0);
  return kpi('error-rate', numerator / live.actionCount!, { numerator, denominator: live.actionCount });
}

export function buildOverview(rollup: RollupInput, queryInput: unknown = {}, { previous = null }: { previous?: RollupInput } = {}) {
  const { query, snapshot, data } = aggregatedWindow(rollup, queryInput);
  const live = snapshot?.quality?.live || {};
  const matchCards = matchOverviewCards(data, snapshot, query, previous);
  const errorCard = playerErrorCard(live);
  const kpis = [
    kpi('online-now', live.activeSockets ?? null),
    errorCard,
    kpi('p95-action-latency', live.latencyP95Ms ?? null, { sampleSize: live.latencySamples ?? 0 }),
    ...matchCards,
    kpi('peak-24h', live.peakSockets24h ?? null),
  ].map(item => ({ ...item, generatedAt: generated(snapshot) }));
  return { kpis, cards: kpis, generatedAt: generated(snapshot), filters: query };
}

export function buildMatchHealth(rollup: RollupInput, queryInput: unknown = {}) {
  const { snapshot, data } = aggregatedWindow(rollup, queryInput);
  const started = startedCount(data);
  return { starts: started, completions: data.completed, stalls: data.stalled, startedMatches: started, completedMatches: data.completed, stalledMatches: data.stalled, completionRate: measure(data.completed, started), durationMedian: valueMeasure(median(data.durationSeconds), data.durationSeconds.count, { sampleSize: data.durationSeconds.count }), durationP95: valueMeasure(percentile(data.durationSeconds, 0.95), data.durationSeconds.count, { sampleSize: data.durationSeconds.count }), reconnectRate: measure(data.reconnects, started), afkRate: measure(data.afk, started), bankruptcies: valueMeasure(data.bankruptcies, started), comebacks: valueMeasure(data.comebacks, started), denominators: { startedMatches: started, completedRounds: data.completed }, generatedAt: generated(snapshot) };
}

function mergedOutcomes(group: DimensionEntry[]) {
  const outcomes = group.map(({ value }) => value.outcomes).filter((item): item is Bag => Boolean(item && typeof item === 'object'));
  if (outcomes.length <= 1) return outcomes[0] || {};
  const merged: Counters = {};
  outcomes.forEach(item => Object.entries(item).forEach(([key, count]) => {
    if (key !== '__proto__' && typeof count === 'number') merged[key] = (Object.hasOwn(merged, key) ? merged[key] : 0) + count;
  }));
  return merged;
}

export function buildRulesetBoard(rollup: RollupInput, queryInput: unknown = {}) {
  const query = normalizeAnalyticsQuery(queryInput); const { snapshot, entries } = selectedDimensions(rollup, query);
  // A ruleset row is a preset on a board. The same pair also has one dimension
  // row per bot mode, provider and event id, which belong to other tabs.
  const groups = new Map<string, DimensionEntry[]>();
  entries.forEach((entry) => {
    const key = `${entry.dimensions.rulesetPreset}|${entry.dimensions.boardVariant}`;
    groups.set(key, [...(groups.get(key) || []), entry]);
  });
  const rows = [...groups.values()].slice(0, 100).map((group) => {
    const { dimensions } = group[0];
    const value = aggregate(group);
    return { rulesetPreset: dimensions.rulesetPreset, boardVariant: dimensions.boardVariant, matches: startedCount(value), started: startedCount(value), completed: number(value.completed), completionRate: measure(value.completed, startedCount(value)), medianDuration: valueMeasure(median(value.durationSeconds), value.durationSeconds?.count || 0), outcomeDistribution: mergedOutcomes(group), associationLabel: 'ASSOCIATION, NOT CAUSATION' };
  });
  return { rows, generatedAt: generated(snapshot), filters: query, associationLabel: 'ASSOCIATION, NOT CAUSATION' };
}

export function buildEconomy(rollup: RollupInput, queryInput: unknown = {}) {
  const { query, snapshot, data } = aggregatedWindow(rollup, queryInput);
  const adoption: Record<string, ReturnType<typeof measure>> = {};
  Object.entries(data.features).forEach(([feature, item]) => { adoption[feature] = measure(item.used, item.eligible); });
  const liquidationRate = measure(data.market.liquidations, data.market.marginPositions);
  const shortDefaultRate = measure(data.market.shortDefaults, data.market.shortPositions);
  const optionExerciseRate = measure(data.market.optionExercises, data.market.collateralizedOptions);
  const negativeCashPrevention = valueMeasure(data.market.negativeCashPreventions, startedCount(data));
  return { adoption, volatility: valueMeasure(median(data.market.volatility), data.market.volatility.count, { observations: data.market.volatility.count }), liquidationRate, liquidation: liquidationRate, shortDefaultRate, shortDefault: shortDefaultRate, optionExerciseRate, optionExercise: optionExerciseRate, negativeCashPrevention, generatedAt: generated(snapshot), filters: query };
}

export function buildEventsRarity(rollup: RollupInput, queryInput: unknown = {}) {
  const { query, snapshot, data } = aggregatedWindow(rollup, queryInput);
  const rows = Object.entries(data.events).slice(0, 100).filter(([eventId]) => !query.eventId || eventId === query.eventId).map(([eventId, event]) => ({ eventId, eligibility: valueMeasure(event.eligible), warningToActive: measure(event.active, event.warnings || event.eligible), turnout: measure(event.voters, event.eligible), medianDuration: valueMeasure(median(event.durationSeconds), event.durationSeconds.count), recoveryRate: measure(event.recovered, event.active), combinations: event.combinations }));
  const competitiveCompleted = data.competitiveCompleted;
  const rarity = Object.keys(data.competitiveAchievements).length ? data.competitiveAchievements : data.achievements;
  const unlockRarity = Object.fromEntries(Object.entries(rarity).map(([rarityKey, count]) => [rarityKey, measure(count, competitiveCompleted)]));
  return { rows, unlockRarity, rewardClaims: measure(data.competitiveRewardClaims, competitiveCompleted), generatedAt: generated(snapshot), filters: query };
}

export function buildBots(rollup: RollupInput, queryInput: unknown = {}) {
  const { query, snapshot, data } = aggregatedWindow(rollup, queryInput);
  const rows = Object.entries(data.bots).filter(([key, bot]) => query.botMode === 'all' || (bot.botMode || key.split('|')[0]) === query.botMode).slice(0, 100).map(([key, bot]) => ({ botMode: bot.botMode || key.split('|')[0] || 'human', provider: bot.provider || key.split('|')[1] || 'unknown', matches: bot.matches, completed: bot.completed, wins: bot.wins, winShare: measure(bot.wins, bot.matches), medianPlacement: valueMeasure(median({ values: bot.placements }), bot.placements.length), completionRate: measure(bot.completed, bot.matches), actionAdoption: bot.actions, auctionDecisions: bot.actions?.['auction:bid'] || 0, fallback: bot.fallback, fallbackRate: measure(bot.fallback, bot.decisions), legalActionTaxonomy: Object.keys(bot.actions || {}).sort() }));
  return { rows, generatedAt: generated(snapshot), filters: query, competitiveMetricsExcludeBotOnly: true };
}

function associationGroups(rollup: RollupInput, query: AnalyticsQuery, feature: string) {
  const { entries } = selectedDimensions(rollup, query); const exposed = { observations: 0, successes: 0 }; const control = { observations: 0, successes: 0 };
  entries.forEach(({ value }) => {
    const source = (value.associations?.[feature] || value[feature] || (feature === 'outcomes' ? value.outcomes : null)) as AssociationInput | null | undefined;
    if (source?.exposed) { exposed.observations += number(source.exposed.observations ?? source.exposed.count); exposed.successes += number(source.exposed.successes ?? source.exposed.completed ?? source.exposed.wins); }
    if (source?.control) { control.observations += number(source.control.observations ?? source.control.count); control.successes += number(source.control.successes ?? source.control.completed ?? source.control.wins); }
  });
  return { exposed, control };
}

export function buildAssociation(rollup: RollupInput, queryInput: unknown = {}, feature = '') {
  const query = normalizeAnalyticsQuery(queryInput); const groups = associationGroups(rollup, query, stringValue(feature));
  if (groups.exposed.observations < MIN_COHORT || groups.control.observations < MIN_COHORT) return { ...suppressedRow('MIN_COHORT'), label: 'ASSOCIATION, NOT CAUSATION', generatedAt: generated(rollupSnapshot(rollup, query)) };
  const exposedRate = measure(groups.exposed.successes, groups.exposed.observations); const controlRate = measure(groups.control.successes, groups.control.observations); const delta = exposedRate.value! - controlRate.value!;
  return { label: 'ASSOCIATION, NOT CAUSATION', exposed: { rate: exposedRate.value, sampleSize: groups.exposed.observations, numerator: groups.exposed.successes, denominator: groups.exposed.observations }, control: { rate: controlRate.value, sampleSize: groups.control.observations, numerator: groups.control.successes, denominator: groups.control.observations }, percentagePointDelta: delta * 100, relativeRateDelta: controlRate.value ? delta / controlRate.value : null, generatedAt: generated(rollupSnapshot(rollup, query)), filters: query };
}

export function buildDataQuality(rollup: RollupInput, queryInput: unknown = {}) {
  const query = normalizeAnalyticsQuery(queryInput); const snapshot = rollupSnapshot(rollup, query); const quality = snapshot.quality || {}; const entries = dimensionsOf(snapshot).filter(entry => matchesQuery(entry.dimensions, query));
  const revisions = [...new Set(entries.map(({ dimensions }) => `${dimensions.rulesetRevision}:${dimensions.balanceRevision}`))].slice(0, 100);
  // A rollup with nothing recorded has nothing to be stale about.
  const empty = quality.empty === true;
  return { fresh: empty || (quality.fresh !== false && quality.stale !== true), stale: !empty && (quality.stale === true || quality.fresh === false), empty, lagSeconds: number(quality.lagSeconds), eventCoverage: quality.eventCoverage ?? null, queueDepth: number(quality.queueDepth ?? quality.pendingWrites), pendingWrites: number(quality.pendingWrites), rejectedEvents: number(quality.rejectedEvents), suppressionCount: number(quality.suppressionCount), schemaVersion: number(snapshot.schemaVersion, 1), revisionCoverage: quality.revisionCoverage || revisions, generatedAt: generated(snapshot), filters: query };
}

export { TABS };

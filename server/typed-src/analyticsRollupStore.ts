import { finite, boundedNumber, boundedLimit, cleanDimension, integerDimension, parseDate, timestamp, bucketFor, bucketTime } from './analyticsPrimitives.js';
import { loadJson, writeJson } from './storeIO.js';

type Data = Record<string, unknown>;
type Counters = Record<string, number>;
type Duration = { count: number; sum: number; values: number[] };
type Dimensions = {
  seasonId: string; rulesetRevision: number; balanceRevision: number;
  boardVariant: string; rulesetPreset: string; marketComplexity: string;
  eventId: string; actionId: string; botMode: string; provider: string;
};
type Feature = { eligible: number; used: number; observations: number };
type RollupEvent = { eligible: number; warnings: number; active: number; choices: number; voters: number; recovered: number; durationSeconds: Duration; combinations: Counters };
type Bot = { botMode: string; provider: string; matches: number; completed: number; wins: number; decisions: number; fallback: number; placements: number[]; actions: Counters };
type Metrics = {
  started: number; completed: number; stalled: number; botOnlyMatches: number; competitiveCompleted: number;
  reconnects: number; afk: number; bankruptcies: number; comebacks: number; rewardClaims: number; competitiveRewardClaims: number;
  durationSeconds: Duration; features: Record<string, Feature>; events: Record<string, RollupEvent>;
  market: { volatility: Duration; liquidations: number; marginPositions: number; shortDefaults: number; shortPositions: number; optionExercises: number; collateralizedOptions: number; negativeCashPreventions: number };
  airportFlights: { count: number; fareTotal: number; byBasis: Counters };
  achievements: Counters; competitiveAchievements: Counters; outcomes: Counters; bots: Record<string, Bot>;
};
type Dimension = Dimensions & Metrics;
type Actor = { pseudonymId: string; pseudonymVersion: string | number | null; observations: number; completed: number; wins: number; scope: Dimensions };
type ActorRows = Record<string, Actor>;
type DimensionRows = Record<string, Dimension>;
type Bucket = { dimensions: DimensionRows; actorRollups: ActorRows };
type Rollup = { schemaVersion: number; buckets: Record<string, Bucket>; generatedAt?: string };
type EventInput = Data & { kind?: string; data?: Data; createdAt?: unknown };
type Limits = { features: number; events: number; combinations: number; outcomes: number; achievements: number; actions: number };
type EventContext = { target: Dimension; event: EventInput; data: Data; dimensions: Dimensions; limits: Limits; count: number };
type ActorContext = { pseudonymId: string; dimensions: Dimensions; event: EventInput };
type CommitEvent = ActorContext & { key: string };
type FlushResult = { flushed: boolean; pendingWrites: number };
type RollupOptions = {
  filePath?: string | null; now?: () => unknown; retentionDays?: number; maxBuckets?: number;
  maxDimensionsPerBucket?: number; maxActorsPerBucket?: number; maxFeaturesPerDimension?: number; maxEventsPerDimension?: number;
  maxCombinationsPerEvent?: number; maxOutcomesPerDimension?: number; maxAchievementsPerDimension?: number; maxBotActionsPerDimension?: number;
  persist?: ((snapshot: Rollup) => unknown) | null;
  pseudonymizer?: { version?: string | number; pseudonymize?: (accountId: unknown, dimensions: Partial<Dimensions>) => unknown } | null;
};

export const ROLLUP_SCHEMA_VERSION = 1;
export const DEFAULT_RETENTION_DAYS = 365;
// Hourly buckets: 31 days, so the 30 day window fits with a day of slack. Older
// files simply hold fewer buckets until they fill.
export const DEFAULT_MAX_BUCKETS = 24 * 31;

export const ALLOWED_ANALYTICS_DIMENSIONS = Object.freeze([
  'seasonId', 'rulesetRevision', 'balanceRevision', 'boardVariant', 'rulesetPreset',
  'marketComplexity', 'eventId', 'actionId', 'botMode', 'provider'
]);

export const ALLOWED_ROLLUP_KINDS = new Set([
  'match-start', 'match-complete', 'match-stalled', 'event-eligible', 'event-triggered',
  'event-choice', 'event-recovered', 'market-volatility', 'market-liquidation',
  'airport-flight', 'achievement-unlocked', 'reward-claimed', 'bot-outcome', 'bankruptcy', 'comeback'
]);

const BUCKET_MS = 3_600_000;
const DURATION_SAMPLE_LIMIT = 2048;
const MAX_FUTURE_SKEW_MS = 24 * 3_600_000;
const EVENT_KEYS = new Set(['kind', 'createdAt', 'id', 'data', 'pseudonymId', 'accountId', ...ALLOWED_ANALYTICS_DIMENSIONS]);
const BOARD_VARIANTS = new Set(['standard-40', 'metro-52']);
const RULESET_PRESETS = new Set(['classic', 'after-hours', 'custom']);
const MARKET_COMPLEXITIES = new Set(['basic', 'margin', 'shorting', 'derivatives']);
const BOT_MODES = new Set(['ai', 'no-ai', 'human']);
const PROVIDERS = new Set(['ai', 'deepseek', 'deterministic', 'fallback', 'house', 'openai', 'unknown']);
const PRIVATE_KEYS = new Set([
  'displayname', 'username', 'accountid', 'clientid', 'roomcode', 'chat', 'message', 'text',
  'hiddencards', 'privateloanterms', 'opponentsecrets', 'password', 'sessiontoken', 'rawpayload',
  'account_id', 'display_name', 'room_code', 'client_id', 'session_token', 'hidden_cards',
  'private_loan_terms', 'opponent_secrets', 'raw_payload', 'raw_event', 'raw_data', 'rawevent', 'rawdata'
]);

function cleanData(value: unknown, depth = 0): unknown {
  if (depth > 3) return undefined;
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'string') return value.slice(0, 120);
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (Array.isArray(value)) return cleanArray(value, depth);
  return cleanRecord(value, depth);
}

function cleanArray(value: unknown[], depth: number) {
  return value.slice(0, 100).map(item => cleanData(item, depth + 1)).filter(item => item !== undefined);
}

function cleanRecord(value: unknown, depth: number) {
  if (!value || typeof value !== 'object') return undefined;
  const result: Data = {};
  Object.entries(value).slice(0, 80).forEach(([key, child]) => {
    if (PRIVATE_KEYS.has(key.toLowerCase())) return;
    const clean = cleanData(child, depth + 1);
    if (clean !== undefined) result[key] = clean;
  });
  return result;
}

function sourceDimension(event: EventInput, data: Data, name: string, fallback = '') {
  return cleanDimension(event?.[name] ?? data?.[name], fallback);
}

function dimensionsFor(event: EventInput): Dimensions {
  const data = event.data && typeof event.data === 'object' ? event.data : {};
  return {
    seasonId: sourceDimension(event, data, 'seasonId', 'unseasoned'),
    rulesetRevision: integerDimension(event.rulesetRevision ?? data.rulesetRevision),
    balanceRevision: integerDimension(event.balanceRevision ?? data.balanceRevision),
    boardVariant: sourceDimension(event, data, 'boardVariant', 'standard-40').toLowerCase(),
    rulesetPreset: sourceDimension(event, data, 'rulesetPreset', 'classic').toLowerCase(),
    marketComplexity: sourceDimension(event, data, 'marketComplexity', 'basic').toLowerCase(),
    eventId: sourceDimension(event, data, 'eventId', ''),
    actionId: sourceDimension(event, data, 'actionId', ''),
    botMode: sourceDimension(event, data, 'botMode', ''),
    provider: sourceDimension(event, data, 'provider', '')
  };
}

function validDimensions(dimensions: Pick<Dimensions, 'boardVariant' | 'rulesetPreset' | 'marketComplexity' | 'botMode' | 'provider'>) {
  if (!BOARD_VARIANTS.has(dimensions.boardVariant)) return false;
  if (!RULESET_PRESETS.has(dimensions.rulesetPreset)) return false;
  if (!MARKET_COMPLEXITIES.has(dimensions.marketComplexity)) return false;
  if (dimensions.botMode && !BOT_MODES.has(dimensions.botMode)) return false;
  if (dimensions.provider && !PROVIDERS.has(dimensions.provider)) return false;
  return true;
}

export function validateAnalyticsDimensions(input: Data = {}) {
  const dimensions = {
    boardVariant: cleanDimension(input.boardVariant, 'standard-40').toLowerCase(),
    rulesetPreset: cleanDimension(input.rulesetPreset, 'classic').toLowerCase(),
    marketComplexity: cleanDimension(input.marketComplexity, 'basic').toLowerCase(),
    botMode: cleanDimension(input.botMode, ''),
    provider: cleanDimension(input.provider, '')
  };
  return validDimensions(dimensions);
}

// The action id is not part of the key: bot decisions have one candidate id per tile or trade,
// and a row each would exhaust the bucket's dimension slots, so the bots[...].actions map counts them.
// The empty segment keeps the key layout that stored rollups already use.
function dimensionKey(dimensions: Dimensions) {
  return [
    dimensions.seasonId, dimensions.rulesetRevision, dimensions.balanceRevision,
    dimensions.boardVariant, dimensions.rulesetPreset, dimensions.marketComplexity,
    dimensions.eventId, '', dimensions.botMode, dimensions.provider
  ].join('|');
}

function blankDuration(): Duration {
  return { count: 0, sum: 0, values: [] };
}

const IDENTITY_TEXT_FIELDS = Object.freeze([
  ['seasonId', 'unseasoned'], ['eventId', ''], ['actionId', ''], ['botMode', ''], ['provider', '']
]);

const IDENTITY_LOWER_FIELDS = Object.freeze([
  ['boardVariant', 'standard-40'], ['rulesetPreset', 'classic'], ['marketComplexity', 'basic']
]);

function blankIdentity(dimensions: Partial<Dimensions>): Dimensions {
  const identity: Data = {};
  IDENTITY_TEXT_FIELDS.forEach(([name, fallback]) => { identity[name] = cleanDimension((dimensions as Data)?.[name], fallback); });
  identity.rulesetRevision = integerDimension(dimensions?.rulesetRevision);
  identity.balanceRevision = integerDimension(dimensions?.balanceRevision);
  IDENTITY_LOWER_FIELDS.forEach(([name, fallback]) => { identity[name] = cleanDimension((dimensions as Data)?.[name], fallback).toLowerCase(); });
  return identity as Dimensions;
}

function blankMetrics(): Metrics {
  return {
    started: 0,
    completed: 0,
    stalled: 0,
    botOnlyMatches: 0,
    competitiveCompleted: 0,
    durationSeconds: blankDuration(),
    reconnects: 0,
    afk: 0,
    bankruptcies: 0,
    comebacks: 0,
    features: {},
    events: {},
    market: { volatility: blankDuration(), liquidations: 0, marginPositions: 0, shortDefaults: 0, shortPositions: 0, optionExercises: 0, collateralizedOptions: 0, negativeCashPreventions: 0 },
    airportFlights: { count: 0, fareTotal: 0, byBasis: { default: 0, arrival: 0, departure: 0 } },
    achievements: {},
    competitiveAchievements: {},
    outcomes: {},
    rewardClaims: 0,
    competitiveRewardClaims: 0,
    bots: {}
  };
}

function blankDimension(dimensions: Partial<Dimensions>): Dimension {
  return { ...blankIdentity(dimensions), ...blankMetrics() };
}

function addDuration(target: Duration, value: unknown) {
  const seconds = Math.max(0, Math.min(86400, finite(value, NaN)));
  if (!Number.isFinite(seconds)) return;
  target.count += 1;
  target.sum = boundedNumber(target.sum + seconds);
  if (target.values.length < DURATION_SAMPLE_LIMIT) {
    target.values.push(seconds);
    return;
  }
  // Reservoir sampling (algorithm R): once the sample is full, the n-th value replaces a random slot with
  // probability limit / n, so `values` stays a uniform sample of every duration seen, not just the first ones.
  const slot = Math.floor(Math.random() * target.count);
  if (slot < DURATION_SAMPLE_LIMIT) target.values[slot] = seconds;
}

// Takes `count` values spread evenly through a list. The lists it is used on are uniform random samples, so an
// evenly spaced subset is a uniform sample of them too.
function takeEvenly<T>(values: T[], count: number) {
  if (count >= values.length) return values.slice();
  if (count <= 0) return [];
  return Array.from({ length: count }, (_, index) => values[Math.floor((index * values.length) / count)]);
}

function featureKey(data: Data) {
  return cleanDimension(data.feature || data.featureId || data.actionId, '');
}

function featureCounters(data: Data) {
  return {
    eligible: data.eligible !== false ? Math.max(1, integerDimension(data.eligibleCount, 1)) : 0,
    used: data.used === true || data.adopted === true || data.legalAction === true ? Math.max(1, integerDimension(data.usedCount, 1)) : 0,
    observations: Math.max(1, integerDimension(data.observations, 1))
  };
}

function incrementFeature(target: Dimension, data: Data, limits: Limits) {
  const feature = featureKey(data);
  if (!feature) return;
  const known = Object.hasOwn(target.features, feature);
  if (!known && Object.keys(target.features).length >= limits.features) return;
  const entry = known ? target.features[feature] : { eligible: 0, used: 0, observations: 0 };
  const counters = featureCounters(data);
  entry.eligible += counters.eligible;
  entry.used += counters.used;
  entry.observations += counters.observations;
  target.features[feature] = entry;
}

function budgetedIncrement(map: Counters, key: string, max: number, count = 1) {
  const known = Object.hasOwn(map, key);
  if (!known && Object.keys(map).length >= max) return;
  map[key] = (known ? map[key] : 0) + count;
}

function blankEventEntry(): RollupEvent {
  return { eligible: 0, warnings: 0, active: 0, choices: 0, voters: 0, recovered: 0, durationSeconds: blankDuration(), combinations: {} };
}

const EVENT_KIND_COUNTERS: Readonly<Record<string, (entry: RollupEvent, data: Data) => void>> = Object.freeze({
  'event-eligible': (entry, data) => { entry.eligible += Math.max(1, integerDimension(data.eligibleCount, 1)); },
  'event-triggered': (entry, data) => {
    entry.active += 1;
    if (data.warning === true) entry.warnings += 1;
    addDuration(entry.durationSeconds, data.durationRounds ?? data.durationSeconds);
  },
  'event-choice': (entry, data) => {
    entry.choices += 1;
    entry.voters += Math.max(0, integerDimension(data.turnout ?? data.voters));
  },
  'event-recovered': (entry, data) => { entry.recovered += Math.max(1, integerDimension(data.recoveredCount, 1)); }
});

function applyEventCombination(entry: RollupEvent, data: Data, limits: Limits) {
  const combination = cleanDimension(data.combination, '');
  if (!combination) return;
  if (Object.hasOwn(entry.combinations, combination)) { entry.combinations[combination] += 1; return; }
  budgetedIncrement(entry.combinations, combination, limits.combinations);
}

function incrementEvent({ target, event, data, dimensions, limits }: EventContext) {
  const id = cleanDimension(dimensions.eventId || data.eventId, 'unknown-event');
  const known = Object.hasOwn(target.events, id);
  if (!known && Object.keys(target.events).length >= limits.events) return;
  const entry = known ? target.events[id] : blankEventEntry();
  const counter = EVENT_KIND_COUNTERS[event.kind!];
  if (counter) counter(entry, data);
  applyEventCombination(entry, data, limits);
  target.events[id] = entry;
}

function botIdentity(data: Data, dimensions: Dimensions) {
  const mode = cleanDimension(data.botMode || dimensions.botMode, data.botOnly ? 'ai' : 'human').toLowerCase();
  const provider = cleanDimension(data.provider || dimensions.provider, 'deterministic').toLowerCase();
  return { mode, provider, key: `${mode}|${provider}` };
}

function applyBotMatches(entry: Bot, data: Data) {
  if (data.match === true || data.matchCount !== undefined) entry.matches += Math.max(1, integerDimension(data.matchCount, 1));
}

function applyBotResults(entry: Bot, data: Data) {
  if (data.completed === true) entry.completed += 1;
  if (data.win === true) entry.wins += 1;
  if (data.fallback === true) entry.fallback += 1;
}

function applyBotDecisions(entry: Bot, data: Data) {
  entry.decisions += Math.max(0, integerDimension(data.decisions ?? data.actionCount));
}

function applyBotPlacement(entry: Bot, data: Data) {
  const placement = finite(data.placement, NaN);
  if (!Number.isFinite(placement)) return;
  if (entry.placements.length >= 2048) return;
  entry.placements.push(Math.max(1, Math.floor(placement)));
}

function applyBotAction(entry: Bot, data: Data, dimensions: Dimensions, limits: Limits) {
  const action = cleanDimension(data.actionId || dimensions.actionId, '');
  if (!action) return;
  budgetedIncrement(entry.actions, action, limits.actions);
}

function incrementBot({ target, data, dimensions, limits }: EventContext) {
  const identity = botIdentity(data, dimensions);
  const entry = target.bots[identity.key] || { botMode: identity.mode, provider: identity.provider, matches: 0, completed: 0, wins: 0, decisions: 0, fallback: 0, placements: [], actions: {} };
  applyBotMatches(entry, data);
  applyBotResults(entry, data);
  applyBotDecisions(entry, data);
  applyBotPlacement(entry, data);
  applyBotAction(entry, data, dimensions, limits);
  target.bots[identity.key] = entry;
}

function applyOutcome(target: Dimension, data: Data, limits: Limits, count: number) {
  const outcome = cleanDimension(data.outcome || data.outcomeBucket, '');
  if (outcome) budgetedIncrement(target.outcomes, outcome, limits.outcomes, count);
}

function applyMatchStart({ target, count }: EventContext) {
  target.started += count;
}

function applyMatchStalled({ target, count }: EventContext) {
  target.stalled += count;
}

function applyMatchComplete({ target, data, limits, count }: EventContext) {
  target.completed += count;
  if (data.startedMatches !== undefined) target.started = Math.max(target.started, integerDimension(data.startedMatches));
  target.competitiveCompleted += data.botOnly === true ? 0 : count;
  if (data.botOnly === true) target.botOnlyMatches += count;
  addDuration(target.durationSeconds, data.durationSeconds ?? data.duration);
  incrementFeature(target, data, limits);
  applyOutcome(target, data, limits, count);
}

function applyGovernedEvent(ctx: EventContext) {
  incrementEvent(ctx);
}

function applyMarketVolatility({ target, data }: EventContext) {
  addDuration(target.market.volatility, data.volatility ?? data.return ?? data.value);
  target.market.negativeCashPreventions += Math.max(0, integerDimension(data.negativeCashPreventions));
}

function applyMarketLiquidation({ target, data }: EventContext) {
  target.market.liquidations += Math.max(1, integerDimension(data.count ?? data.actionCount, 1));
  target.market.marginPositions += Math.max(0, integerDimension(data.marginPositions ?? data.marginOpenPositions));
}

function applyAirportFlight({ target, data }: EventContext) {
  target.airportFlights.count = boundedNumber(target.airportFlights.count + 1);
  target.airportFlights.fareTotal = boundedNumber(target.airportFlights.fareTotal + Math.max(0, finite(data.fare)));
  if (Object.hasOwn(target.airportFlights.byBasis, data.basis as string)) {
    target.airportFlights.byBasis[data.basis as string] = boundedNumber(target.airportFlights.byBasis[data.basis as string] + 1);
  }
}

function applyAchievementUnlocked({ target, data, limits, count }: EventContext) {
  const rarity = cleanDimension(data.rarity, 'UNKNOWN').toUpperCase();
  budgetedIncrement(target.achievements, rarity, limits.achievements, count);
  if (data.botOnly !== true) budgetedIncrement(target.competitiveAchievements, rarity, limits.achievements, count);
}

function applyRewardClaimed({ target, data, count }: EventContext) {
  target.rewardClaims += count;
  if (data.botOnly !== true) target.competitiveRewardClaims += count;
}

function applyBankruptcy({ target, count }: EventContext) {
  target.bankruptcies += count;
}

function applyComeback({ target, count }: EventContext) {
  target.comebacks += count;
}

function applyBotOutcome(ctx: EventContext) {
  incrementBot(ctx);
}

const EVENT_KIND_HANDLERS: Readonly<Record<string, (ctx: EventContext) => void>> = Object.freeze({
  'match-start': applyMatchStart,
  'match-stalled': applyMatchStalled,
  'match-complete': applyMatchComplete,
  'event-eligible': applyGovernedEvent,
  'event-triggered': applyGovernedEvent,
  'event-choice': applyGovernedEvent,
  'event-recovered': applyGovernedEvent,
  'airport-flight': applyAirportFlight,
  'market-volatility': applyMarketVolatility,
  'market-liquidation': applyMarketLiquidation,
  'achievement-unlocked': applyAchievementUnlocked,
  'reward-claimed': applyRewardClaimed,
  'bankruptcy': applyBankruptcy,
  'comeback': applyComeback,
  'bot-outcome': applyBotOutcome
});

function applyActivityCounters(target: Dimension, data: Data) {
  target.reconnects += Math.max(0, integerDimension(data.reconnects ?? data.reconnectCount));
  target.afk += Math.max(0, integerDimension(data.afk ?? data.afkCount));
}

function applyStandaloneFeature({ target, event, data, limits }: Pick<EventContext, 'target' | 'event' | 'data' | 'limits'>) {
  if (event.kind === 'match-complete') return;
  if (data.feature || data.featureId) incrementFeature(target, data, limits);
}

function applyEvent(target: Dimension, event: EventInput, dimensions: Dimensions, limits: Limits) {
  const data = (cleanData(event.data) || {}) as Data;
  const handler = EVENT_KIND_HANDLERS[event.kind!];
  if (handler) handler({ target, event, data, dimensions, limits, count: Math.max(1, integerDimension(data.count, 1)) });
  applyActivityCounters(target, data);
  applyStandaloneFeature({ target, event, data, limits });
}

function blankRollup(): Rollup {
  return { schemaVersion: ROLLUP_SCHEMA_VERSION, buckets: {} };
}

function isPlainRecord(value: unknown): value is Data {
  if (!value) return false;
  if (typeof value !== 'object') return false;
  return !Array.isArray(value);
}

function isRollupBuckets(value: Data): value is Data & { buckets: Data } {
  if (Number(value.schemaVersion) !== ROLLUP_SCHEMA_VERSION) return false;
  return isPlainRecord(value.buckets);
}

function isRollupFile(value: unknown): value is Data & { buckets: Data } {
  return isPlainRecord(value) && isRollupBuckets(value);
}

function ensureAirportFlightShape(dimension: Data) {
  const stored = isPlainRecord(dimension.airportFlights) ? dimension.airportFlights : {};
  const byBasis = isPlainRecord(stored.byBasis) ? stored.byBasis : {};
  dimension.airportFlights = {
    count: Math.max(0, boundedNumber(stored.count)),
    fareTotal: Math.max(0, boundedNumber(stored.fareTotal)),
    byBasis: Object.fromEntries(['default', 'arrival', 'departure'].map(basis => [basis, Math.max(0, boundedNumber(byBasis[basis]))])),
  };
}
function ensureShape(value: unknown): Rollup {
  if (!isRollupFile(value)) return blankRollup();
  // A hand-damaged or partly written bucket must not break every later query.
  Object.keys(value.buckets).forEach((key) => {
    const bucket = value.buckets[key];
    if (!isPlainRecord(bucket)) { delete value.buckets[key]; return; }
    if (!isPlainRecord(bucket.dimensions)) bucket.dimensions = {};
    if (!isPlainRecord(bucket.actorRollups)) bucket.actorRollups = {};
    // A dimension or actor row that is not an object is damaged data: it is
    // dropped here instead of throwing in every later query.
    const dimensions = bucket.dimensions as Data;
    const actors = bucket.actorRollups as Data;
    Object.keys(dimensions).forEach((dimensionKey) => { if (!isPlainRecord(dimensions[dimensionKey])) delete dimensions[dimensionKey]; });
    Object.keys(actors).forEach((actorKey) => { if (!isPlainRecord(actors[actorKey])) delete actors[actorKey]; });
    Object.values(dimensions).forEach(dimension => { if (isPlainRecord(dimension)) ensureAirportFlightShape(dimension); });
  });
  // Existing v1 recovery accepts partially populated rows; collection retains the same structural checks.
  return value as unknown as Rollup;
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

function mergeNumeric(target: Data, source: Data | undefined, key: string) {
  if (Number.isFinite(Number(source?.[key]))) target[key] = boundedNumber(Number(target?.[key]) + Number(source?.[key]));
}

function mergeDuration(target: Duration, source: Duration | undefined) {
  if (!source || typeof source !== 'object') return;
  const targetCount = Math.max(0, Number(target?.count) || 0);
  mergeNumeric(target, source, 'count');
  mergeNumeric(target, source, 'sum');
  if (!Array.isArray(source.values)) return;
  const incoming = source.values.filter(value => Number.isFinite(Number(value)));
  const existing = Array.isArray(target.values) ? target.values : [];
  if (existing.length + incoming.length <= DURATION_SAMPLE_LIMIT) {
    target.values = [...existing, ...incoming];
    return;
  }
  // Both sides are samples of their own counts: keep each side in proportion to the durations it stands for,
  // so a long window is not summarised by its first hours only.
  const sourceCount = Math.max(incoming.length, Number(source.count) || 0);
  const share = targetCount + sourceCount > 0 ? targetCount / (targetCount + sourceCount) : 0.5;
  const fromTarget = Math.min(existing.length, Math.max(0, Math.round(DURATION_SAMPLE_LIMIT * share)));
  const fromSource = Math.min(incoming.length, DURATION_SAMPLE_LIMIT - fromTarget);
  target.values = [...takeEvenly(existing, fromTarget), ...takeEvenly(incoming, fromSource)];
}

const MERGE_NUMERIC_KEYS = [
  'started', 'completed', 'stalled', 'botOnlyMatches', 'competitiveCompleted', 'reconnects',
  'afk', 'bankruptcies', 'comebacks', 'rewardClaims', 'competitiveRewardClaims'
];

const MARKET_NUMERIC_KEYS = [
  'liquidations', 'marginPositions', 'shortDefaults', 'shortPositions', 'optionExercises',
  'collateralizedOptions', 'negativeCashPreventions'
];

const FEATURE_NUMERIC_KEYS = ['eligible', 'used', 'observations'];
const EVENT_NUMERIC_KEYS = ['eligible', 'warnings', 'active', 'choices', 'voters', 'recovered'];
const BOT_NUMERIC_KEYS = ['matches', 'completed', 'wins', 'decisions', 'fallback'];

function mergeCounters(target: Data, source: Data | undefined, keys: string[]) {
  keys.forEach(key => mergeNumeric(target, source, key));
}

function mergeCountMap(target: Counters, source: Counters | undefined) {
  Object.entries(source || {}).forEach(([key, count]) => {
    if (key === '__proto__') return;
    target[key] = boundedNumber((Object.hasOwn(target, key) ? finite(target[key]) : 0) + finite(count));
  });
}

function mergeFeatureEntries(target: Record<string, Feature>, source: Record<string, Feature> | undefined) {
  Object.entries(source || {}).forEach(([key, item]) => {
    if (key === '__proto__') return;
    const entry = Object.hasOwn(target, key) ? target[key] : { eligible: 0, used: 0, observations: 0 };
    mergeCounters(entry, item, FEATURE_NUMERIC_KEYS);
    target[key] = entry;
  });
}

function mergeEventEntries(target: Record<string, RollupEvent>, source: Record<string, RollupEvent> | undefined) {
  Object.entries(source || {}).forEach(([key, item]) => {
    if (key === '__proto__') return;
    const entry = Object.hasOwn(target, key) ? target[key] : { eligible: 0, warnings: 0, active: 0, choices: 0, voters: 0, recovered: 0, durationSeconds: blankDuration(), combinations: {} };
    mergeCounters(entry, item, EVENT_NUMERIC_KEYS);
    mergeDuration(entry.durationSeconds, item.durationSeconds);
    mergeCountMap(entry.combinations, item.combinations);
    target[key] = entry;
  });
}

function mergeBotEntries(target: Record<string, Bot>, source: Record<string, Bot> | undefined) {
  Object.entries(source || {}).forEach(([key, item]) => {
    if (key === '__proto__') return;
    const entry = Object.hasOwn(target, key) ? target[key] : { ...item, matches: 0, completed: 0, wins: 0, decisions: 0, fallback: 0, placements: [], actions: {} };
    mergeCounters(entry, item, BOT_NUMERIC_KEYS);
    entry.placements = [...(entry.placements || []), ...(item.placements || [])].slice(0, 2048);
    mergeCountMap(entry.actions, item.actions);
    target[key] = entry;
  });
}

function mergeRecord(target: Dimension, source: Dimension) {
  mergeCounters(target, source, MERGE_NUMERIC_KEYS);
  mergeDuration(target.durationSeconds, source.durationSeconds);
  mergeDuration(target.market.volatility, source.market?.volatility);
  mergeCounters(target.market, source.market, MARKET_NUMERIC_KEYS);
  mergeCounters(target.airportFlights, source.airportFlights, ['count', 'fareTotal']);
  ['default', 'arrival', 'departure'].forEach(basis => mergeNumeric(target.airportFlights.byBasis, source.airportFlights?.byBasis, basis));
  mergeFeatureEntries(target.features, source.features);
  mergeEventEntries(target.events, source.events);
  mergeCountMap(target.achievements, source.achievements);
  mergeCountMap(target.competitiveAchievements, source.competitiveAchievements);
  mergeCountMap(target.outcomes, source.outcomes);
  mergeBotEntries(target.bots, source.bots);
}

const RANGE_DURATIONS = Object.freeze({ hour: 3600000, day: 86400000, week: 7 * 86400000, month: 30 * 86400000 });

const ACTOR_SCOPE_DIMENSIONS = Object.freeze([
  'boardVariant', 'rulesetPreset', 'marketComplexity', 'eventId', 'actionId', 'botMode', 'provider'
]);

function revisionFilterSet(value: unknown) {
  return value !== undefined && value !== null && value !== '';
}

function filterActive(value: unknown) {
  return revisionFilterSet(value) && value !== 'all';
}

function revisionFilterMatches(filters: Data, scope: Data, name: string) {
  return !revisionFilterSet(filters[name]) || integerDimension(filters[name]) === integerDimension(scope[name]);
}

function stringFilterMatches(filters: Data, scope: Data, name: string) {
  return !filterActive(filters[name]) || cleanDimension(filters[name]).toLowerCase() === cleanDimension(scope[name]).toLowerCase();
}

function dimensionMatches(filters: Data, dimension: unknown) {
  // A damaged entry is not a match; it must not break the whole query.
  if (!isPlainRecord(dimension)) return false;
  return ALLOWED_ANALYTICS_DIMENSIONS.every(name => {
    if (!filterActive(filters[name])) return true;
    const expected = name.endsWith('Revision') ? integerDimension(filters[name]) : cleanDimension(filters[name]).toLowerCase();
    const actual = name.endsWith('Revision') ? integerDimension(dimension[name]) : cleanDimension(dimension[name]).toLowerCase();
    return expected === actual;
  });
}

function actorMatches(filters: Data, scope: unknown) {
  if (!isPlainRecord(scope)) return false;
  if (filterActive(filters.seasonId) && String(filters.seasonId) !== String(scope.seasonId)) return false;
  if (!revisionFilterMatches(filters, scope, 'rulesetRevision')) return false;
  if (!revisionFilterMatches(filters, scope, 'balanceRevision')) return false;
  return ACTOR_SCOPE_DIMENSIONS.every(name => stringFilterMatches(filters, scope, name));
}

function isAllowedKind(event: unknown): event is EventInput {
  if (!event) return false;
  if (typeof event !== 'object') return false;
  if (Array.isArray(event)) return false;
  return ALLOWED_ROLLUP_KINDS.has(String((event as EventInput).kind));
}

function hasUnknownDimension(event: EventInput) {
  return Object.keys(event).some(key => !EVENT_KEYS.has(key));
}

function validateEventInput(event: unknown): {error: string; dimensions?: never} | {dimensions: Dimensions; error?: never} {
  if (!isAllowedKind(event)) return { error: 'Analytics event kind is not allowed.' };
  if (hasUnknownDimension(event)) return { error: 'Analytics event dimension is not allowed.' };
  const dimensions = dimensionsFor(event);
  if (!validDimensions(dimensions)) return { error: 'Analytics dimension value is not allowed.' };
  return { dimensions };
}

function hasDimensionSlot(bucket: Bucket, key: string, limit: number) {
  return Boolean(bucket.dimensions[key]) || Object.keys(bucket.dimensions).length < limit;
}

function hasActorSlot(bucket: Bucket, key: string, limit: number) {
  return Boolean(bucket.actorRollups[key]) || Object.keys(bucket.actorRollups).length < limit;
}

function actorScope(dimensions: Dimensions): Dimensions {
  return {
    seasonId: dimensions.seasonId,
    rulesetRevision: dimensions.rulesetRevision,
    balanceRevision: dimensions.balanceRevision,
    boardVariant: dimensions.boardVariant,
    rulesetPreset: dimensions.rulesetPreset,
    marketComplexity: dimensions.marketComplexity,
    eventId: dimensions.eventId,
    actionId: '',
    botMode: dimensions.botMode,
    provider: dimensions.provider
  };
}

function mergeActorRollups(actorRollups: ActorRows, key: string, actor: Actor) {
  if (!actorRollups[key]) {
    actorRollups[key] = clone(actor);
    return;
  }
  (['observations', 'completed', 'wins'] as const).forEach(counter => {
    actorRollups[key][counter] = boundedNumber(finite(actorRollups[key][counter]) + finite(actor[counter]));
  });
}

function bucketActivity(bucketKey: string, bucket: Bucket, filters: Data) {
  const point = { at: bucketKey, started: 0, completed: 0, stalled: 0 };
  Object.values(bucket.dimensions || {}).forEach((dimension) => {
    if (!dimensionMatches(filters, dimension)) return;
    point.started += Math.max(0, finite(dimension.started));
    point.completed += Math.max(0, finite(dimension.completed));
    point.stalled += Math.max(0, finite(dimension.stalled));
  });
  // A match that finished or stalled was started, even if its start row was lost.
  point.started = Math.max(point.started, point.completed + point.stalled);
  return point;
}

function collectBucket(outputDimensions: DimensionRows, actorRollups: ActorRows, bucket: Bucket, filters: Data) {
  Object.entries(bucket.dimensions || {}).forEach(([key, dimension]) => {
    if (!isPlainRecord(dimension)) return;
    if (!dimensionMatches(filters, dimension)) return;
    if (!outputDimensions[key]) outputDimensions[key] = blankDimension(dimension);
    mergeRecord(outputDimensions[key], dimension);
  });
  Object.entries(bucket.actorRollups || {}).forEach(([key, actor]) => {
    if (!isPlainRecord(actor)) return;
    if (!actorMatches(filters, actor.scope || {})) return;
    mergeActorRollups(actorRollups, key, actor);
  });
}

export function createAnalyticsRollupStore({ filePath = null, now = () => Date.now(), retentionDays = DEFAULT_RETENTION_DAYS, maxBuckets = DEFAULT_MAX_BUCKETS, maxDimensionsPerBucket = 256, maxActorsPerBucket = 512, maxFeaturesPerDimension = 128, maxEventsPerDimension = 128, maxCombinationsPerEvent = 64, maxOutcomesPerDimension = 64, maxAchievementsPerDimension = 64, maxBotActionsPerDimension = 128, persist = null, pseudonymizer = null }: RollupOptions = {}) {
  const retention = boundedLimit(retentionDays, DEFAULT_RETENTION_DAYS, 3650);
  const bucketLimit = boundedLimit(maxBuckets, DEFAULT_MAX_BUCKETS, 10000);
  const dimensionLimit = boundedLimit(maxDimensionsPerBucket, 256, 10000);
  const actorLimit = boundedLimit(maxActorsPerBucket, 512, 10000);
  const nestedLimits = {
    features: boundedLimit(maxFeaturesPerDimension, 128, 1000),
    events: boundedLimit(maxEventsPerDimension, 128, 1000),
    combinations: boundedLimit(maxCombinationsPerEvent, 64, 1000),
    outcomes: boundedLimit(maxOutcomesPerDimension, 64, 1000),
    achievements: boundedLimit(maxAchievementsPerDimension, 64, 1000),
    actions: boundedLimit(maxBotActionsPerDimension, 128, 1000)
  };
  let state: Rollup = { schemaVersion: ROLLUP_SCHEMA_VERSION, buckets: {} };
  let loaded = false;
  let pendingWrites = 0;
  let rejectedEvents = 0;
  let latestAt: string | null = null;
  let sequence = 0;
  let flushInFlight: Promise<FlushResult> | null = null;

  if (filePath) {
    // A file of another schema version is moved aside rather than silently
    // replaced by an empty rollup on the first flush.
    const loadedJson = loadJson(filePath, isRollupFile);
    if (loadedJson?.value) state = ensureShape(loadedJson.value);
  }
  const loadedBuckets = Object.keys(state.buckets);
  latestAt = loadedBuckets.sort((a, b) => bucketTime(b) - bucketTime(a))[0] || null;
  loaded = true;

  function recordActor(bucket: Bucket, actorKey: string, { pseudonymId, dimensions, event }: ActorContext) {
    const actor = bucket.actorRollups[actorKey] || { pseudonymId, pseudonymVersion: pseudonymizer?.version || null, observations: 0, completed: 0, wins: 0, scope: actorScope(dimensions) };
    actor.observations += 1;
    if (event.kind === 'match-complete') actor.completed += 1;
    if (event.data?.win === true) actor.wins += 1;
    bucket.actorRollups[actorKey] = actor;
  }

  function queryWindow(filters: Data) {
    const clock = parseDate(now())?.getTime() || Date.now();
    // 'season' is the retired name for the 30 day window.
    const rangeDuration = RANGE_DURATIONS[(filters.range === 'season' ? 'month' : filters.range) as keyof typeof RANGE_DURATIONS] ?? null;
    const from = parseDate(filters.from)?.getTime() ?? (rangeDuration ? clock - rangeDuration : -Infinity);
    const to = parseDate(filters.to)?.getTime() ?? clock;
    return { from, to };
  }

  function prune(options: {olderThan?: number; flush?: boolean} = {}) {
    const nowMs = parseDate(now())?.getTime() || Date.now();
    const cutoff = Number.isFinite(Number(options.olderThan)) ? Number(options.olderThan) : nowMs - retention * 86400000;
    let removed = 0;
    Object.keys(state.buckets).forEach(key => { if (bucketTime(key) < cutoff) { delete state.buckets[key]; removed += 1; } });
    const keys = Object.keys(state.buckets).sort((a, b) => bucketTime(a) - bucketTime(b));
    while (keys.length > bucketLimit) { delete state.buckets[keys.shift()!]; removed += 1; }
    if (removed) pendingWrites += 1;
    // A quiet prune has no record to piggyback on, so it is written out here
    // so it does not wait in memory for the next event.
    if (options.flush) {
      const written = flush();
      if (isThenable(written)) return written.then(() => removed);
    }
    return removed;
  }

  function pseudonymForAccount(accountId: string, scope: Partial<Dimensions>, cache: Map<string, unknown>) {
    const scopeKey = JSON.stringify(scope || {});
    if (!cache.has(scopeKey)) cache.set(scopeKey, pseudonymizer?.pseudonymize?.(accountId, scope || {}) || null);
    return cache.get(scopeKey);
  }

  function removeActorRollups(bucket: Bucket, accountId: string, pseudonymByScope: Map<string, unknown>) {
    let removed = 0;
    Object.entries(bucket.actorRollups || {}).forEach(([actorKey, actor]) => {
      const pseudonym = pseudonymForAccount(accountId, actor.scope, pseudonymByScope);
      if (!pseudonym || actor.pseudonymId !== pseudonym) return;
      delete bucket.actorRollups[actorKey];
      removed += 1;
    });
    return removed;
  }

  // Actor rows are keyed by the pseudonym of an account within its scope. The
  // pseudonym is re-derived per scope from the account id, so an erased account
  // leaves no actor row behind. The removal is flushed before this resolves.
  async function purgeAccount(accountId: string) {
    const pseudonymByScope = new Map<string, unknown>();
    let removed = 0;
    Object.values(state.buckets).forEach(bucket => { removed += removeActorRollups(bucket, accountId, pseudonymByScope); });
    if (removed) pendingWrites += 1;
    while (pendingWrites) await flush();
    return removed;
  }

  function existingBucket(bucketKey: string): Bucket {
    return state.buckets[bucketKey] || { dimensions: {}, actorRollups: {} };
  }

  function slotDenial(bucket: Bucket, key: string, pseudonymId: string) {
    if (!hasDimensionSlot(bucket, key, dimensionLimit)) return 'Analytics bucket dimension limit reached.';
    return null;
  }

  function commitEvent(bucket: Bucket, { dimensions, key, event, pseudonymId }: CommitEvent) {
    const aggregate = bucket.dimensions[key] || blankDimension({ ...dimensions, actionId: '' });
    applyEvent(aggregate, event, dimensions, nestedLimits);
    bucket.dimensions[key] = aggregate;
    // A full actor table only costs the actor row; the aggregate still counts.
    const actorKey = `${pseudonymId}|${key}`;
    if (pseudonymId && hasActorSlot(bucket, actorKey, actorLimit)) recordActor(bucket, actorKey, { pseudonymId, dimensions, event });
  }

  function rejectRecord(error: string) {
    rejectedEvents += 1;
    return { accepted: false, error };
  }

  function acceptableEventTimestamp(value: unknown) {
    // Invalid event times would either be pruned as 1970 or pin freshness far in the future.
    const eventMs = parseDate(value)?.getTime();
    const clockMs = parseDate(now())?.getTime() || Date.now();
    return Number.isFinite(eventMs) && eventMs! <= clockMs + MAX_FUTURE_SKEW_MS ? eventMs! : null;
  }

  function recordValidatedEvent(event: EventInput, dimensions: Dimensions, at: unknown, atMs: number) {
    const bucketKey = bucketFor(at);
    const bucket = existingBucket(bucketKey);
    const key = dimensionKey(dimensions);
    const pseudonymId = cleanDimension(pseudonymizer?.pseudonymize?.(event.accountId, dimensions), '');
    const denial = slotDenial(bucket, key, pseudonymId);
    if (denial) return rejectRecord(denial);
    commitEvent(bucket, { dimensions, key, event, pseudonymId });
    state.buckets[bucketKey] = bucket;
    if (!latestAt || atMs > (parseDate(latestAt)?.getTime() || 0)) latestAt = timestamp(now, at);
    prune();
    pendingWrites += 1;
    sequence += 1;
    return { accepted: true, bucketKey, sequence };
  }

  function record(event: EventInput = {}) {
    const validation = validateEventInput(event);
    if (validation.error) return rejectRecord(validation.error);
    const at = event.createdAt || now();
    const atMs = acceptableEventTimestamp(at);
    if (atMs === null) return rejectRecord('Analytics event time is not allowed.');
    return recordValidatedEvent(event, validation.dimensions!, at, atMs);
  }

  function query(filters: Data = {}) {
    prune();
    const outputDimensions: DimensionRows = {};
    const actorRollups: ActorRows = {};
    const { from, to } = queryWindow(filters);
    const series: ReturnType<typeof bucketActivity>[] = [];
    Object.entries(state.buckets).forEach(([bucketKey, bucket]) => {
      const time = bucketTime(bucketKey);
      // A bucket covers [time, time + 1h): it is in the window when any part is.
      if (time + BUCKET_MS <= from || time > to) return;
      collectBucket(outputDimensions, actorRollups, bucket, filters);
      const activity = bucketActivity(bucketKey, bucket, filters);
      if (activity.started > 0) series.push(activity);
    });
    series.sort((a, b) => bucketTime(a.at) - bucketTime(b.at));
    const generatedAt = timestamp(now);
    const status = health();
    return {
      schemaVersion: ROLLUP_SCHEMA_VERSION,
      generatedAt,
      sourceWindow: { from: from === -Infinity ? null : new Date(from).toISOString(), to: to === Infinity ? generatedAt : new Date(to).toISOString() },
      dimensions: outputDimensions,
      actorRollups,
      // One point per stored hour inside the window that saw a match: started,
      // completed and stalled matches passing the same dimension filters as the
      // totals. Hours with no matches have no bucket, so they are simply absent.
      series,
      quality: { loaded, fresh: status.fresh, empty: status.empty, lagSeconds: status.lagSeconds, queueDepth: pendingWrites, pendingWrites, rejectedEvents, latestAt, oldestAt: oldestBucketAt() }
    };
  }

  // Start of the oldest stored hour (not limited to the query window), so a
  // caller can tell whether the data reaches back far enough for a comparison.
  function oldestBucketAt() {
    const oldest = Object.keys(state.buckets).sort((a, b) => bucketTime(a) - bucketTime(b))[0];
    return oldest ? new Date(bucketTime(oldest)).toISOString() : null;
  }

  function health() {
    const latestMs = parseDate(latestAt)?.getTime() || 0;
    const nowMs = parseDate(now())?.getTime() || Date.now();
    const lagSeconds = latestMs ? Math.max(0, Math.floor((nowMs - latestMs) / 1000)) : 0;
    // `empty` is a store that holds no bucket at all (a fresh install, or no match
    // recorded yet). That is nothing to measure, which is not the same as `fresh:
    // false` on a store that has data but has gone quiet.
    const empty = Object.keys(state.buckets).length === 0;
    return { loaded, fresh: Boolean(latestMs) && lagSeconds <= 7200, empty, lagSeconds, pendingWrites, rejectedEvents };
  }

  function isThenable(value: unknown): value is PromiseLike<unknown> {
    if (!value) return false;
    return typeof (value as { then?: unknown }).then === 'function';
  }

  function writeSnapshot(snapshot: Rollup) {
    if (persist) return persist(snapshot);
    if (filePath) return writeJson(filePath, snapshot);
    return undefined;
  }

  function trackWrite(writeResult: unknown, flushedCount: number) {
    flushInFlight = Promise.resolve(writeResult).then(() => {
      pendingWrites = Math.max(0, pendingWrites - flushedCount);
      flushInFlight = null;
      return { flushed: true, pendingWrites };
    }, error => {
      flushInFlight = null;
      throw error;
    });
    return flushInFlight;
  }

  function settleWrite(writeResult: unknown, flushedCount: number) {
    if (isThenable(writeResult)) return trackWrite(writeResult, flushedCount);
    pendingWrites = Math.max(0, pendingWrites - flushedCount);
    return { flushed: true, pendingWrites };
  }

  function flush(): FlushResult | Promise<FlushResult> {
    if (flushInFlight) return flushInFlight;
    if (!pendingWrites) return { flushed: false, pendingWrites: 0 };
    const flushedCount = pendingWrites;
    const snapshot = clone({ ...state, generatedAt: timestamp(now) });
    let writeResult;
    try {
      writeResult = writeSnapshot(snapshot);
    } catch (error) {
      return Promise.reject(error);
    }
    return settleWrite(writeResult, flushedCount);
  }

  async function close() {
    while (pendingWrites) await flush();
  }

  return Object.freeze({ close, flush, health, prune, purgeAccount, query, record });
}

export { dimensionKey };

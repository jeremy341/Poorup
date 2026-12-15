// Bounded, privacy-safe balancing telemetry. It records event ids and coarse
// outcomes only; chat, hidden cards, private loan terms, and secrets are
// explicitly rejected at the boundary.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadJson, writeJson } from './storeIO.js';
import { ALLOWED_ANALYTICS_DIMENSIONS, ALLOWED_ROLLUP_KINDS, validateAnalyticsDimensions } from './analyticsRollupStore.js';
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.join(path.dirname(__filename), '..');
const DEFAULT_FILE = path.join(__dirname, 'data', 'telemetry.json');
const MAX_EVENTS = 5000;
const PRIVATE_KEYS = new Set(['chat', 'message', 'text', 'hiddencards', 'privateloanterms', 'opponentsecrets', 'password', 'sessiontoken', 'displayname', 'username', 'accountid', 'clientid', 'roomcode', 'rawpayload', 'rawevent', 'rawdata', 'account_id', 'display_name', 'room_code', 'client_id', 'session_token', 'hidden_cards', 'private_loan_terms', 'opponent_secrets', 'raw_payload', 'raw_event', 'raw_data']);
const ALLOWED_KINDS = new Set([...ALLOWED_ROLLUP_KINDS]);
const COMMON_PAYLOAD_KEYS = new Set(['count', 'botOnly', 'botMode', 'feature', 'featureId', 'eligible', 'eligibleCount', 'used', 'usedCount', 'adopted', 'legalAction', 'observations', 'reconnects', 'reconnectCount', 'afk', 'afkCount', 'durationSeconds', 'duration', 'started', 'startedMatches', 'stalledMatches', 'outcome', 'outcomeBucket', 'eventId', 'actionId', 'provider', 'seasonId', 'rulesetRevision', 'balanceRevision', 'boardVariant', 'marketComplexity', 'roundNumber']);
// Candidate and action lists carry stable ids (kebab-case, e.g. a global event id).
// Anything else, display names above all, is dropped from the list.
const ID_LIST_ITEM_RE = /^[a-z0-9]+(?:[-:_][a-z0-9]+)*$/;
const PAYLOAD_ALLOWLISTS = Object.freeze({
    'match-start': new Set([...COMMON_PAYLOAD_KEYS]),
    'match-stalled': new Set([...COMMON_PAYLOAD_KEYS, 'reasonCode']),
    // Player collections are not an analytics payload. Even a
    // primitive fallback can carry a name, so reject the key rather than trying
    // to sanitize an open-ended identity-bearing shape.
    'match-complete': new Set([...COMMON_PAYLOAD_KEYS, 'playerCount', 'roundCount']),
    'event-eligible': new Set([...COMMON_PAYLOAD_KEYS, 'source', 'chance', 'candidates', 'combination']),
    'event-triggered': new Set([...COMMON_PAYLOAD_KEYS, 'source', 'combination', 'durationRounds']),
    'event-choice': new Set([...COMMON_PAYLOAD_KEYS, 'turnout', 'voters', 'resolvedChoice']),
    'event-recovered': new Set([...COMMON_PAYLOAD_KEYS, 'title', 'recoveredCount', 'combination']),
    'airport-flight': new Set(['fare', 'basis', 'roundNumber']),
    'market-volatility': new Set([...COMMON_PAYLOAD_KEYS, 'marketRows', 'marketTrades', 'complexity', 'action', 'amount', 'instrumentId', 'quantity', 'value', 'return', 'volatility', 'negativeCashPreventions', 'roundNumber']),
    'market-liquidation': new Set([...COMMON_PAYLOAD_KEYS, 'actionCount', 'actions', 'marginPositions', 'marginOpenPositions', 'negativeCashPreventions']),
    'achievement-unlocked': new Set([...COMMON_PAYLOAD_KEYS, 'rarity', 'achievementId']),
    'reward-claimed': new Set([...COMMON_PAYLOAD_KEYS, 'rewardId', 'created', 'cosmeticId', 'source']),
    'bot-outcome': new Set([...COMMON_PAYLOAD_KEYS, 'fallback', 'success', 'phase', 'decisions', 'actionCount', 'placement', 'win', 'match', 'matchCount', 'completed']),
    bankruptcy: new Set([...COMMON_PAYLOAD_KEYS]),
    comeback: new Set([...COMMON_PAYLOAD_KEYS])
});
function isDeferred(value) {
    return Boolean(value && typeof value.then === 'function');
}
function safePrimitive(value) {
    if (value === null)
        return value;
    switch (typeof value) {
        case 'boolean':
        case 'number':
        case 'string':
            return value;
        default:
            break;
    }
    return undefined;
}
function sanitize(value, depth = 0) {
    if (depth > 3)
        return undefined;
    const primitive = safePrimitive(value);
    if (primitive !== undefined)
        return primitive;
    if (Array.isArray(value))
        return value.slice(0, 32).map(item => sanitize(item, depth + 1)).filter((item) => item !== undefined);
    if (!value || typeof value !== 'object')
        return undefined;
    const result = {};
    Object.entries(value).slice(0, 40).forEach(([key, item]) => {
        if (PRIVATE_KEYS.has(key) || PRIVATE_KEYS.has(String(key).toLowerCase()))
            return;
        const clean = sanitize(item, depth + 1);
        if (clean !== undefined)
            result[String(key).slice(0, 60)] = clean;
    });
    return result;
}
function telemetryDimensions(versions, payload) {
    const dimensions = {};
    ALLOWED_ANALYTICS_DIMENSIONS.filter(name => !['seasonId', 'rulesetRevision', 'balanceRevision', 'boardVariant', 'eventId'].includes(name)).forEach(name => {
        const value = versions[name] ?? payload?.[name];
        if (value === undefined || value === null || value === '')
            return;
        dimensions[name] = typeof value === 'number' ? Math.max(0, Math.floor(Number(value) || 0)) : String(value).trim().slice(0, 80);
    });
    return dimensions;
}
function eventDimensions(versions, data) {
    const dimensions = { ...(versions || {}) };
    ALLOWED_ANALYTICS_DIMENSIONS.forEach(name => { if (dimensions[name] === undefined && data[name] !== undefined)
        dimensions[name] = data[name]; });
    return dimensions;
}
function telemetryEntry(eventKind, payload, versions) {
    const entry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
        kind: eventKind,
        createdAt: new Date().toISOString(),
        seasonId: String(versions.seasonId || 'unseasoned').slice(0, 80),
        rulesetRevision: Math.max(0, Math.floor(Number(versions.rulesetRevision) || 0)),
        balanceRevision: Math.max(0, Math.floor(Number(versions.balanceRevision) || 0)),
        boardVariant: String(versions.boardVariant || 'standard-40').slice(0, 40),
        eventId: versions.eventId ? String(versions.eventId).slice(0, 80) : null,
        data: (sanitize(payload) || {})
    };
    Object.assign(entry, telemetryDimensions(versions, payload));
    return entry;
}
function rejectsAirportFlightPayload(payload) {
    return !Number.isSafeInteger(payload.fare)
        || payload.fare < 0
        || !['default', 'arrival', 'departure'].includes(payload.basis);
}
function isTelemetryListId(item) {
    if (typeof item === 'number')
        return Number.isFinite(item);
    return typeof item === 'string' && item.length <= 80 && ID_LIST_ITEM_RE.test(item);
}
function writeTelemetryIdList(clean, key, value) {
    if (value.some(item => item && typeof item === 'object'))
        return false;
    // Display-name arrays are identity; keep only numbers and id-shaped strings,
    // and refuse the event when nothing of either kind remains.
    const ids = value.filter(isTelemetryListId).slice(0, 100);
    if (!ids.length)
        return false;
    const safe = sanitize(ids);
    if (safe !== undefined)
        clean[key] = safe;
    return true;
}
function writeTelemetryField(clean, key, value) {
    if ((key === 'candidates' || key === 'actions') && Array.isArray(value)) {
        return writeTelemetryIdList(clean, key, value);
    }
    const safe = sanitize(value);
    if (safe !== undefined)
        clean[key] = key === 'roundNumber' ? Math.max(0, Math.min(1_000_000, Math.floor(Number(safe) || 0))) : safe;
    return true;
}
function telemetryFieldPolicy(allowed, key, airportFlight) {
    if (PRIVATE_KEYS.has(String(key).toLowerCase()))
        return airportFlight ? 'reject' : 'omit';
    if (!allowed.has(key) || key === 'players')
        return 'reject';
    return 'keep';
}
function sanitizePayloadForKind(eventKind, input = {}) {
    if (!input || typeof input !== 'object' || Array.isArray(input))
        return { valid: false, data: {} };
    const payload = input;
    const allowed = PAYLOAD_ALLOWLISTS[eventKind] || COMMON_PAYLOAD_KEYS;
    const airportFlight = eventKind === 'airport-flight';
    if (airportFlight && rejectsAirportFlightPayload(payload))
        return { valid: false, data: {} };
    const clean = {};
    for (const [key, value] of Object.entries(payload)) {
        const policy = telemetryFieldPolicy(allowed, key, airportFlight);
        if (policy === 'omit')
            continue;
        if (policy === 'reject')
            return { valid: false, data: {} };
        if (!writeTelemetryField(clean, key, value))
            return { valid: false, data: {} };
    }
    return { valid: true, data: clean };
}
function copyLoadedAnalyticsDimensions(entry, clean) {
    ALLOWED_ANALYTICS_DIMENSIONS.filter(name => !['seasonId', 'rulesetRevision', 'balanceRevision', 'boardVariant', 'eventId'].includes(name)).forEach(name => {
        if (entry[name] !== undefined && entry[name] !== null && entry[name] !== '')
            clean[name] = String(entry[name]).slice(0, 80);
    });
}
function loadedEventMetadata(entry) {
    return {
        kind: entry.kind,
        createdAt: typeof entry.createdAt === 'string' ? entry.createdAt.slice(0, 40) : new Date(0).toISOString(),
        seasonId: String(entry.seasonId || 'unseasoned').slice(0, 80),
        rulesetRevision: Math.max(0, Math.floor(Number(entry.rulesetRevision) || 0)),
        balanceRevision: Math.max(0, Math.floor(Number(entry.balanceRevision) || 0)),
        boardVariant: String(entry.boardVariant || 'standard-40').slice(0, 40),
        eventId: entry.eventId ? String(entry.eventId).slice(0, 80) : null,
    };
}
function sanitizeLoadedEntry(input) {
    if (!input || typeof input !== 'object')
        return null;
    const entry = input;
    if (!ALLOWED_KINDS.has(entry.kind))
        return null;
    const payload = sanitizePayloadForKind(entry.kind, entry.data || {});
    if (!payload.valid)
        return null;
    const clean = { ...loadedEventMetadata(entry), data: payload.data };
    copyLoadedAnalyticsDimensions(entry, clean);
    return clean;
}
function trimTelemetry(events) {
    if (events.length > MAX_EVENTS)
        events.splice(0, events.length - MAX_EVENTS);
}
// A match end records ~200 bot-outcome events in one loop and every persist rewrites the
// whole log plus the rollup, so the size trigger sits above that burst; the flush timer
// still bounds how long an event stays unwritten.
const DEFAULT_MAX_PENDING = 1000;
export class TelemetryStore {
    constructor(filePath = DEFAULT_FILE, { rollupStore = null, onRollup = null, persist = null, maxPending = DEFAULT_MAX_PENDING, flushIntervalMs = 1000 } = {}) {
        this.filePath = filePath;
        this.rollupStore = rollupStore;
        this.onRollup = onRollup;
        this.persistWriter = typeof persist === 'function' ? persist : null;
        this.maxPending = Math.max(1, Math.min(MAX_EVENTS, Math.floor(Number(maxPending) || DEFAULT_MAX_PENDING)));
        this.pendingQueueLimit = Math.max(this.maxPending, Math.min(MAX_EVENTS, this.maxPending * 4));
        this.flushIntervalMs = Math.max(0, Math.min(60000, Math.floor(Number(flushIntervalMs) || 1000)));
        this.pendingEvents = [];
        this.persistenceDirty = false;
        this.persistenceRevision = 0;
        this.flushTimer = null;
        this.persistInFlight = null;
        this.closing = false;
        this.events = [];
        this.load();
    }
    load() {
        const { value } = loadJson(this.filePath, loaded => Array.isArray(loaded));
        if (Array.isArray(value))
            this.events = value.slice(-MAX_EVENTS).map(sanitizeLoadedEntry).filter((entry) => entry !== null);
    }
    persist() {
        if (!this.pendingEvents.length && !this.persistenceDirty)
            return this.flushRollup();
        if (this.persistInFlight)
            return this.persistInFlight;
        return this.persistBatch();
    }
    persistBatch() {
        const pendingBatch = this.pendingEvents.slice();
        const snapshot = this.events.slice(-MAX_EVENTS);
        const revision = this.persistenceRevision;
        let result;
        try {
            result = this.persistWriter ? this.persistWriter(snapshot) : writeJson(this.filePath, snapshot);
        }
        catch (error) {
            this.boundPendingEvents();
            throw error;
        }
        if (isDeferred(result))
            return this.trackDeferredWrite(result, pendingBatch, revision);
        return this.completePersistence(pendingBatch, revision);
    }
    trackDeferredWrite(result, pendingBatch, revision) {
        this.persistInFlight = Promise.resolve(result).then(() => this.completePersistence(pendingBatch, revision))
            .finally(() => { this.persistInFlight = null; if (this.pendingEvents.length || this.persistenceDirty)
            this.scheduleFlush(); });
        return this.persistInFlight;
    }
    completePersistence(pendingBatch, revision) {
        this.removePendingBatch(pendingBatch);
        if (this.persistenceRevision === revision)
            this.persistenceDirty = false;
        return this.flushRollup();
    }
    removePendingBatch(batch) {
        const ids = new Set(batch.map(entry => entry.id));
        this.pendingEvents = this.pendingEvents.filter(entry => !ids.has(entry.id));
    }
    // Age-based retention for the raw event log (the 5000-event cap bounds
    // size; this bounds age). Returns the removed count.
    prune(olderThan = 0) {
        const cutoff = Number(olderThan) || 0;
        const before = this.events.length;
        this.events = this.events.filter(entry => {
            const at = Date.parse(entry?.createdAt);
            return !Number.isFinite(at) || at >= cutoff;
        });
        const removed = before - this.events.length;
        if (removed > 0) {
            this.persistenceDirty = true;
            this.persistenceRevision += 1;
        }
        if (this.persistenceDirty) {
            try {
                const result = this.flush();
                if (isDeferred(result)) {
                    return result.then(() => removed, error => { this.scheduleFlush(); throw error; });
                }
            }
            catch (error) {
                this.scheduleFlush();
                throw error;
            }
        }
        return removed;
    }
    boundPendingEvents() {
        if (this.pendingEvents.length > this.pendingQueueLimit)
            this.pendingEvents.splice(0, this.pendingEvents.length - this.pendingQueueLimit);
    }
    flushRollup() {
        if (!this.rollupStore?.flush)
            return null;
        try {
            const result = this.rollupStore.flush();
            if (isDeferred(result))
                return result.catch(error => { this.scheduleFlush(); throw error; });
            return result;
        }
        catch (error) {
            this.scheduleFlush();
            throw error;
        }
    }
    record(kind, payload = {}, versions = {}) {
        const eventKind = String(kind || '').trim().slice(0, 40);
        if (!ALLOWED_KINDS.has(eventKind))
            return { success: false, recorded: false, error: 'Telemetry kind is not allowed.' };
        const payloadResult = sanitizePayloadForKind(eventKind, payload);
        if (!payloadResult.valid)
            return { success: false, recorded: false, error: 'Telemetry payload key is not allowed.' };
        const dimensions = eventDimensions(versions, payloadResult.data);
        if (!validateAnalyticsDimensions(dimensions))
            return { success: false, recorded: false, error: 'Telemetry version is not allowed.' };
        const entry = telemetryEntry(eventKind, payloadResult.data, dimensions);
        this.events.push(entry);
        trimTelemetry(this.events);
        this.recordRollup(entry);
        this.enqueueEvent(entry);
        return { success: true, recorded: true, event: { ...entry } };
    }
    recordRollup(entry) {
        try {
            const rollup = this.rollupStore?.record(entry) || null;
            this.onRollup?.(entry, rollup);
        }
        catch {
            // Analytics persistence is a shadow path. A rollup outage must not
            // reject an otherwise valid telemetry event or affect game state.
        }
    }
    enqueueEvent(entry) {
        this.pendingEvents.push(entry);
        this.boundPendingEvents();
        if (this.pendingEvents.length >= this.maxPending) {
            try {
                const result = this.persist();
                result?.catch?.(() => this.scheduleFlush());
            }
            catch {
                this.scheduleFlush();
            }
        }
        else
            this.scheduleFlush();
    }
    scheduleFlush() {
        if (this.closing || this.flushTimer || !this.flushIntervalMs)
            return;
        this.flushTimer = setTimeout(() => { this.flushTimer = null; try {
            const result = this.persist();
            result?.catch?.(() => this.scheduleFlush());
        }
        catch {
            this.scheduleFlush();
        } }, this.flushIntervalMs);
        this.flushTimer.unref?.();
    }
    hasPendingWrites() {
        return this.pendingEvents.length > 0 || this.persistenceDirty;
    }
    afterFlush() {
        return this.hasPendingWrites() ? this.flush() : { flushed: true, pending: 0 };
    }
    flush() {
        if (this.persistInFlight)
            return this.persistInFlight.then(() => this.afterFlush());
        const result = this.persist();
        if (isDeferred(result))
            return result.then(() => this.afterFlush());
        return { flushed: true, pending: this.pendingEvents.length };
    }
    cancelScheduledFlush() {
        if (this.flushTimer)
            clearTimeout(this.flushTimer);
        this.flushTimer = null;
    }
    closeRollup() {
        this.cancelScheduledFlush();
        try {
            return this.rollupStore?.close?.();
        }
        catch {
            return null;
        }
    }
    // Bound retries during shutdown even if the persistence layer stays dirty.
    drainOnClose(attempts) {
        if (attempts > 3)
            return this.closeRollup();
        let result;
        try {
            result = this.flush();
        }
        catch {
            return this.closeRollup();
        }
        const finish = () => this.hasPendingWrites() ? this.drainOnClose(attempts + 1) : this.closeRollup();
        if (isDeferred(result))
            return result.then(finish, () => this.closeRollup());
        return finish();
    }
    close() {
        this.closing = true;
        this.cancelScheduledFlush();
        return this.drainOnClose(0);
    }
    summary({ kind, eventId } = {}) {
        const rows = this.events.filter(entry => (!kind || entry.kind === kind) && (!eventId || entry.eventId === eventId));
        return {
            total: rows.length,
            byKind: rows.reduce((counts, entry) => { counts[entry.kind] = (counts[entry.kind] || 0) + 1; return counts; }, {}),
            latestAt: rows.at(-1)?.createdAt || null
        };
    }
}
export { ALLOWED_ANALYTICS_DIMENSIONS, PRIVATE_KEYS, sanitizeTelemetryValue as sanitize };
function sanitizeTelemetryValue(value) {
    return sanitize(value);
}

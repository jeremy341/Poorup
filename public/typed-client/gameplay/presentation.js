// Generated from client-v2/src/gameplay; do not edit.
const fields = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const finite = (value) => typeof value === 'number' && Number.isFinite(value);
function validFaces(value) {
    return Array.isArray(value) && value.length === 2
        && value.every(n => Number.isInteger(n) && n >= 1 && n <= 6);
}
function acceptsRecord(record, currentTime, lastId) {
    return fields(record) && finite(record.id) && Number.isSafeInteger(record.id) && record.id > lastId
        && finite(record.readyAt) && record.readyAt > currentTime
        && finite(record.startedAt) && record.readyAt - record.startedAt <= 120_000
        && validFaces(record.dice);
}
function isValidSegment(segment) {
    return fields(segment) && Array.isArray(segment.path) && segment.path.length <= 208
        && segment.path.every(Number.isInteger)
        && (segment.pacing === undefined || segment.pacing === 'uniform' || segment.pacing === 'accelerated')
        && [segment.from, segment.to, segment.offsetMs, segment.durationMs, segment.stepMs].every(finite);
}
function isValidCashDelta(delta) {
    return fields(delta) && typeof delta.playerId === 'string' && finite(delta.amount);
}
function isTimedCashEvent(event, durationMs) {
    return fields(event) && finite(event.atMs) && event.atMs >= 0 && event.atMs <= durationMs;
}
function normalizeCashEvents(record) {
    const durationMs = record.readyAt - record.startedAt;
    const events = Array.isArray(record.cashEvents) ? record.cashEvents.slice(0, 64) : [];
    return events
        .filter(event => isTimedCashEvent(event, durationMs))
        .map(event => ({ ...event, deltas: Array.isArray(event.deltas) ? event.deltas.filter(isValidCashDelta) : [] }));
}
function defaultGeneration(record) {
    return fields(record) && finite(record.gameStartedAt) ? record.gameStartedAt : 0;
}
export function createTimedPresentation(diceRollMs, { now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout, onChange = () => { }, announceTotal = () => { }, setRolling = () => { }, animateSegment = () => Promise.resolve(), cancelMovement = () => { }, } = {}) {
    let room = null;
    let gameGeneration = null;
    let lastId = 0;
    let generation = 0;
    let running = false;
    const pending = [];
    const positions = new Map();
    const waits = new Map();
    const idleResolvers = [];
    function presentationFinished(queue, currentTime) {
        const lastEntry = queue.at(-1);
        return Boolean(lastEntry && currentTime >= lastEntry.record.readyAt);
    }
    function reconcileFinishedPresentation() {
        if (!presentationFinished(pending, now()))
            return false;
        reset();
        return true;
    }
    function notify() { onChange(); }
    function waitUntil(deadline) {
        const ms = Math.max(0, deadline - now());
        if (!ms)
            return Promise.resolve();
        return new Promise(resolve => {
            const timer = setTimer(() => { waits.delete(timer); resolve(); }, ms);
            waits.set(timer, resolve);
        });
    }
    function reset() {
        generation++;
        for (const [timer, resolve] of waits) {
            clearTimer(timer);
            resolve();
        }
        waits.clear();
        pending.length = 0;
        positions.clear();
        running = false;
        cancelMovement();
        setRolling(false);
        idleResolvers.splice(0).forEach(resolve => resolve());
        notify();
    }
    function pendingCashFor(playerId) {
        return pending.reduce((sum, entry) => sum + entry.record.cashEvents.reduce((amount, event, index) => {
            if (entry.shown.has(index))
                return amount;
            return amount + event.deltas.reduce((value, delta) => value + (delta.playerId === playerId ? delta.amount : 0), 0);
        }, 0), 0);
    }
    async function showCash(entry, event, index, revision) {
        await waitUntil(entry.record.startedAt + event.atMs);
        if (revision !== generation)
            return;
        entry.shown.add(index);
        notify();
    }
    async function waitForCurrent(deadline, revision) {
        await waitUntil(deadline);
        return revision === generation;
    }
    async function playSegment(segment, record, revision) {
        if (!await waitForCurrent(record.startedAt + segment.offsetMs, revision))
            return false;
        const segmentEndsAt = record.startedAt + segment.offsetMs + segment.durationMs;
        if (now() < segmentEndsAt) {
            let animationResult = undefined;
            try {
                animationResult = await animateSegment(segment, record);
            }
            catch { /* Reconcile the authoritative destination if a visual walk fails. */ }
            // A room/round reset can occur while an optional animation settles.
            if (revision !== generation)
                return false;
            if (animationResult?.motionSkipped) {
                positions.set(record.actorId, segment.to);
                notify();
            }
        }
        if (!await waitForCurrent(segmentEndsAt, revision))
            return false;
        positions.set(record.actorId, segment.to);
        notify();
        return true;
    }
    async function presentEntry(entry, revision) {
        const record = entry.record;
        const cashTasks = record.cashEvents.map((event, index) => showCash(entry, event, index, revision));
        setRolling(now() < record.startedAt + diceRollMs);
        if (!await waitForCurrent(record.startedAt + diceRollMs, revision))
            return false;
        setRolling(false);
        if (now() < record.readyAt)
            announceTotal(record.dice[0] + record.dice[1], record.dice);
        for (const segment of record.segments) {
            if (!await playSegment(segment, record, revision))
                return false;
        }
        if (!await waitForCurrent(record.readyAt, revision))
            return false;
        await Promise.all(cashTasks);
        return revision === generation;
    }
    async function run() {
        if (running)
            return;
        running = true;
        const revision = generation;
        while (pending.length && revision === generation) {
            const entry = pending[0];
            if (!entry)
                break;
            if (!await presentEntry(entry, revision))
                return;
            pending.shift();
            if (!pending.some(item => item.record.actorId === entry.record.actorId))
                positions.delete(entry.record.actorId);
            notify();
        }
        if (revision !== generation)
            return;
        running = false;
        notify();
        idleResolvers.splice(0).forEach(resolve => resolve());
    }
    function receive(roomCode, record, gameStartedAt = defaultGeneration(record)) {
        if (roomCode !== room || gameStartedAt !== gameGeneration) {
            reset();
            room = roomCode;
            gameGeneration = gameStartedAt;
            lastId = fields(record) && finite(record.id) ? record.id : 0;
            return false; // Joining/reconnecting establishes a baseline, not a replay.
        }
        reconcileFinishedPresentation();
        if (!acceptsRecord(record, now(), lastId) || typeof record.actorId !== 'string')
            return false;
        lastId = record.id;
        const segments = Array.isArray(record.segments) ? record.segments.filter(isValidSegment) : [];
        const cashEvents = normalizeCashEvents(record);
        const normalized = { ...record, actorId: record.actorId, segments, cashEvents };
        pending.push({ record: normalized, shown: new Set() });
        const origin = segments[0]?.from;
        if (!positions.has(record.actorId) && origin !== undefined)
            positions.set(record.actorId, origin);
        notify();
        void run();
        return true;
    }
    return {
        receive, reset, pendingCashFor,
        positionFor: (playerId) => positions.get(playerId),
        get busy() { return running || pending.length > 0; },
        whenIdle: () => running || pending.length ? new Promise(resolve => idleResolvers.push(resolve)) : Promise.resolve(),
        reconcile: reconcileFinishedPresentation,
    };
}

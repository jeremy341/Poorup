const HORIZONTAL_SCALE_OFF = new Set(['', 'false', '0', 'no', 'off']);
function horizontalScaleRequested(env) {
    return !HORIZONTAL_SCALE_OFF.has(String(env?.POORUP_HORIZONTAL_SCALE ?? '').trim().toLowerCase());
}
function postgresConfigured(env, adapter) {
    if (!String(env?.POORUP_POSTGRES_URL || '').trim())
        return false;
    if (String(env?.POORUP_PERSISTENCE_ADAPTER || '').trim().toLowerCase() !== 'postgres')
        return false;
    return transactionalAdapterReady(adapter);
}
function transactionalAdapterReady(adapter) {
    if (!adapter || typeof adapter.transaction !== 'function' || typeof adapter.healthCheck !== 'function')
        return false;
    try {
        const health = adapter.healthCheck();
        return health === true || (health !== false && health?.ready === true);
    }
    catch {
        return false;
    }
}
function persistenceError(requested, configured) {
    if (requested && !configured)
        return 'Horizontal scaling requires POORUP_POSTGRES_URL plus POORUP_PERSISTENCE_ADAPTER=postgres and a real, health-checked transactional adapter; URL-only settings are fail-closed.';
    return null;
}
export function persistenceMode(env = process.env, adapter = null) {
    const requested = horizontalScaleRequested(env);
    const configured = postgresConfigured(env, adapter);
    return {
        mode: configured ? 'postgres-ready' : 'json-single-process',
        horizontalRequested: requested,
        ready: !requested || configured,
        error: persistenceError(requested, configured),
    };
}
export function assertPersistenceMode(env = process.env, adapter = null) {
    const mode = persistenceMode(env, adapter);
    if (!mode.ready)
        throw new Error(mode.error ?? 'Persistence mode is not ready.');
    return mode;
}

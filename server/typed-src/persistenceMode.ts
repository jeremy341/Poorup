// JSON remains the authoritative default. A deployment cannot claim horizontal
// readiness without a configured, synchronously health-checked adapter.
export interface PersistenceEnvironment {
  POORUP_HORIZONTAL_SCALE?: string;
  POORUP_POSTGRES_URL?: string;
  POORUP_PERSISTENCE_ADAPTER?: string;
}

export interface TransactionalAdapter {
  transaction: (...args: never[]) => unknown;
  healthCheck: () => boolean | { ready?: boolean } | null | undefined;
}

export interface PersistenceMode {
  mode: 'postgres-ready' | 'json-single-process';
  horizontalRequested: boolean;
  ready: boolean;
  error: string | null;
}

const HORIZONTAL_SCALE_OFF = new Set(['', 'false', '0', 'no', 'off']);

function horizontalScaleRequested(env: PersistenceEnvironment): boolean {
  return !HORIZONTAL_SCALE_OFF.has(String(env?.POORUP_HORIZONTAL_SCALE ?? '').trim().toLowerCase());
}

function postgresConfigured(env: PersistenceEnvironment, adapter: TransactionalAdapter | null): boolean {
  if (!String(env?.POORUP_POSTGRES_URL || '').trim()) return false;
  if (String(env?.POORUP_PERSISTENCE_ADAPTER || '').trim().toLowerCase() !== 'postgres') return false;
  return transactionalAdapterReady(adapter);
}

function transactionalAdapterReady(adapter: TransactionalAdapter | null): boolean {
  if (!adapter || typeof adapter.transaction !== 'function' || typeof adapter.healthCheck !== 'function') return false;
  try {
    const health = adapter.healthCheck();
    return health === true || (health !== false && health?.ready === true);
  } catch {
    return false;
  }
}

function persistenceError(requested: boolean, configured: boolean): string | null {
  if (requested && !configured) return 'Horizontal scaling requires POORUP_POSTGRES_URL plus POORUP_PERSISTENCE_ADAPTER=postgres and a real, health-checked transactional adapter; URL-only settings are fail-closed.';
  return null;
}

export function persistenceMode(
  env: PersistenceEnvironment = process.env,
  adapter: TransactionalAdapter | null = null,
): PersistenceMode {
  const requested = horizontalScaleRequested(env);
  const configured = postgresConfigured(env, adapter);
  return {
    mode: configured ? 'postgres-ready' : 'json-single-process',
    horizontalRequested: requested,
    ready: !requested || configured,
    error: persistenceError(requested, configured),
  };
}

export function assertPersistenceMode(
  env: PersistenceEnvironment = process.env,
  adapter: TransactionalAdapter | null = null,
): PersistenceMode {
  const mode = persistenceMode(env, adapter);
  if (!mode.ready) throw new Error(mode.error ?? 'Persistence mode is not ready.');
  return mode;
}

// Checked allowlist for the existing read-only operator reports.

const HEALTH_STATES = ['healthy', 'degraded', 'down'] as const;
const CHECK_STATES = ['ok', 'warn', 'bad', 'unknown'] as const;
const CHECK_IDS = ['backup', 'errors', 'restore', 'latency', 'storage'] as const;
export const MODES = ['normal', 'draining', 'maintenance'] as const;
const PHASES = ['lobby', 'playing', 'finished'] as const;
const VISIBILITIES = ['public', 'private'] as const;
const AUDIT_AREAS = ['provider', 'release'] as const;
const AUDIT_ACTIONS = ['create', 'update', 'activate', 'delete', 'test', 'mode', 'lockout'] as const;
const ROOM_ID = /^r-[0-9a-f]{6}$/;
const ACTOR = /^admin-[0-9a-f]{8}$/;

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
export function oneOf<T extends string, F extends string>(value: unknown, allowed: readonly T[], fallback: F): T | F {
  const key = String(value ?? '').toLowerCase();
  return allowed.find(candidate => candidate === key) ?? fallback;
}
export function count(value: unknown) { if (value === null || value === undefined || value === '') return null; const number = Number(value); return Number.isFinite(number) ? number : null; }
export function plainText(value: unknown, max = 120) { return [...String(value ?? '')].filter(character => { const code = character.charCodeAt(0); return code >= 32 && code !== 127; }).join('').slice(0, max); }
export function isoText(value: unknown) { const text = plainText(value, 40); return Number.isNaN(Date.parse(text)) ? '' : text; }

export function normalizeMaintenance(value: unknown) {
  const source = record(value);
  const mode = oneOf(source.mode, MODES, 'normal');
  return {
    mode,
    message: plainText(source.message, 200),
    releaseId: plainText(source.releaseId, 64),
    drainDeadline: isoText(source.drainDeadline) || null,
    activeRounds: count(source.activeRounds),
    // The public "under maintenance" panel. Only ever true together with mode maintenance.
    lockout: source.lockout === true && mode === 'maintenance',
    // Whether the server has an operator password (admin-only; false when absent).
    operatorPassword: source.operatorPassword === true,
  };
}

export function normalizeOpsStatus(payload: unknown) {
  const source = record(payload);
  const health = record(source.health);
  const backup = record(health.backup);
  const checks = (Array.isArray(health.checks) ? health.checks : []).slice(0, 12).map((entry: unknown) => {
    const check = record(entry);
    return { id: oneOf(check.id, CHECK_IDS, ''), label: plainText(check.label, 40), state: oneOf(check.state, CHECK_STATES, 'unknown'), detail: plainText(check.detail, 160) };
  }).filter(check => check.id);
  return {
    generatedAt: isoText(source.generatedAt),
    health: {
      state: oneOf(health.state, HEALTH_STATES, 'unknown'),
      checks,
      uptimeSeconds: count(health.uptimeSeconds),
      sockets: count(health.sockets),
      rooms: count(health.rooms),
      activeRounds: count(health.activeRounds),
      backup: { configured: backup.configured === true, fresh: backup.fresh === true, lastRunAt: isoText(backup.lastRunAt) || null, failures: count(backup.failures) },
      errorCount: count(health.errorCount),
      restoreFailures: count(health.restoreFailures),
      roomReconnects: count(health.roomReconnects),
      botFallbacks: count(health.botFallbacks),
      latencyP95Ms: count(health.latencyP95Ms),
    },
    maintenance: normalizeMaintenance(source.maintenance),
  };
}

export function normalizeOpsRooms(payload: unknown) {
  const source = record(payload);
  const totals = record(source.totals);
  const rooms = (Array.isArray(source.rooms) ? source.rooms : []).slice(0, 200).map((entry: unknown) => {
    const room = record(entry);
    return {
      id: ROOM_ID.test(String(room.id)) ? String(room.id) : '',
      phase: oneOf(room.phase, PHASES, 'lobby'),
      visibility: oneOf(room.visibility, VISIBILITIES, 'private'),
      humans: count(room.humans), bots: count(room.bots), round: count(room.round),
      ageSeconds: count(room.ageSeconds), idleSeconds: count(room.idleSeconds),
      stalled: room.stalled === true,
    };
  }).filter(room => room.id);
  return {
    generatedAt: isoText(source.generatedAt),
    totals: { rooms: count(totals.rooms), lobby: count(totals.lobby), playing: count(totals.playing), humans: count(totals.humans), bots: count(totals.bots) },
    sinceStart: { reconnects: count(record(source.sinceStart).reconnects) },
    rooms,
  };
}

function normalizeUsage(value: unknown) {
  const source = record(value);
  return { decisions: count(source.decisions), fallbacks: count(source.fallbacks), fallbackRate: count(source.fallbackRate), sampleSize: count(source.sampleSize) };
}

export function normalizeOpsBots(payload: unknown) {
  const source = record(payload);
  const totals = record(source.totals);
  const provider = record(source.provider);
  return {
    range: oneOf(source.range, ['hour', 'day', 'week', 'month'] as const, 'hour'),
    generatedAt: isoText(source.generatedAt),
    totals: { botMatches: count(totals.botMatches), ...normalizeUsage(totals) },
    sinceStart: { fallbacks: count(record(source.sinceStart).fallbacks) },
    providers: (Array.isArray(source.providers) ? source.providers : []).slice(0, 24).map((entry: unknown) => {
      const row = record(entry);
      return { provider: plainText(row.provider, 40) || 'unknown', botMode: plainText(row.botMode, 24) || 'unknown', matches: count(row.matches), ...normalizeUsage(row) };
    }),
    provider: { state: plainText(provider.state, 40).toLowerCase(), activeLabel: provider.activeLabel === null || provider.activeLabel === undefined ? null : plainText(provider.activeLabel, 80), capPerBot: count(provider.capPerBot) },
  };
}

export function normalizeOpsAudit(payload: unknown) {
  const source = record(payload);
  return {
    entries: (Array.isArray(source.entries) ? source.entries : []).slice(0, 50).map((entry: unknown) => {
      const row = record(entry);
      return {
        at: isoText(row.at),
        area: oneOf(row.area, AUDIT_AREAS, ''),
        action: oneOf(row.action, AUDIT_ACTIONS, ''),
        target: plainText(row.target, 80),
        actor: ACTOR.test(String(row.actor)) ? String(row.actor) : 'admin',
        outcome: row.outcome === 'failed' ? 'failed' as const : 'ok' as const,
      };
    }).filter(row => row.area && row.action),
    health: normalizeAuditHealth(source.health),
  };
}

const AUDIT_HEALTH_STATES = ['ok', 'corrupt', 'unreadable'] as const;

// The server reports when the audit file was corrupt (log restarted empty) or unreadable.
function normalizeAuditHealth(value: unknown) {
  const row = record(value);
  return { state: oneOf(row.state, AUDIT_HEALTH_STATES, 'ok'), message: plainText(row.message, 240) };
}

export interface AdminReportModels {
  status: ReturnType<typeof normalizeOpsStatus>;
  rooms: ReturnType<typeof normalizeOpsRooms>;
  bots: ReturnType<typeof normalizeOpsBots>;
  audit: ReturnType<typeof normalizeOpsAudit>;
}

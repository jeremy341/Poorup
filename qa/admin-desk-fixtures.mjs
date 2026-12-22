// Deterministic API fixtures for the Admin Desk. No fixture carries a room code, nickname, account id or chat,
// matching the privacy rule of the real endpoints. Unknown counters stay null instead of being invented.
const generatedAt = '2026-11-23T10:30:00.000Z';

export const healthyStatus = {
  success: true,
  generatedAt,
  health: {
    state: 'healthy',
    checks: [
      { id: 'backup', label: 'Backups', state: 'ok', detail: 'Last backup 2 minutes ago.' },
      { id: 'errors', label: 'Server errors', state: 'ok', detail: 'No unhandled errors in 412 handled actions since start.' },
      { id: 'restore', label: 'Room restores', state: 'ok', detail: 'No eligible room restore failures since start.' },
      { id: 'latency', label: 'Action latency', state: 'ok', detail: 'P95 118 ms over the last 412 actions.' },
      { id: 'storage', label: 'Storage', state: 'ok', detail: 'Stores are loaded and saving.' },
    ],
    uptimeSeconds: 92_340,
    sockets: 24,
    rooms: 6,
    activeRounds: 3,
    backup: { configured: true, fresh: true, lastRunAt: '2026-11-23T10:28:00.000Z', failures: 0 },
    errorCount: 0,
    restoreFailures: 0,
    roomReconnects: 7,
    botFallbacks: 2,
    latencyP95Ms: 118,
    latencySamples: 412,
  },
  maintenance: {
    mode: 'normal', lockout: false, message: '', releaseId: '', drainDeadline: null,
    activeRounds: 3, operatorPassword: true,
  },
  auditLog: { state: 'ok', since: null, preservedAs: null, message: null },
};

export const degradedStatus = {
  ...healthyStatus,
  health: {
    ...healthyStatus.health,
    state: 'degraded',
    checks: healthyStatus.health.checks.map(check => {
      if (check.id === 'backup') return { ...check, state: 'bad', detail: 'The latest backup run failed (2 failed runs since start).' };
      if (check.id === 'latency') return { ...check, state: 'warn', detail: 'P95 620 ms over the last 412 actions.' };
      if (check.id === 'restore') return { ...check, state: 'unknown', detail: 'Room restore failure counter is unavailable.' };
      return check;
    }),
    errorCount: 6,
    restoreFailures: null,
    roomReconnects: null,
    latencyP95Ms: 620,
  },
  maintenance: {
    ...healthyStatus.maintenance, mode: 'draining', releaseId: 'v2.4.0',
    drainDeadline: '2026-11-23T12:00:00.000Z', message: 'Short maintenance window.',
  },
  auditLog: { state: 'unreadable', since: null, preservedAs: 'admin-audit.1.json', message: 'The audit log state could not be read.' },
};

// A server that has just started and has recorded nothing yet: every counter is null, so each tile reads
// "not recorded" and no value is invented as zero.
export const emptyStatus = {
  success: true,
  generatedAt,
  health: {
    state: 'healthy',
    checks: [],
    uptimeSeconds: null,
    sockets: null,
    rooms: null,
    activeRounds: null,
    backup: { configured: false, fresh: null, lastRunAt: null, failures: 0 },
    errorCount: null,
    restoreFailures: null,
    roomReconnects: null,
    botFallbacks: null,
    latencyP95Ms: null,
    latencySamples: 0,
  },
  maintenance: {
    mode: 'normal', lockout: false, message: '', releaseId: '', drainDeadline: null,
    activeRounds: 0, operatorPassword: false,
  },
  recentActionLatency: { p95Ms: null, sampleSize: 0, minimumSamples: 20 },
  auditLog: { state: 'ok', since: null, preservedAs: null, message: null },
};

export const healthyBalance = {
  success: true,
  generatedAt,
  overview: {
    kpis: [
      { id: 'started', label: 'Matches started', value: 42, unit: 'matches', definition: 'Matches that began in the selected window.' },
      { id: 'completion-rate', label: 'Completion rate', value: 0.83, unit: 'percent', definition: 'Completed divided by started matches.' },
    ],
  },
  series: [
    { label: '11-22 08:00', value: 3, unit: 'matches' },
    { label: '11-22 09:00', value: 5, unit: 'matches' },
    { label: '11-22 10:00', value: 4, unit: 'matches' },
    { label: '11-22 11:00', value: 8, unit: 'matches' },
    { label: '11-22 12:00', value: 6, unit: 'matches' },
    { label: '11-22 13:00', value: 7, unit: 'matches' },
    { label: '11-22 14:00', value: 9, unit: 'matches' },
  ],
  dataQuality: { fresh: true, stale: false, empty: false, lagSeconds: 40, pendingWrites: 0 },
  suppression: { minimumCohort: 8, suppressedPanels: 0 },
};

export const emptyBalance = {
  ...healthyBalance,
  overview: { kpis: [] },
  series: [],
  dataQuality: { fresh: true, stale: false, empty: true, lagSeconds: 0, pendingWrites: 0 },
};

export const errorBody = error => JSON.stringify({ success: false, error });

const measure = (numerator, denominator) => ({ numerator, denominator, value: denominator ? numerator / denominator : null });
const quality = { ...healthyBalance, dataQuality: { ...healthyBalance.dataQuality, suppressionCount: 0 } };

export const balanceTabs = {
  bots: { ...quality, breakdowns: [{ rows: [
    { botMode: 'ai', provider: 'Fixture provider', matches: 18, completed: 15, wins: 6, completionRate: measure(15, 18),
      winShare: measure(6, 18), medianPlacement: { value: 2, denominator: 18 }, actionAdoption: { roll: 120, 'auction:bid': 34, 'property:buy': 28, 'trade:offer': 9 } },
    { botMode: 'no-ai', provider: 'none', matches: 7, completed: 7, wins: 2, completionRate: measure(7, 7),
      winShare: measure(2, 7), medianPlacement: { value: 3, denominator: 7 }, actionAdoption: { roll: 41, 'property:buy': 8 } },
  ] }] },
  'match-health': { ...quality, breakdowns: [{ startedMatches: 42, completedMatches: 35, stalledMatches: 2,
    completionRate: measure(35, 42), reconnectRate: measure(7, 42), afkRate: measure(2, 42),
    bankruptcies: { value: 8, denominator: 42 }, comebacks: { value: 4, denominator: 42 },
    durationMedian: { value: 1680, sampleSize: 35, denominator: 35 }, durationP95: { value: 3300, sampleSize: 35, denominator: 35 } }] },
  economy: { ...quality, breakdowns: [{ adoption: { auction: measure(27, 42), margin: measure(9, 42), contracts: { suppressed: true } },
    liquidationRate: measure(3, 20), shortDefaultRate: measure(0, 12), optionExerciseRate: measure(4, 11),
    volatility: { value: 0.025, observations: 29 }, negativeCashPrevention: { value: 3, denominator: 42 } }] },
};

export const opsReads = {
  rooms: { success: true, generatedAt, totals: { rooms: 6, lobby: 3, playing: 3, humans: 19, bots: 5 }, total: 6, returned: 3, limit: 3,
    sinceStart: { reconnects: 7 }, rooms: [
      { id: 'r-9f348a', phase: 'playing', visibility: 'public', humans: 4, bots: 1, round: 4, ageSeconds: 251, idleSeconds: 2, stalled: false },
      { id: 'r-811ae3', phase: 'lobby', visibility: 'private', humans: 2, bots: 0, round: null, ageSeconds: 480, idleSeconds: 31, stalled: false },
      { id: 'r-53f0fd', phase: 'playing', visibility: 'private', humans: 3, bots: 2, round: 8, ageSeconds: 1780, idleSeconds: 430, stalled: true },
    ] },
  'join-funnel': { success: true, generatedAt, scope: 'process-lifetime', windows: { processLifetime: { coveredSeconds: 4140,
    roomCreates: 14, joinSuccesses: 47, joinRejections: { full: 2, not_found: 4, total: 6 }, reconnects: { recovered_within_grace: 7, grace_expired: 2 },
    lobbyToFirstRound: { sampleSize: 12, minimumSamples: 20, medianMs: null, p95Ms: null } } } },
  audit: { success: true, generatedAt, total: 2, capacity: 500, oldestAt: '2026-11-23T10:22:00.000Z', lastWriteOk: true, health: { state: 'ok' }, entries: [
    { at: '2026-11-23T10:22:00.000Z', area: 'provider', action: 'activate', actor: 'admin-99aa55bb', outcome: 'ok' },
    { at: generatedAt, area: 'release', action: 'mode', actor: 'admin-1234abcd', outcome: 'ok' },
  ] },
  bots: { success: true, generatedAt, totals: { botMatches: 18, decisions: 40, fallbacks: 5, fallbackRate: 0.125, sampleSize: 40 },
    provider: { state: 'healthy', activeLabel: 'Fixture provider', capPerBot: 30 }, sinceStart: { fallbacks: 9 },
    providers: [{ provider: 'Fixture provider', botMode: 'ai', matches: 18, decisions: 40, fallbacks: 5, fallbackRate: 0.125 }] },
  'health-history': { success: true, capacity: 180, sampleIntervalMs: 30000, processStartedAt: generatedAt, markers: [], samples: [{ at: generatedAt, mode: 'normal', releaseId: 'fixture-2.4', state: 'healthy' }] },
  'rate-limits': { success: true, windowCoverageSeconds: { '1h': 3600, '24h': 4200 }, limiters: [
    { limiter: 'http', family: 'public', label: 'Public HTTP', rejections: { '1h': 6, '24h': 11, processLifetime: 11 } },
    { limiter: 'socket', family: 'room', label: 'Room actions', rejections: { '1h': 0, '24h': 2, processLifetime: 2 } },
  ] },
  'analytics-pipeline': { success: true, pipelineHealth: 'ok', rollupLagSeconds: 40, lastGameplayActivityAt: generatedAt, rollup: { loaded: true, fresh: true, pendingWrites: 0, rejectedEvents: 2 } },
};

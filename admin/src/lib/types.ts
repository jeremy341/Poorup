// Wire types for the existing read-only admin endpoints. Fields the server may add later are optional:
// the desk must keep working against the current API, so nothing here is stricter than the server today.

export type HealthState = 'healthy' | 'degraded' | 'down';
export type CheckState = 'ok' | 'warn' | 'bad' | 'unknown';

export interface HealthCheck {
  id: string;
  label: string;
  state: CheckState;
  detail: string;
}

export interface OpsHealth {
  state: HealthState;
  checks: HealthCheck[];
  uptimeSeconds: number;
  sockets: number;
  rooms: number;
  activeRounds: number;
  backup: {
    configured: boolean;
    fresh: boolean | null;
    lastRunAt: string | null;
    failures: number;
  };
  errorCount: number | null;
  restoreFailures: number | null;
  roomReconnects: number | null;
  botFallbacks: number | null;
  latencyP95Ms: number | null;
  // Optional additive field: the current server reports its sample count in the check detail text.
  latencySamples?: number | null;
}

export interface MaintenanceView {
  mode: 'normal' | 'draining' | 'maintenance';
  lockout: boolean;
  message: string;
  releaseId: string;
  drainDeadline: string | null;
  activeRounds: number;
  operatorPassword: boolean;
}

export interface OpsStatus {
  success: boolean;
  generatedAt: string;
  health: OpsHealth;
  maintenance: MaintenanceView;
  processStartedAt?: string | null;
  recentActionLatency?: { p95Ms: number | null; sampleSize: number; minimumSamples: number };
  auditLog?: {
    state: string;
    since: string | null;
    preservedAs: string | null;
    message: string | null;
  };
}

export interface RoomRow {
  id: string;
  phase: 'lobby' | 'playing' | 'finished';
  visibility: 'public' | 'private';
  humans: number;
  bots: number;
  round: number | null;
  ageSeconds: number;
  idleSeconds: number;
  stalled: boolean;
  firstSeenAt?: string;
}

export interface OpsRooms {
  success: boolean;
  generatedAt: string;
  // totals cover every live room; `rooms` is the page after the server's cap (total/returned/limit).
  totals: { rooms: number; lobby: number; playing: number; humans: number; bots: number };
  sinceStart: { reconnects: number | null };
  rooms: RoomRow[];
  total?: number;
  returned?: number;
  limit?: number;
}

export interface AuditEntry {
  at?: string;
  timestamp?: string;
  area?: string;
  action?: string;
  target?: string;
  outcome?: string;
  actor?: string;
}

export interface OpsAudit {
  success: boolean;
  entries: AuditEntry[];
  total?: number;
  capacity?: number | null;
  oldestAt?: string | null;
  lastWriteOk?: boolean | null;
  health?: {
    state: string;
    since: string | null;
    preservedAs: string | null;
    message: string | null;
  };
}

// One row of the `rulesets` analytics tab: a ruleset preset on a board.
export interface RulesetRow {
  rulesetPreset?: string;
  boardVariant?: string;
  started?: number;
  completed?: number;
  completionRate?: RateMeasure;
  medianDuration?: RateMeasure;
}

// One row of the `events` analytics tab: a global event.
export interface EventRow {
  eventId?: string;
  eligibility?: RateMeasure;
  warningToActive?: RateMeasure;
  turnout?: RateMeasure;
  medianDuration?: RateMeasure;
  recoveryRate?: RateMeasure;
}

export interface RateMeasure {
  value?: number | null;
  numerator?: number;
  denominator?: number;
  suppressed?: boolean;
}

export interface Kpi {
  id: string;
  label: string;
  value: number | null;
  unit: string;
  definition?: string;
  generatedAt?: string;
  sampleSize?: number;
  numerator?: number;
  denominator?: number;
  comparison?: { value: number; delta: number; period: string };
}

export interface SeriesPoint {
  label: string;
  value: number;
  unit?: string;
  // Optional: completions recorded in the same bucket. The current server sends started matches only.
  completed?: number;
}

export interface AnalyticsBalance {
  success: boolean;
  generatedAt: string;
  overview: { kpis?: Kpi[]; cards?: Kpi[]; generatedAt?: string };
  series?: SeriesPoint[];
  breakdowns?: unknown[];
  dataQuality?: {
    fresh?: boolean;
    stale?: boolean;
    empty?: boolean;
    lagSeconds?: number;
    pendingWrites?: number;
    suppressionCount?: number;
    generatedAt?: string;
    rejectedEvents?: number;
    schemaVersion?: number;
    eventCoverage?: number | null;
  };
  suppression?: { minimumCohort?: number; suppressedPanels?: number };
  filters?: { range?: string; tab?: string };
}

// Honest data states. Never turn "not recorded yet" into zero, or a stale answer into fresh.
export type DataState = 'zero' | 'unobserved' | 'empty' | 'partial' | 'suppressed' | 'stale' | 'unavailable';

// refused: the server answered 4xx and the request did not take effect. malformed: a 2xx or unreadable answer
// the desk cannot use. Only those two differ in what the page may claim about a write.
export type ApiFailureKind = 'denied' | 'rate-limited' | 'unavailable' | 'refused' | 'network' | 'malformed' | 'cancelled';

export type RangeKey = 'hour' | 'day' | 'week' | 'month';

export interface BotsReport {
  totals: { botMatches: number; decisions: number | null; fallbacks: number | null; fallbackRate: number | null; sampleSize: number };
  provider: { state: string; activeLabel: string | null; capPerBot: number | null };
  sinceStart?: { fallbacks: number | null };
  providers: { provider: string; botMode: string; matches: number; decisions: number; fallbacks: number | null; fallbackRate: number | null }[];
  generatedAt?: string;
  ai?: { providerState: string; durability?: { pendingWrites: number | null; oldestAt: string | null } };
}

// One engine row of /admin/analytics/balance?tab=bots (breakdowns[0].rows).
export interface BotOutcomeRow {
  botMode: string;
  provider: string;
  matches: number;
  completed?: number;
  wins?: number;
  winShare?: { value: number | null; numerator?: number; denominator?: number };
  completionRate?: { value: number | null; numerator?: number; denominator?: number };
  medianPlacement?: { value: number | null; denominator?: number };
  actionAdoption?: Record<string, number>;
  auctionDecisions?: number;
}

export interface FunnelWindow {
  coveredSeconds?: number;
  roomCreates?: number;
  joinSuccesses?: number;
  joinRejections?: Record<string, number | undefined> & { total?: number };
  reconnects?: Record<string, number | undefined>;
  lobbyToFirstRound?: {
    sampleSize?: number;
    minimumSamples?: number;
    medianMs?: number | null;
    p95Ms?: number | null;
  };
}

export interface JoinFunnel {
  success: boolean;
  processStartedAt?: string;
  uptimeSeconds?: number;
  scope?: string;
  windows?: Partial<Record<'1h' | '24h' | 'processLifetime', FunnelWindow>>;
}

export interface ApiFailure {
  kind: ApiFailureKind;
  message: string;
  status: number | null;
  retryAfterSeconds: number | null;
}

export type LoadResult<T> =
  | { status: 'loading'; data?: T }
  | { status: 'success'; data: T }
  | { status: 'failure'; error: ApiFailure; data?: T };

export interface ActionOutcome {
  success: boolean;
  effective?: boolean | null;
  persisted?: boolean | null;
  audited?: boolean | null;
  error?: string;
}

export type McpCredentialScope = 'read' | 'operate';

export interface McpCredential {
  id: string;
  name: string;
  scope: McpCredentialScope;
  createdAt: string;
  expiresAt: string;
}

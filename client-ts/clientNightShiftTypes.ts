export type PatrolTargetKind = "helicopter" | "drone" | "beacon" | "airplane";
export type PatrolDirection = "left" | "right";
export type PatrolTimer = ReturnType<typeof setTimeout>;

// Read-only presentation input from the existing server adapter. The
// adapter still owns server time, readiness, submission and accepted scores.
export interface PatrolTargetPresentation {
  readonly id: string | number;
  readonly direction?: PatrolDirection;
  readonly kind?: PatrolTargetKind;
  readonly lane?: number;
  readonly duration?: number;
  readonly wave?: number;
  readonly spawnedAt?: number;
  readonly deliveryPending?: boolean;
}

export type PatrolHitInput = Pick<MouseEvent,"clientX" | "clientY"> | null | undefined;
export interface PatrolHit {
  readonly rect: DOMRect;
  readonly point: { readonly x: number; readonly y: number };
}

export interface PatrolHooks {
  stopHomeHelicopter(): void;
  stopHomeClock(): void;
  startHomeClock(): void;
  scheduleHomeHelicopter(delay: number): void;
  renderPatrolHud(message?: string): void;
  unlockAchievement(id: string): void;
  playPatrolHitSound(): void;
  parlorNotice(title: string, message: string, tone?: "error" | "warning"): void;
  emitServer(event: string, payload: { runToken?: string | null; targetId?: string }, reply: (response: unknown) => void): unknown;
  retryPendingSettlement?(): void;
}

export interface SpawnTimer {
  due: number;
  timer: PatrolTimer | null;
}

export interface TargetTimers {
  readonly target: HTMLButtonElement;
  reveal: PatrolTimer | null;
  disable: PatrolTimer | null;
  miss: PatrolTimer | null;
  revealRemaining: number | null;
  disableRemaining: number | null;
  missRemaining: number;
  startedAt: number;
  endedWhileHidden: boolean;
  settle(): void;
}

export interface ServerOfferTimers {
  timer: PatrolTimer | null;
  watchdog: PatrolTimer | null;
  remaining: number;
  startedAt: number;
  watchdogBudget: number;
  watchdogStartedAt: number;
  readySent: boolean;
  attempts: number;
}

export interface ServerGateTimers {
  open: PatrolTimer | null;
  close: PatrolTimer | null;
}

export interface GuestWave {
  pending: number;
  missed: boolean;
}

export interface PatrolSettlement {
  readonly generation: number;
  readonly account: unknown;
  readonly accountId: string;
  readonly createdAt: number;
  timer: PatrolTimer | null;
  sent: boolean;
  left: boolean;
  token: string | null;
  awaitingReconnect: boolean;
  requestGeneration: number;
}

export interface PatrolRuntime {
  nightShiftWaveTimer: PatrolTimer | null;
  nightShiftTickTimer: ReturnType<typeof setInterval> | null;
  nightShiftStartTimer: PatrolTimer | null;
  nightShiftResultTimer: PatrolTimer | null;
  nightShiftResultEndsAt: number;
  nightShiftSpawnTimers: SpawnTimer[];
  nightShiftWaveHeld: boolean;
  nightShiftGuestCleanWave: boolean;
  nightShiftPausedAt: number;
  nightShiftSuppressSnapshot: boolean;
  nightShiftGeneration: number;
  nightShiftVisibilityGeneration: number;
  nightShiftServerRevision: number;
  nightShiftServerRun: boolean;
  nightShiftClockOffset: number | null;
  nightShiftClockRtt: number;
  nightShiftSettlement: PatrolSettlement | null;
  host: PatrolHooks;
}

export interface PatrolRunState {
  active: boolean;
  wave: number;
  score: number;
  best: number;
  endsAt: number;
  targetSeq: number;
  hearts: number;
  misses: number;
  serverRunToken: string | null;
  serverRunSubmitted: boolean;
  serverRunError: string | null;
}

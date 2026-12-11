// Parlor Patrol socket handlers: the server runs each run's schedule, targets and score; clients only report what they observed.
import crypto from 'crypto';
import { PARLOR_PATROL_ENABLED, PARLOR_PATROL_OFF_MESSAGE } from './accountStore.js';
import { reply } from './socketHandlerSupport.js';
import { PATROL_END_RETENTION_MS, PATROL_PAUSE_LIMIT_MS, patrolRunRetentionExpired, priorPatrolPauseMs } from './patrolRunRetention.js';

import type { AccountStore } from './accountStore.js';
import type { createSocialApi } from './socketSocialApi.js';

type Payload = Record<string, unknown>;
type PatrolHandler = (payload: Payload | undefined, callback: unknown) => unknown;
type PatrolListener = (event: string, handler: PatrolHandler) => unknown;
type PatrolSocket = {
  id: string;
  on?(event: 'disconnect', listener: () => void): unknown;
  emit(event: string, payload: unknown): unknown;
};
type Account = { id: string };
type SocialApi = ReturnType<typeof createSocialApi>;
type Timer = ReturnType<typeof setTimeout>;
type TargetKind = 'helicopter' | 'airplane' | 'beacon' | 'drone';
const PATROL_TARGET_RULES = {
  helicopter: { minimumDuration: 4200, startingDuration: 7600, durationDecay: 260, basePoints: 100, pointsPerWave: 25 },
  airplane: { minimumDuration: 2800, startingDuration: 5000, durationDecay: 180, basePoints: 180, pointsPerWave: 20 },
  beacon: { minimumDuration: 4200, startingDuration: 7600, durationDecay: 260, basePoints: 50, pointsPerWave: 5 },
  drone: { minimumDuration: 3400, startingDuration: 5900, durationDecay: 220, basePoints: 75, pointsPerWave: 10 },
} as const satisfies Record<TargetKind, {
  minimumDuration: number;
  startingDuration: number;
  durationDecay: number;
  basePoints: number;
  pointsPerWave: number;
}>;

const PATROL_TARGET_SPAWN_ORDER = [
  { kind: 'airplane', minimumWave: 4, rollBelow: 0.12 },
  { kind: 'beacon', minimumWave: 3, rollBelow: 0.24 },
  { kind: 'drone', minimumWave: 2, rollBelow: 0.44 },
] as const;

type Target = {
  id: string;
  kind: TargetKind;
  direction: 'left' | 'right';
  lane: number;
  duration: number;
  wave: number;
  deliveryPending: boolean;
  offeredAt: number;
  readyBy: number | null;
  spawnedAt: number | null;
  actionableAt: number | null;
  expiresAt: number | null;
};
type WaveOutcome = { pending: number; missed: boolean };
type EndReason = 'delivery-timeout' | 'no-hearts' | 'finished';
type PatrolRun = {
  token: string;
  accountId: string;
  socketId: string;
  startedAt: number;
  revision: number;
  wave: number;
  waveStartedAt: number;
  waveEndsAt: number;
  spawnIndex: number;
  sequence: number;
  targets: Map<string, Target>;
  waveOutcomes: Map<number, WaveOutcome>;
  clearedCleanWave: boolean;
  score: number;
  hearts: number;
  misses: number;
  pausedAt: number | null;
  pausedTotal: number;
  initialWaiting: boolean;
  ended: boolean;
  endedAt?: number;
  endReason?: EndReason;
  settlementPending?: boolean;
  timer?: Timer;
};
type PatrolSettlement = { success: boolean; retryable?: boolean; best?: number; aceRuns?: number };
type PatrolRecordOutcome = { result: PatrolSettlement; cleanRun: boolean } | { response: unknown };
type Runtime<TAccount extends Account> = {
  accountStore: Pick<AccountStore, 'getAccountSnapshot'> & {
    recordPatrolResult(accountId: string, result: { score: number; misses: number; settlementId: string; cleanRun: boolean }): PatrolSettlement;
  };
  social: Pick<SocialApi, 'allowSocialAction' | 'completedPatrolResult' | 'patrolAchievementCandidates' |
    'patrolRunError' | 'prunePatrolRuns' | 'recordVerifiedAchievement' | 'rememberCompletedPatrolResult'> &
    Partial<Pick<SocialApi, 'reconcilePendingPatrolAchievementSettlements'>> & {
    accountForSocket(socket: PatrolSocket, payload: Payload): TAccount | null;
    patrolRuns: Map<string, PatrolRun>;
  };
};
type Conditions<TAccount extends Account> = {
  restricted(account: TAccount | null): boolean;
  accountDeletionPending: { success: boolean; code: string; error: string };
};

export function registerPatrolSocketHandlers<TAccount extends Account>(
  on: PatrolListener, socket: PatrolSocket, runtime: Runtime<TAccount>, { restricted, accountDeletionPending }: Conditions<TAccount>,
) {
  const { accountStore } = runtime;
  const { accountForSocket, allowSocialAction, completedPatrolResult, patrolAchievementCandidates, patrolRunError, prunePatrolRuns, patrolRuns, recordVerifiedAchievement, rememberCompletedPatrolResult } = runtime.social;

  // The server owns the schedule and each target's one-time outcome. Client
  // messages identify an observed target; they never supply score or misses.
  const PATROL_GRACE_MS = 250;
  const PATROL_EARLY_GRACE_MS = 150;
  const patrolActionTimes: number[] = [];

  function patrolRateAllowed(callback: unknown) {
    const now = Date.now();
    while (patrolActionTimes.length && now - patrolActionTimes[0] >= 10_000) patrolActionTimes.shift();
    if (patrolActionTimes.length >= 80) { reply(callback, { success: false, error: 'Too many patrol actions. Try again shortly.' }); return false; }
    patrolActionTimes.push(now);
    return true;
  }

  socket.on?.('disconnect', () => {
    for (const [token, run] of patrolRuns) {
      if (run.socketId !== socket.id || run.settlementPending) continue;
      clearTimeout(run.timer);
      patrolRuns.delete(token);
    }
  });

  function patrolSnapshot(run: PatrolRun) {
    return { runToken: run.token, revision: ++run.revision, serverTime: Date.now(),
      wave: run.wave, endsAt: run.waveEndsAt, score: run.score, hearts: run.hearts,
      misses: run.misses, targets: [...run.targets.values()], ended: run.ended, endReason: run.endReason || null, paused: run.pausedAt !== null };
  }

  function patrolPush(run: PatrolRun) {
    if (patrolRuns.get(run.token) === run) socket.emit('patrol-state', patrolSnapshot(run));
  }

  function patrolTargetKind(run: PatrolRun, roll: number): TargetKind {
    if (run.wave === 1 && run.spawnIndex === 2) return 'drone';
    for (const { kind, minimumWave, rollBelow } of PATROL_TARGET_SPAWN_ORDER) {
      if (run.wave >= minimumWave && roll < rollBelow) return kind;
    }
    return 'helicopter';
  }

  function patrolTargetDuration(kind: TargetKind, wave: number) {
    const { minimumDuration, startingDuration, durationDecay } = PATROL_TARGET_RULES[kind];
    return Math.max(minimumDuration, startingDuration - wave * durationDecay);
  }

  function patrolTarget(run: PatrolRun, at: number) {
    const roll = Math.random();
    const kind = patrolTargetKind(run, roll);
    const duration = patrolTargetDuration(kind, run.wave);
    const id = crypto.randomBytes(12).toString('base64url');
    const target: Target = { id, kind, direction: run.sequence++ % 2 === 0 ? 'left' : 'right',
      lane: [18, 25, 32, 39, 46, 53, 60][Math.floor(Math.random() * 7)],
      duration, wave: run.wave, deliveryPending: true, offeredAt: at, readyBy: at + 10_000, spawnedAt: null, actionableAt: null, expiresAt: null };
    run.targets.set(id, target);
    const outcome = run.waveOutcomes.get(run.wave) || { pending: 0, missed: false };
    outcome.pending += 1;
    run.waveOutcomes.set(run.wave, outcome);
  }

  function patrolCloseWaves(run: PatrolRun) {
    for (const [wave, outcome] of run.waveOutcomes) {
      if (wave >= run.wave || outcome.pending > 0) continue;
      if (!outcome.missed) run.clearedCleanWave = true;
      run.waveOutcomes.delete(wave);
    }
  }

  function patrolResolveTarget(run: PatrolRun, target: Target, missed: boolean) {
    const outcome = run.waveOutcomes.get(target.wave);
    if (!outcome) return;
    outcome.pending -= 1;
    if (missed) outcome.missed = true;
    patrolCloseWaves(run);
  }

  function patrolNextSpawn(run: PatrolRun) {
    const count = Math.min(6 + run.wave * 2, 24);
    if (run.spawnIndex >= count) return Infinity;
    const interval = run.wave === 1 ? 3000 : Math.max(850, 5000 - run.wave * 220);
    return run.waveStartedAt + run.spawnIndex * interval;
  }

  // Pending targets own a readyBy timestamp. Acknowledging delivery sets
  // the active clocks before any timer can examine the target.
  function patrolTargetDeadline(target: Target) {
    return target.deliveryPending ? target.readyBy! : target.expiresAt! + PATROL_GRACE_MS;
  }

  function patrolNextExpiry(run: PatrolRun) {
    let nextExpiry = Infinity;
    for (const target of run.targets.values()) nextExpiry = Math.min(nextExpiry, patrolTargetDeadline(target));
    return nextExpiry;
  }

  function endPatrolRun(run: PatrolRun, at: number, reason: EndReason) {
    run.ended = true;
    run.endedAt = at;
    run.endReason = reason;
  }

  function patrolAdvanceWave(run: PatrolRun) {
    run.wave += 1;
    patrolCloseWaves(run);
    run.waveStartedAt = run.waveEndsAt;
    run.waveEndsAt += 60_000;
    run.spawnIndex = 0;
  }

  // Ends the run on the first undelivered target past its deadline, or resolves
  // each expired target as a miss and ends the run once hearts run out.
  function patrolExpireTargets(run: PatrolRun, at: number) {
    for (const [id, target] of run.targets) {
      if (patrolTargetDeadline(target) > at) continue;
      if (target.deliveryPending) {
        endPatrolRun(run, at, 'delivery-timeout');
        return;
      }
      run.targets.delete(id);
      patrolResolveTarget(run, target, true);
      if (target.kind !== 'beacon') { run.misses += 1; run.hearts -= 1; }
      if (run.hearts <= 0) {
        run.hearts = 0;
        endPatrolRun(run, at, 'no-hearts');
        return;
      }
    }
  }

  function patrolAdvance(run: PatrolRun, now = Date.now()) {
    if (run.ended || run.pausedAt !== null) return false;
    let changed = false;
    while (!run.ended) {
      const nextSpawn = patrolNextSpawn(run);
      const nextExpiry = patrolNextExpiry(run);
      const next = Math.min(nextSpawn, nextExpiry, run.waveEndsAt);
      if (next > now) break;
      changed = true;
      if (next === nextExpiry) patrolExpireTargets(run, next);
      else if (next === run.waveEndsAt) patrolAdvanceWave(run);
      else {
        patrolTarget(run, nextSpawn);
        run.spawnIndex += 1;
      }
    }
    return changed;
  }

  function patrolTimerDue(run: PatrolRun) {
    if (run.ended) return run.endedAt! + PATROL_END_RETENTION_MS;
    if (run.pausedAt !== null) return run.pausedAt + PATROL_PAUSE_LIMIT_MS - priorPatrolPauseMs(run);
    return Math.min(run.waveEndsAt, patrolNextSpawn(run), patrolNextExpiry(run));
  }

  function patrolTimerFired(run: PatrolRun) {
    if (patrolRuns.get(run.token) !== run) return;
    if (run.ended || run.pausedAt !== null) { patrolRuns.delete(run.token); return; }
    if (patrolAdvance(run)) patrolPush(run);
    patrolArm(run);
  }

  function patrolArm(run: PatrolRun) {
    clearTimeout(run.timer);
    if (patrolRuns.get(run.token) !== run) return;
    const due = patrolTimerDue(run);
    run.timer = setTimeout(() => patrolTimerFired(run), Math.max(1, due - Date.now()));
    run.timer.unref?.();
  }

  // A pause that would push the run past its total allowance has expired.
  function patrolPauseExhausted(run: PatrolRun, delta: number) {
    return priorPatrolPauseMs(run) + delta >= PATROL_PAUSE_LIMIT_MS;
  }

  // Moves every run clock forward by the paused interval so the run resumes where it stopped.
  function shiftPatrolClocks(run: PatrolRun, delta: number) {
    run.waveStartedAt += delta;
    run.waveEndsAt += delta;
    for (const target of run.targets.values()) {
      target.offeredAt += delta;
      if (target.deliveryPending) target.readyBy! += delta;
      else { target.spawnedAt! += delta; target.actionableAt! += delta; target.expiresAt! += delta; }
    }
  }

  function patrolGet(payload: Payload, callback: unknown) {
    const account = accountForSocket(socket, payload);
    const token = String(payload.runToken || '').trim();
    const invalid = patrolRunError(socket.id, account, token);
    if (invalid) { reply(callback, { success: false, error: invalid }); return null; }
    // An account with a pending deletion takes no writes, and a patrol run ends in one (score, achievements).
    if (restricted(account)) { reply(callback, accountDeletionPending); return null; }
    // patrolRunError has just checked the account and run on this tick.
    const run = patrolRuns.get(token)!;
    if (patrolRunRetentionExpired(run, Date.now())) {
      clearTimeout(run.timer);
      patrolRuns.delete(token);
      reply(callback, { success: false, error: 'That patrol run expired.' });
      return null;
    }
    return { account: account!, run };
  }

  on('start-patrol-run', (payload = {}, callback) => {
    if (!PARLOR_PATROL_ENABLED) return reply(callback, { success: false, error: PARLOR_PATROL_OFF_MESSAGE });
    const account = accountForSocket(socket, payload);
    if (!account) return reply(callback, { success: false, error: 'Sign in to sync Parlor Patrol achievements.' });
    if (restricted(account)) return reply(callback, accountDeletionPending);
    if (!allowSocialAction(account.id, 'patrol-run')) return reply(callback, { success: false, error: 'Too many patrol runs. Try again in a minute.' });
    prunePatrolRuns();
    for (const [token, previous] of patrolRuns) {
      if (previous.socketId === socket.id && !previous.settlementPending) { clearTimeout(previous.timer); patrolRuns.delete(token); }
    }
    if ([...patrolRuns.values()].some(run => run.accountId === account.id)) return reply(callback, { success: false, error: 'A patrol is already active on another connection.' });
    if (patrolRuns.size >= 2000) return reply(callback, { success: false, error: 'Patrol is busy. Try again shortly.' });
    const token = crypto.randomBytes(24).toString('base64url');
    const now = Date.now();
    const run: PatrolRun = { token, accountId: account.id, socketId: socket.id, startedAt: now, revision: 0,
      wave: 1, waveStartedAt: now, waveEndsAt: now + 60_000, spawnIndex: 0, sequence: 0,
      targets: new Map(), waveOutcomes: new Map(), clearedCleanWave: false, score: 0, hearts: 3, misses: 0, pausedAt: now, pausedTotal: 0, initialWaiting: true, ended: false };
    patrolRuns.set(token, run);
    patrolArm(run);
    return reply(callback, { success: true, ...patrolSnapshot(run) });
  });

  on('ready-patrol-target', (payload = {}, callback) => {
    if (!PARLOR_PATROL_ENABLED) return reply(callback, { success: false, error: PARLOR_PATROL_OFF_MESSAGE });
    if (!patrolRateAllowed(callback)) return;
    const context = patrolGet(payload, callback);
    if (!context) return;
    const { run } = context;
    if (patrolAdvance(run)) patrolPush(run);
    const target = run.targets.get(String(payload.targetId || ''));
    const now = Date.now();
    if (run.ended || run.pausedAt !== null || !target) {
      patrolArm(run);
      return reply(callback, { success: false, error: 'That target is no longer available.' });
    }
    if (target.deliveryPending) {
      const visibleAt = target.offeredAt + Math.round(target.duration * 0.16);
      if (now < visibleAt - PATROL_EARLY_GRACE_MS) return reply(callback, { success: false, error: 'That target is not ready yet.' });
      target.deliveryPending = false;
      target.spawnedAt = now - Math.round(target.duration * 0.16);
      target.actionableAt = now;
      target.expiresAt = target.spawnedAt + target.duration;
      target.readyBy = null;
    }
    patrolArm(run);
    return reply(callback, { success: true, ...patrolSnapshot(run) });
  });

  function patrolTargetCanBeHit(run: PatrolRun, target: Target | undefined): target is Target {
    if (run.ended) return false;
    if (run.pausedAt !== null) return false;
    if (!target) return false;
    if (target.deliveryPending) return false;
    if (Date.now() < target.actionableAt! - PATROL_EARLY_GRACE_MS) return false;
    if (Date.now() > target.expiresAt! + PATROL_GRACE_MS) return false;
    return true;
  }

  function patrolHitPoints(target: Target) {
    const { basePoints, pointsPerWave } = PATROL_TARGET_RULES[target.kind];
    return basePoints + target.wave * pointsPerWave;
  }

  on('hit-patrol-target', (payload = {}, callback) => {
    if (!PARLOR_PATROL_ENABLED) return reply(callback, { success: false, error: PARLOR_PATROL_OFF_MESSAGE });
    if (!patrolRateAllowed(callback)) return;
    const context = patrolGet(payload, callback);
    if (!context) return;
    const { run } = context;
    if (patrolAdvance(run)) patrolPush(run);
    const target = run.targets.get(String(payload.targetId || ''));
    if (!patrolTargetCanBeHit(run, target)) {
      patrolArm(run);
      return reply(callback, { success: false, error: 'That target is no longer available.' });
    }
    run.targets.delete(target.id);
    patrolResolveTarget(run, target, false);
    const points = patrolHitPoints(target);
    run.score = Math.min(Number.MAX_SAFE_INTEGER, run.score + points);
    const snapshot = patrolSnapshot(run);
    patrolArm(run);
    return reply(callback, { success: true, ...snapshot, targetId: target.id, outcome: 'hit', remainingHP: 0, points });
  });

  on('pause-patrol-run', (payload = {}, callback) => {
    if (!PARLOR_PATROL_ENABLED) return reply(callback, { success: false, error: PARLOR_PATROL_OFF_MESSAGE });
    if (!patrolRateAllowed(callback)) return;
    const context = patrolGet(payload, callback);
    if (!context) return;
    const { run } = context;
    patrolAdvance(run);
    if (!run.ended && run.pausedAt === null) {
      if (run.pausedTotal >= PATROL_PAUSE_LIMIT_MS) return reply(callback, { success: false, error: 'This patrol has used its pause time.' });
      run.pausedAt = Date.now();
    }
    patrolArm(run);
    return reply(callback, { success: true, ...patrolSnapshot(run) });
  });

  on('resume-patrol-run', (payload = {}, callback) => {
    if (!PARLOR_PATROL_ENABLED) return reply(callback, { success: false, error: PARLOR_PATROL_OFF_MESSAGE });
    if (!patrolRateAllowed(callback)) return;
    const context = patrolGet(payload, callback);
    if (!context) return;
    const { run } = context;
    if (run.pausedAt !== null) {
      const delta = Date.now() - run.pausedAt;
      if (patrolPauseExhausted(run, delta)) {
        clearTimeout(run.timer);
        patrolRuns.delete(run.token);
        return reply(callback, { success: false, error: 'That paused patrol run expired.' });
      }
      if (!run.initialWaiting) run.pausedTotal += delta;
      run.initialWaiting = false;
      shiftPatrolClocks(run, delta);
      run.pausedAt = null;
      patrolAdvance(run);
    }
    patrolArm(run);
    return reply(callback, { success: true, ...patrolSnapshot(run) });
  });

  function preparePatrolFinish(run: PatrolRun) {
    if (!run.ended) {
      run.ended = true;
      run.endedAt = Date.now();
      run.endReason = 'finished';
    }
    run.pausedAt = null;
    run.settlementPending = true;
    patrolArm(run);
  }

  function recordPatrolFinish(account: TAccount, run: PatrolRun): PatrolRecordOutcome {
    const cleanRun = run.hearts === 0 && run.clearedCleanWave;
    let result: PatrolSettlement;
    try {
      result = accountStore.recordPatrolResult(account.id, {
        score: run.score,
        misses: run.misses,
        settlementId: run.token,
        cleanRun
      });
    } catch (error) {
      console.error('Patrol score settlement failed:', (error as { message?: unknown } | null)?.message || 'unknown error');
      run.endedAt = Date.now();
      patrolArm(run);
      return { response: { success: false, retryable: true, error: 'Could not save this patrol. Please try again.' } };
    }
    if (result.success) return { result, cleanRun };
    if (result.retryable) {
      run.endedAt = Date.now();
      patrolArm(run);
      return { response: result };
    }
    clearTimeout(run.timer);
    patrolRuns.delete(run.token);
    return { response: result };
  }

  function completePatrolFinish(account: TAccount, run: PatrolRun, result: PatrolSettlement, cleanRun: boolean, callback: unknown) {
    clearTimeout(run.timer);
    patrolRuns.delete(run.token);
    const candidates = patrolAchievementCandidates(account, run.score, { ...result, cleanRun });
    candidates.forEach(candidate => {
      try { recordVerifiedAchievement(candidate, `patrol_${run.token}`); }
      catch (error) { console.error('Patrol achievement settlement failed:', (error as { message?: unknown } | null)?.message || 'unknown error'); }
    });
    try { runtime.social.reconcilePendingPatrolAchievementSettlements?.(account.id); }
    catch (error) { console.error('Patrol achievement journal reconciliation failed:', (error as { message?: unknown } | null)?.message || 'unknown error'); }
    const response = { success: true, score: run.score, misses: run.misses, best: result.best, aceRuns: result.aceRuns };
    rememberCompletedPatrolResult(account.id, run.token, response);
    const snapshot = accountStore.getAccountSnapshot(account.id);
    if (snapshot) socket.emit('account-sync', { account: snapshot });
    return reply(callback, response);
  }

  on('finish-patrol-run', (payload = {}, callback) => {
    if (!PARLOR_PATROL_ENABLED) return reply(callback, { success: false, error: PARLOR_PATROL_OFF_MESSAGE });
    const retryAccount = accountForSocket(socket, payload);
    const retryToken = String(payload.runToken || '').trim();
    const completed = retryAccount && completedPatrolResult(retryAccount.id, retryToken);
    if (completed) return reply(callback, completed);
    const context = patrolGet(payload, callback);
    if (!context) return;
    const { account, run } = context;
    patrolAdvance(run);
    preparePatrolFinish(run);
    const outcome = recordPatrolFinish(account, run);
    if ('response' in outcome) return reply(callback, outcome.response);
    return completePatrolFinish(account, run, outcome.result, outcome.cleanRun, callback);
  });
}

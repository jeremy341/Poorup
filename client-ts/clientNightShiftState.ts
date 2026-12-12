// Night Shift shared state: the run record, target and offer maps, and the
// tuning constants. The other Night Shift modules read and write this one copy
// of the run through nightRun, so there is no second source of truth.

import type { GuestWave, PatrolHooks, PatrolRuntime, PatrolRunState, ServerGateTimers, ServerOfferTimers, TargetTimers } from "./clientNightShiftTypes.js";

export const nightRun: PatrolRuntime = {
  nightShiftWaveTimer: null,
  nightShiftTickTimer: null,
  nightShiftStartTimer: null,
  nightShiftResultTimer: null,
  nightShiftResultEndsAt: 0,
  nightShiftSpawnTimers: [],
  nightShiftWaveHeld: false,
  nightShiftGuestCleanWave: false,
  nightShiftPausedAt: 0,
  nightShiftSuppressSnapshot: false,
  nightShiftGeneration: 0,
  nightShiftVisibilityGeneration: 0,
  nightShiftServerRevision: 0,
  nightShiftServerRun: false,
  nightShiftClockOffset: null,
  nightShiftClockRtt: Infinity,
  nightShiftSettlement: null,
  // The actual entry supplies collaborators through configureNightShift before any run.
  host: {} as PatrolHooks,
};
export const NIGHT_SHIFT_WAVE_MS = 60000;
export const NIGHT_SHIFT_START_HEARTS = 3;
export const NIGHT_SHIFT_BEST_KEY = "poorup.night-shift.best.v1";
export const nightShiftTargetTimers = new Map<string, TargetTimers>();
export const nightShiftServerGates = new Map<string, ServerGateTimers>();
export const nightShiftServerOffers = new Map<string, ServerOfferTimers>();
export const nightShiftGuestWaves = new Map<number, GuestWave>();
export const nightShiftState: PatrolRunState = { active: false, wave: 0, score: 0, best: 0, endsAt: 0, targetSeq: 0, hearts: NIGHT_SHIFT_START_HEARTS, misses: 0, serverRunToken: null, serverRunSubmitted: false, serverRunError: null };

try { nightShiftState.best = Number(localStorage.getItem(NIGHT_SHIFT_BEST_KEY)) || 0; } catch { /* storage unavailable */ }

import type { PatrolTargetPresentation } from "./clientNightShiftTypes.js";

// Browser view of the existing packet. Delivery-pending offers don't yet have
// server-authored timings. Active targets supply the current strike window.
export type PatrolServerTarget = Omit<PatrolTargetPresentation, "spawnedAt" | "duration"> & {
  readonly duration: number;
  readonly spawnedAt: number | null;
  readonly actionableAt: number | null;
  readonly expiresAt: number | null;
};

export interface PatrolSnapshot {
  readonly runToken: string | null;
  readonly revision: number;
  readonly serverTime: number;
  readonly wave: number;
  readonly score: number;
  readonly hearts: number;
  readonly misses: number;
  readonly endsAt: number;
  readonly targets?: readonly PatrolServerTarget[];
  readonly ended?: boolean;
  readonly paused?: boolean;
  readonly endReason?: string | null;
}

// A refusal or a finish acknowledgement need not carry the full projection.
export type PatrolReply = Partial<PatrolSnapshot> & {
  readonly success?: boolean;
  readonly error?: unknown;
  readonly best?: unknown;
  readonly retryable?: boolean;
};

export type PatrolVisibilityEvent = "pause-patrol-run" | "resume-patrol-run";

export interface PendingPatrolRecord {
  readonly accountId: string;
  readonly runToken: string;
  readonly createdAt: number;
  readonly expiresAt: unknown;
}

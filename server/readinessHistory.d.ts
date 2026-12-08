export const DEFAULT_SAMPLE_MS: number;
export type ReadinessHistory = {
  bindSampler(read: () => object): void;
  snapshot(): { sampleIntervalMs: number; processStartedAt: string | null } & Record<string, unknown>;
  start(): void;
  stop(): void;
};
export function createReadinessHistory(options?: { intervalMs?: number }): ReadinessHistory;
export function readReadinessSampleMs(env?: NodeJS.ProcessEnv): number;

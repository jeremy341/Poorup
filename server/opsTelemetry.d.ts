export type OpsTelemetry = {
  processInfo(): { processStartedAt: string; uptimeSeconds: number };
  joinFunnel(): object;
  rateLimits(): object;
};
export function createOpsTelemetry(): OpsTelemetry;
export function setOpsTelemetry(telemetry: OpsTelemetry | null): void;
export function noteRateLimit(limiter: string, family: string): void;
export function noteRoomCreated(room: object): void;
export function noteRoundStarted(room: object): void;
export function noteJoinRejection(error: unknown, code?: string): void;
export function noteJoinSuccess(): void;
export function noteReconnect(outcome: 'recovered_within_grace' | 'grace_expired'): void;

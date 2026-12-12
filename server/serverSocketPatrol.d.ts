import type { Listener } from './typed-src/socketEventListener.js';
export function registerPatrolSocketHandlers<TAccount>(on: Listener, socket: unknown, runtime: unknown, conditions: {
  restricted(account: TAccount | null): boolean;
  accountDeletionPending: { success: boolean; code: string; error: string };
}): void;

export type InactiveReason = 'hidden' | 'idle';
export type Presence = {
  state?: string;
  reason?: InactiveReason;
  inactiveSince?: number | null;
  inactiveUntil?: number | null;
  source?: 'server-idle';
};
type PresencePlayer = { isBot?: boolean; bankrupt?: boolean; disconnected?: boolean; presence?: Presence | null };
type PresenceSignal = { reason?: unknown; now?: unknown; stale?: boolean };
type UpdatedPresence<T> = Omit<T, 'presence'> & { presence: Presence };

export const IDLE_INPUT_GRACE_MS = 30_000;
export const PLAYER_INACTIVITY_REMOVAL_MS = 180_000;

// A seat that can still act or receive money: not bankrupt, not disconnected.
export function isLivePlayer(player: PresencePlayer | null | undefined) {
  if (!player) return false;
  if (player.bankrupt) return false;
  return !player.disconnected;
}

const validReasons = new Set<unknown>(['hidden', 'idle']);
const isInactiveReason = (reason: unknown): reason is InactiveReason => validReasons.has(reason);
const isFiniteClock = (timestamp: unknown): timestamp is number => Number.isFinite(timestamp);

function isTrackableHuman(player: PresencePlayer | null | undefined, stale: boolean): player is PresencePlayer {
  return Boolean(player && !player.isBot && !stale);
}

export function markPlayerInactive<T extends PresencePlayer | null | undefined>(player: T, { reason, now, stale = false }: PresenceSignal = {}): T | UpdatedPresence<NonNullable<T>> {
  if (!isTrackableHuman(player, stale) || !isInactiveReason(reason) || !isFiniteClock(now)) return player;
  const current = player.presence;
  if (current?.state === 'inactive') return player;
  return {
    ...player,
    presence: {
      state: 'inactive',
      reason,
      inactiveSince: now,
      inactiveUntil: now + PLAYER_INACTIVITY_REMOVAL_MS,
    },
  };
}

export function markPlayerActive<T extends PresencePlayer | null | undefined>(player: T): T | UpdatedPresence<NonNullable<T>> {
  if (!isTrackableHuman(player, false) || player.presence?.state === 'active') return player;
  return {
    ...player,
    presence: { state: 'active', inactiveSince: null, inactiveUntil: null },
  };
}

export function isPlayerPresenceExpired(player: PresencePlayer | null | undefined, now: number) {
  return Boolean(
    player &&
    !player.isBot &&
    player.presence?.state === 'inactive' &&
    isFiniteClock(player.presence.inactiveUntil) &&
    Number.isFinite(now) &&
    now >= player.presence.inactiveUntil,
  );
}

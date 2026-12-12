export const IDLE_INPUT_GRACE_MS = 30_000;
export const PLAYER_INACTIVITY_REMOVAL_MS = 180_000;
// A seat that can still act or receive money: not bankrupt, not disconnected.
export function isLivePlayer(player) {
    if (!player)
        return false;
    if (player.bankrupt)
        return false;
    return !player.disconnected;
}
const validReasons = new Set(['hidden', 'idle']);
const isInactiveReason = (reason) => validReasons.has(reason);
const isFiniteClock = (timestamp) => Number.isFinite(timestamp);
function isTrackableHuman(player, stale) {
    return Boolean(player && !player.isBot && !stale);
}
export function markPlayerInactive(player, { reason, now, stale = false } = {}) {
    if (!isTrackableHuman(player, stale) || !isInactiveReason(reason) || !isFiniteClock(now))
        return player;
    const current = player.presence;
    if (current?.state === 'inactive')
        return player;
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
export function markPlayerActive(player) {
    if (!isTrackableHuman(player, false) || player.presence?.state === 'active')
        return player;
    return {
        ...player,
        presence: { state: 'active', inactiveSince: null, inactiveUntil: null },
    };
}
export function isPlayerPresenceExpired(player, now) {
    return Boolean(player &&
        !player.isBot &&
        player.presence?.state === 'inactive' &&
        isFiniteClock(player.presence.inactiveUntil) &&
        Number.isFinite(now) &&
        now >= player.presence.inactiveUntil);
}

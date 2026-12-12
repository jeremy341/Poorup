// Generated from client-v2/src/gameplay; do not edit.
export const URGENT_MS = 30_000;
const VISIBLE_IDLE_MS = 30_000;
const INPUT_EVENTS = ['pointermove', 'mousemove', 'keydown', 'click', 'touchstart'];
export function createPresenceMonitor({ document = globalThis.document, window = globalThis.window, emit = () => { }, schedule = setTimeout, cancel = clearTimeout, idleMs = VISIBLE_IDLE_MS, } = {}) {
    if (!document || !window)
        throw new TypeError('A document and window are required');
    let presence = 'active';
    let idleTimer = null;
    let destroyed = false;
    function stopIdleTimer() {
        if (idleTimer !== null)
            cancel(idleTimer);
        idleTimer = null;
    }
    function transition(packet) {
        if (destroyed || presence === packet.state)
            return;
        presence = packet.state;
        emit('player-presence', packet);
    }
    function startIdleTimer() {
        stopIdleTimer();
        if (document.visibilityState !== 'visible')
            return;
        idleTimer = schedule(() => {
            idleTimer = null;
            if (document.visibilityState === 'visible')
                transition({ state: 'inactive', reason: 'idle' });
        }, idleMs);
    }
    function onActivity() {
        if (document.visibilityState !== 'visible')
            return;
        transition({ state: 'active' });
        startIdleTimer();
    }
    function onVisibilityChange() {
        if (document.visibilityState === 'hidden') {
            stopIdleTimer();
            transition({ state: 'inactive', reason: 'hidden' });
            return;
        }
        transition({ state: 'active' });
        startIdleTimer();
    }
    document.addEventListener('visibilitychange', onVisibilityChange);
    for (const eventName of INPUT_EVENTS)
        window.addEventListener(eventName, onActivity, { passive: true });
    if (document.visibilityState === 'visible')
        startIdleTimer();
    else
        transition({ state: 'inactive', reason: 'hidden' });
    return {
        destroy() {
            if (destroyed)
                return;
            destroyed = true;
            stopIdleTimer();
            document.removeEventListener('visibilitychange', onVisibilityChange);
            for (const eventName of INPUT_EVENTS)
                window.removeEventListener(eventName, onActivity);
        },
        getState() { return presence; },
    };
}
export function formatInactiveTime(milliseconds) {
    const seconds = Math.max(0, Math.ceil(Number(milliseconds) / 1000) || 0);
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
function inactivePlayerId(player) {
    return String(player.serverId || player.id || player.name || 'player');
}
// Both countdown renderers use the same server deadline.
export function inactiveBadgeModel(player) {
    if (!player || player.isBot || player.presence?.state !== 'inactive')
        return null;
    const deadline = Number(player.presence.inactiveUntil);
    return Number.isFinite(deadline) ? { playerId: inactivePlayerId(player), deadline } : null;
}
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
function escapeText(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => ESCAPES[character] ?? character);
}
export function inactiveBadgeHTML(player, serverNow) {
    const badge = inactiveBadgeModel(player);
    if (!badge)
        return '';
    const remaining = Math.max(0, badge.deadline - Number(serverNow));
    const urgent = remaining <= URGENT_MS ? 'true' : 'false';
    const time = formatInactiveTime(remaining);
    return `<span class="player-row-timer" data-timer-player="${escapeText(badge.playerId)}" data-urgent="${urgent}" role="timer" title="${escapeText(player.name)} is inactive and will be removed when this reaches 0:00" aria-label="${escapeText(player.name)} inactive, ${time} left">${time}</span>`;
}
export function createInactivityUi({ listHost, document = globalThis.document, announcementHost = document?.querySelector?.('#inactivity-announcements'), now = Date.now, schedule = setTimeout, cancel = clearTimeout, } = {}) {
    let players = [];
    let serverOffset = 0;
    let tickTimer = null;
    let lastStates = new Map();
    function stop() {
        if (tickTimer !== null)
            cancel(tickTimer);
        tickTimer = null;
    }
    function inactivePlayers() {
        const currentTime = now() + serverOffset;
        return players.flatMap(player => {
            const badge = inactiveBadgeModel(player);
            return badge ? [{ id: badge.playerId, name: String(player.name || 'Player'), until: badge.deadline,
                    remainingMs: Math.max(0, badge.deadline - currentTime) }] : [];
        }).sort((a, b) => a.until - b.until);
    }
    function refreshBadges(inactive) {
        if (listHost?.querySelectorAll) {
            const byId = new Map(inactive.map(player => [player.id, player]));
            for (const badge of listHost.querySelectorAll('[data-timer-player]')) {
                const player = badge.dataset.timerPlayer === undefined ? undefined : byId.get(badge.dataset.timerPlayer);
                if (!player)
                    continue;
                badge.textContent = formatInactiveTime(player.remainingMs);
                badge.dataset.urgent = player.remainingMs <= URGENT_MS ? 'true' : 'false';
            }
        }
    }
    function announceChanges(inactive) {
        const states = new Map(inactive.map(player => [player.id, player.name]));
        const transitions = [];
        for (const [id, name] of states)
            if (!lastStates.has(id))
                transitions.push(`${name} is inactive`);
        for (const [id, name] of lastStates)
            if (!states.has(id))
                transitions.push(`${name} is active again`);
        lastStates = states;
        if (transitions.length && announcementHost)
            announcementHost.textContent = transitions.join('. ');
    }
    function render() {
        stop();
        const inactive = inactivePlayers();
        refreshBadges(inactive);
        announceChanges(inactive);
        // React owns its rail's badge repaint; this consumer only announces there.
        if (listHost && inactive.length)
            tickTimer = schedule(render, 1000);
    }
    return {
        update(nextPlayers, serverTime) {
            players = Array.isArray(nextPlayers) ? nextPlayers : [];
            if (Number.isFinite(Number(serverTime)) && Number(serverTime) > 0)
                serverOffset = Number(serverTime) - now();
            render();
        },
        destroy() {
            stop();
            players = [];
            if (announcementHost)
                announcementHost.textContent = '';
            lastStates.clear();
        },
    };
}
export function createRoomPresenceLifecycle(state, hooks) {
    let monitor = null;
    let inactivity = null;
    const now = hooks.now ?? (() => Date.now());
    function currentServerTime() {
        return now() + (Number(state.serverTimeOffset) || 0);
    }
    function syncRoomPresenceUi() {
        if (state.phase === 'home' || !state.roomCode || !state.roomPlayerId) {
            if (!monitor && !inactivity)
                return;
            monitor?.destroy();
            monitor = null;
            inactivity?.destroy();
            inactivity = null;
            hooks.syncVoteKick(null, [], now());
            return;
        }
        monitor ??= hooks.monitor({ emit: hooks.emit });
        inactivity ??= hooks.inactivity();
        const serverTime = currentServerTime();
        // Inactivity labels are only present once the game starts, not in the lobby.
        inactivity.update(state.phase === 'playing' ? state.players : [], serverTime);
        hooks.syncVoteKick(state.voteKick || null, state.players, serverTime);
    }
    return { currentServerTime, syncRoomPresenceUi };
}

const ROOM_ENTRY_ACK_TIMEOUT_MS = 4000;
const ROOM_ENTRY_ACK_RETRIES = 2;
export function sendRoomEntryWithRetries({ emit, event, payload, onResponse, onTimeout, timeoutMs = ROOM_ENTRY_ACK_TIMEOUT_MS, maxRetries = ROOM_ENTRY_ACK_RETRIES, schedule = setTimeout, cancel = clearTimeout, }) {
    let active = true;
    let retries = 0;
    let timer = null;
    const stopTimer = () => {
        if (timer !== null)
            cancel(timer);
        timer = null;
    };
    const finish = (response) => {
        if (!active)
            return;
        active = false;
        stopTimer();
        onResponse(response);
    };
    const send = () => {
        timer = schedule(() => {
            if (!active)
                return;
            timer = null;
            if (retries < maxRetries) {
                retries += 1;
                send();
                return;
            }
            active = false;
            onTimeout();
        }, timeoutMs);
        emit(event, payload, finish);
    };
    send();
    return {
        cancel() {
            if (!active)
                return;
            active = false;
            stopTimer();
        },
    };
}
export function roomEntryAckFromSnapshot(snapshot, clientId) {
    const room = snapshot?.room;
    const players = snapshotPlayers(snapshot);
    const player = players.find(candidate => candidate?.clientId === clientId);
    if (!room || !player)
        return null;
    return {
        success: true,
        created: true,
        roomCode: Object.prototype.hasOwnProperty.call(room, "roomCode") ? room.roomCode : null,
        visibility: room.visibility === "public" ? "public" : "private",
        hostId: room.hostId || null,
        playerId: player.id || player.roomPlayerId || null,
        bots: players.filter(candidate => candidate?.isBot).length,
    };
}
function snapshotPlayers(snapshot) {
    const gamePlayers = snapshot?.game?.players;
    if (Array.isArray(gamePlayers))
        return gamePlayers;
    return Array.isArray(snapshot?.room?.players) ? snapshot.room.players : [];
}
function isOpenQuickTableRoom(room) {
    const seats = Number(room?.seats);
    const cap = Number(room?.cap);
    const surface = `${room?.visibility || ""}:${room?.state || ""}`;
    return surface === "public:open" && Boolean(room?.roomId) && Number.isFinite(seats) && Number.isFinite(cap) && seats < cap;
}
/**
 * Prefer the nearest-full public table. The authoritative server still checks
 * each join. Tie breaks are stable across different directory response order.
 */
export function chooseQuickTableRoom(rooms = []) {
    const candidates = Array.isArray(rooms) ? rooms : [];
    return candidates.filter(isOpenQuickTableRoom).sort((a, b) => {
        const openA = Number(a.cap) - Number(a.seats);
        const openB = Number(b.cap) - Number(b.seats);
        return openA - openB || String(a.roomId).localeCompare(String(b.roomId));
    });
}

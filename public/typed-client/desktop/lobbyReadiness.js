// LOBBY READINESS (client): who still has to press Ready before the host can start. This is table-seat agreement, not the
// server health gate. The server owns the rule (start-game is refused until every connected human guest is ready; computer seats
// and the host count as ready, and a rematch is exempt), so this module only describes it: the guest toggle, the host's pending
// list and the Start Round gate. The view is a pure function of the synced seats so it is cheap to test.
function isHostSeat(player, hostId) {
    return Boolean(player && (player.isHost || (player.serverId && player.serverId === hostId)));
}
function readinessFlags(me, phase, hostId) {
    const lobby = phase === "lobby" && Boolean(me);
    const meHost = isHostSeat(me, hostId);
    return {
        lobby,
        isHost: lobby && meHost,
        isGuest: lobby && !meHost && !me?.bot,
        mine: Boolean(me?.ready),
    };
}
function readyGuests(seats, hostId) {
    return seats.filter(seat => !seat.bot && !isHostSeat(seat, hostId) && seat.online !== false);
}
export function readinessView(players, { phase, hostId = null } = {}) {
    const seats = Array.isArray(players) ? players : [];
    const me = seats[0] || null;
    const flags = readinessFlags(me, phase, hostId);
    const guests = flags.lobby ? readyGuests(seats, hostId) : [];
    const pending = guests.filter((seat) => !seat.ready);
    return {
        ...flags,
        guestCount: guests.length,
        pendingNames: pending.map(seat => seat.name || "PLAYER"),
    };
}
function hostReadinessCopy({ pendingNames, guestCount }) {
    if (!pendingNames.length) {
        return { note: guestCount ? "ALL PLAYERS READY." : "", startLabel: "Start Round", startBlocked: false };
    }
    return { note: `WAITING FOR READY: ${pendingNames.join(", ")}`, startLabel: "Waiting for Players", startBlocked: true };
}
function guestReadinessNote({ mine, pendingNames }) {
    if (!mine)
        return "PRESS READY SO THE HOST CAN START.";
    if (!pendingNames.length)
        return "YOU ARE READY. THE HOST STARTS THE ROUND.";
    return `YOU ARE READY. WAITING FOR: ${pendingNames.join(", ")}`;
}
export function readinessCopy(view) {
    if (view.isHost)
        return hostReadinessCopy(view);
    if (!view.isGuest)
        return { note: "", startLabel: null, startBlocked: false };
    return {
        note: guestReadinessNote(view),
        readyLabel: view.mine ? "Ready · tap to cancel" : "I'm Ready",
        startLabel: "Host Starts Round",
        startBlocked: true,
    };
}
export function renderLobbyReadiness(doc, view, locked) {
    const copy = readinessCopy(view);
    const showReady = view.isGuest && !locked;
    const ready = doc.querySelector("#lobby-ready-btn");
    const label = ready?.querySelector(".t-label");
    ready?.classList.toggle("is-hidden", !showReady);
    ready?.setAttribute("aria-pressed", String(view.mine));
    if (showReady && label)
        label.textContent = copy.readyLabel || "I'm Ready";
    const note = doc.querySelector("#lobby-ready-note");
    if (note) {
        const text = locked || !view.lobby ? "" : copy.note;
        note.textContent = text;
        note.classList.toggle("is-hidden", !text);
    }
    return copy;
}

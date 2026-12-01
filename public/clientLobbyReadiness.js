// LOBBY READINESS (client): who still has to press Ready before the host can start. This is table-seat agreement, not the
// server health gate. The server owns the rule (start-game is refused until every connected human guest is ready; computer seats
// and the host count as ready, and a rematch is exempt), so this module only describes it: the guest toggle, the host's pending
// list and the Start Round gate. The view is a pure function of the synced seats so it is cheap to test.

function isHostSeat(player, hostId) {
  return Boolean(player && (player.isHost || (player.serverId && player.serverId === hostId)));
}

export function readinessView(players, { phase, hostId = null } = {}) {
  const seats = Array.isArray(players) ? players : [];
  const me = seats[0] || null;
  const lobby = phase === "lobby" && Boolean(me);
  const meHost = isHostSeat(me, hostId);
  const guests = lobby ? seats.filter((seat) => !seat.bot && !isHostSeat(seat, hostId) && seat.online !== false) : [];
  const pending = guests.filter((seat) => !seat.ready);
  return {
    lobby,
    isHost: lobby && meHost,
    isGuest: lobby && !meHost && !me.bot,
    mine: Boolean(me?.ready),
    guestCount: guests.length,
    pendingNames: pending.map((seat) => seat.name),
  };
}

export function readinessCopy(view) {
  const waiting = view.pendingNames.join(", ");
  if (view.isHost) {
    if (view.pendingNames.length) return { note: `WAITING FOR READY: ${waiting}`, startLabel: "Waiting for Players", startBlocked: true };
    return { note: view.guestCount ? "ALL PLAYERS READY." : "", startLabel: "Start Round", startBlocked: false };
  }
  if (view.isGuest) {
    const others = view.pendingNames.length - (view.mine ? 0 : 1);
    let note = "PRESS READY SO THE HOST CAN START.";
    if (view.mine) note = others > 0 ? `YOU ARE READY. WAITING FOR: ${waiting}` : "YOU ARE READY. THE HOST STARTS THE ROUND.";
    return {
      note,
      readyLabel: view.mine ? "Ready · tap to cancel" : "I'm Ready",
      startLabel: "Host Starts Round",
      startBlocked: true,
    };
  }
  return { note: "", startLabel: null, startBlocked: false };
}

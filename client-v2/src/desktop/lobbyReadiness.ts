// LOBBY READINESS (client): who still has to press Ready before the host can start. This is table-seat agreement, not the
// server health gate. The server owns the rule (start-game is refused until every connected human guest is ready; computer seats
// and the host count as ready, and a rematch is exempt), so this module only describes it: the guest toggle, the host's pending
// list and the Start Round gate. The view is a pure function of the synced seats so it is cheap to test.

export interface ReadinessSeat {
  readonly name?: string;
  readonly isHost?: boolean;
  readonly serverId?: string;
  readonly online?: boolean;
  readonly bot?: boolean;
  readonly ready?: boolean;
}

function isHostSeat(player: ReadinessSeat | null, hostId: string | null) {
  return Boolean(player && (player.isHost || (player.serverId && player.serverId === hostId)));
}

function readinessFlags(me: ReadinessSeat | null, phase: string | undefined, hostId: string | null) {
  const lobby = phase === "lobby" && Boolean(me);
  const meHost = isHostSeat(me, hostId);
  return {
    lobby,
    isHost: lobby && meHost,
    isGuest: lobby && !meHost && !me?.bot,
    mine: Boolean(me?.ready),
  };
}

function readyGuests(seats: readonly ReadinessSeat[], hostId: string | null) {
  return seats.filter(seat => !seat.bot && !isHostSeat(seat, hostId) && seat.online !== false);
}

export function readinessView(players: readonly ReadinessSeat[] | null | undefined, { phase, hostId = null }: { phase?: string; hostId?: string | null } = {}) {
  const seats: readonly ReadinessSeat[] = Array.isArray(players) ? players : [];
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

type ReadinessView = ReturnType<typeof readinessView>;
type ReadinessCopy = {
  note: string;
  startLabel: string | null;
  startBlocked: boolean;
  readyLabel?: string;
};

function hostReadinessCopy({ pendingNames, guestCount }: Pick<ReadinessView, "pendingNames" | "guestCount">) {
  if (!pendingNames.length) {
    return { note: guestCount ? "ALL PLAYERS READY." : "", startLabel: "Start Round", startBlocked: false };
  }
  return { note: `WAITING FOR READY: ${pendingNames.join(", ")}`, startLabel: "Waiting for Players", startBlocked: true };
}

function guestReadinessNote({ mine, pendingNames }: Pick<ReadinessView, "mine" | "pendingNames">) {
  if (!mine) return "PRESS READY SO THE HOST CAN START.";
  if (!pendingNames.length) return "YOU ARE READY. THE HOST STARTS THE ROUND.";
  return `YOU ARE READY. WAITING FOR: ${pendingNames.join(", ")}`;
}

export function readinessCopy(view: ReadinessView): ReadinessCopy {
  if (view.isHost) return hostReadinessCopy(view);
  if (!view.isGuest) return { note: "", startLabel: null, startBlocked: false };
  return {
    note: guestReadinessNote(view),
    readyLabel: view.mine ? "Ready · tap to cancel" : "I'm Ready",
    startLabel: "Host Starts Round",
    startBlocked: true,
  };
}

export function renderLobbyReadiness(doc: Document, view: ReturnType<typeof readinessView>, locked: boolean) {
  const copy = readinessCopy(view);
  const showReady = view.isGuest && !locked;
  const ready = doc.querySelector("#lobby-ready-btn");
  const label = ready?.querySelector(".t-label");
  ready?.classList.toggle("is-hidden", !showReady);
  ready?.setAttribute("aria-pressed", String(view.mine));
  if (showReady && label) label.textContent = copy.readyLabel || "I'm Ready";
  const note = doc.querySelector("#lobby-ready-note");
  if (note) {
    const text = locked || !view.lobby ? "" : copy.note;
    note.textContent = text;
    note.classList.toggle("is-hidden", !text);
  }
  return copy;
}

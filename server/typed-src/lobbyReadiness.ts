// Lobby readiness: who has agreed to start. This is a table-seat notion and has nothing to do with the /readyz deploy gate.
// A computer seat is always ready and the host counts as ready (pressing Start Round is the host's agreement). A seated human
// guest must press Ready, and loses it when they disconnect, when a setting changes, and whenever a round starts, so a ready flag
// never carries over a reconnect, a rule change or a new round. A finished match's rematch is exempt: the host's Rematch button is
// the existing contract and guests have no lobby controls in the game-over card.

type ReadinessSeat = {
  nickname: string;
  isBot: boolean;
  isHost: boolean;
  disconnected: boolean;
  ready: boolean;
};
type ReadinessGame = { started: boolean; players: readonly ReadinessSeat[] };

export function seatReadiness(game: Pick<ReadinessGame, 'started'> | null | undefined, player: ReadinessSeat | null | undefined) {
  if (!game || !player || game.started) return false;
  if (player.isBot || player.isHost) return true;
  return player.ready === true && !player.disconnected;
}

// Connected human guests who still owe a Ready press. A disconnected seat cannot act, so it never blocks the host.
export function pendingReadySeats(game: ReadinessGame | null | undefined, { rematch = false } = {}) {
  if (!game || game.started || rematch) return [];
  return game.players.filter(player => !player.isBot && !player.isHost && !player.disconnected && player.ready !== true);
}

export function pendingReadyMessage(seats: readonly Pick<ReadinessSeat, 'nickname'>[]) {
  const names = seats.map(seat => seat.nickname).slice(0, 3);
  const more = seats.length - names.length;
  const list = `${names.join(', ')}${more > 0 ? ` and ${more} more` : ''}`;
  return `Waiting for ${list} to press Ready.`;
}

export function clearGuestReadiness(game: Pick<ReadinessGame, 'players'> | null | undefined) {
  game?.players?.forEach(player => { player.ready = false; });
}

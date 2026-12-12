// Add the existing retry and match scope fields before the packet reaches the
// existing one socket path. This does not authorize or retry a game action.
type Fields = Readonly<Record<string, unknown>>;
interface SessionScope {
  readonly clientId: string;
  readonly roomCode: string;
  readonly serverGameStartedAt?: number;
  readonly account?: { readonly sessionToken?: string | null } | null;
}

export function buildGamePacket(
  event: string,
  payload: object,
  state: SessionScope,
  isDurable: (name: string) => boolean,
  newActionId: () => string | undefined,
): Fields {
  const packet: Record<string, unknown> = { ...payload, clientId: state.clientId };
  if (isDurable(event)) {
    packet.actionId ??= packet.requestId || newActionId();
    if (state.roomCode) packet.actionRoomCode = state.roomCode;
    if (state.serverGameStartedAt && event !== 'start-game') packet.actionStartedAt = state.serverGameStartedAt;
  }
  if (state.account?.sessionToken) packet.sessionToken = state.account.sessionToken;
  return packet;
}

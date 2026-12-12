// Generated from client-v2/src/gameplay; do not edit.
export function buildGamePacket(event, payload, state, isDurable, newActionId) {
    const packet = { ...payload, clientId: state.clientId };
    if (isDurable(event)) {
        packet.actionId ??= packet.requestId || newActionId();
        if (state.roomCode)
            packet.actionRoomCode = state.roomCode;
        if (state.serverGameStartedAt && event !== 'start-game')
            packet.actionStartedAt = state.serverGameStartedAt;
    }
    if (state.account?.sessionToken)
        packet.sessionToken = state.account.sessionToken;
    return packet;
}

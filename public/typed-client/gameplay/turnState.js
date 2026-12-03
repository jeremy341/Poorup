// Generated from client-v2/src/gameplay; do not edit.
function localSeatPlayable(state) {
    const local = state.players[0];
    return !local?.bankrupt && !local?.spectating;
}
export function isLocalTurn(state) {
    return state.phase === 'playing' && state.turnIndex === 0 && localSeatPlayable(state);
}
export function needsAcquisitionDecision(state) {
    return Boolean(state.auction || state.pendingBuyTile != null || state.sponsorship);
}
export function canActForStage(state, seat, stage) {
    return state.phase === 'playing' && localSeatPlayable(state) && state.turnIndex === seat
        && !state.busy && !state.presentationBusy && state.turnStage === stage;
}
export function primaryIntent(state) {
    if (state.auction && state.phase === 'playing' && localSeatPlayable(state))
        return { kind: 'auction' };
    if (!isLocalTurn(state) || state.busy || state.presentationBusy)
        return { kind: 'none' };
    if (state.pendingBuyTile != null)
        return { kind: 'purchase', tileIndex: state.pendingBuyTile };
    if (needsAcquisitionDecision(state))
        return { kind: 'none' };
    return { kind: state.turnStage === 'end' ? 'end-turn' : 'roll' };
}
export function hudPrimaryState(state, waiting) {
    const locked = needsAcquisitionDecision(state);
    const localCanAct = isLocalTurn(state) && !locked && !state.busy && !state.presentationBusy;
    const canRoll = localCanAct && state.turnStage === 'roll';
    const canEnd = localCanAct && state.turnStage === 'end';
    // The same button reopens dismissed cards. Auction participation is not
    // restricted to the active seat, unlike other primary actions.
    const reopensAuction = Boolean(state.auction) && localSeatPlayable(state);
    const disabled = state.presentationBusy || (!(state.pendingBuyTile != null || reopensAuction) && !(canRoll || canEnd));
    const label = waiting ? 'Join First' : state.rolling ? 'Rolling…'
        : state.pendingBuyTile != null ? 'Resolve Purchase' : state.sponsorship ? 'Resolve Sponsorship'
            : state.auction ? 'Resolve Auction' : canEnd ? 'End Turn' : canRoll ? 'Roll Dice' : 'Waiting…';
    return { label, disabled };
}
function clearLocalLock(state, clearRolling) {
    state.busy = false;
    if (clearRolling && !state.presentationBusy)
        state.rolling = false;
}
export function reconcileTurnLock(state) {
    // Snapshots may precede the ACK and must not unlock an unacknowledged turn.
    if (!state.pendingAction)
        clearLocalLock(state, true);
}
export function finishTurnRequest(state, kind, requestId) {
    // An old ACK cannot clear the lock of a subsequent turn or table.
    if (state.pendingAction?.requestId !== requestId)
        return;
    state.pendingAction = null;
    clearLocalLock(state, kind === 'roll');
}

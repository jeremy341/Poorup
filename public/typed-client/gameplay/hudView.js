// Generated from client-v2/src/gameplay; do not edit.
import { hudPrimaryState, isLocalTurn, needsAcquisitionDecision } from './turnState.js';
export function localHudPlayer(state) {
    return (state.clientId && state.players.find(player => player.clientId === state.clientId))
        || state.players.find(player => player.id === 'p1')
        || state.players[0]
        || null;
}
function primaryActionView(state) {
    // The host starts the round from the rules rail. Other seats wait for the host.
    if (state.phase === 'lobby') {
        return { disabled: true, label: state.players[0]?.isHost ? 'Press Start Round' : 'Host Starts Round' };
    }
    return hudPrimaryState(state, state.phase !== 'playing');
}
function currentJailPlayer(state, current, ready) {
    if (!ready || current === null)
        return null;
    return (state.jail[current.id] || 0) > 0 ? current : null;
}
function showFlightAction(state, ready) {
    // Only the server can offer authoritative routes; this is a display rule.
    return ready && !needsAcquisitionDecision(state) && (state.flights?.options?.length || 0) > 0;
}
export function hudActionView(state, current) {
    const ready = isLocalTurn(state) && state.turnStage === 'roll';
    const jailed = currentJailPlayer(state, current, ready);
    return {
        primary: primaryActionView(state),
        jailFine: jailed !== null && jailed.cash >= 50,
        jailCard: jailed !== null && (jailed.jailFree || 0) > 0,
        flight: showFlightAction(state, ready),
        otherDisabled: Boolean(state.busy || state.presentationBusy),
    };
}
export const DIE_PIPS = {
    1: [[1, 1]],
    2: [[0, 0], [2, 2]],
    3: [[0, 0], [1, 1], [2, 2]],
    4: [[0, 0], [2, 0], [0, 2], [2, 2]],
    5: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]],
    6: [[0, 0], [2, 0], [0, 1], [2, 1], [0, 2], [2, 2]],
};
export const DICE_FACE_TICK_MS = 80;
// These faces are cosmetic. The final faces come only from the room snapshot.
export function nextRollingFace(previous) {
    return ((previous + Math.floor(Math.random() * 5)) % 6) + 1;
}
export function normalizeDieFace(value) {
    return value === 2 || value === 3 || value === 4 || value === 5 || value === 6 ? value : 1;
}
export function isDiePip(cells, index) {
    return cells.some(([x, y]) => x === index % 3 && y === Math.floor(index / 3));
}

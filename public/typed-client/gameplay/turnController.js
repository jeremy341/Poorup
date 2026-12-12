// Generated from client-v2/src/gameplay; do not edit.
// Shared by the plain and React clients. DOM and the existing socket remain
// with the production host; no additional transport, game rules, or timers
// beyond the existing ACK timeout are introduced here.
import { canActForStage, finishTurnRequest, primaryIntent } from './turnState.js';
const browserClock = {
    after: (callback, delayMs) => window.setTimeout(callback, delayMs),
    cancel: handle => window.clearTimeout(handle),
};
const TURN_TIMEOUT_MS = 8_000;
const turns = {
    roll: {
        event: 'roll-dice', stage: 'roll',
        error: 'The roll could not be completed.',
        timeout: 'Roll could not be confirmed. Try again.',
    },
    'end-turn': {
        event: 'end-turn', stage: 'end',
        error: 'The turn could not be ended.',
        timeout: 'The turn could not be confirmed. Try again.',
    },
};
export function createGameActions(state, host, clock = browserClock) {
    function createTurnRequest(kind) {
        const requestId = host.createRequestId(kind);
        state.pendingAction = { kind, requestId };
        return requestId;
    }
    function executeTurn(seat, kind) {
        const action = turns[kind];
        if (!canActForStage(state, seat, action.stage))
            return;
        state.busy = true;
        if (kind === 'roll') {
            state.rolling = true;
            host.playRollSound();
        }
        const requestId = createTurnRequest(kind);
        const statusNode = host.captureActionStatusNode();
        host.renderHud();
        let settled = false;
        const finish = () => {
            if (settled)
                return false;
            settled = true;
            finishTurnRequest(state, kind, requestId);
            return true;
        };
        const timer = clock.after(() => {
            if (!finish())
                return;
            host.announceActionStatus(action.timeout, statusNode);
            host.renderAll();
        }, TURN_TIMEOUT_MS);
        host.emitServer(action.event, { requestId }, response => {
            if (!finish())
                return;
            clock.cancel(timer);
            host.reportChatError(response, action.error, statusNode);
            host.renderAll();
        });
    }
    async function runTurn(seat) { executeTurn(seat, 'roll'); }
    return {
        createTurnRequest,
        runTurn,
        endTurn(seat) { executeTurn(seat, 'end-turn'); },
        primaryTurnAction() {
            const intent = primaryIntent(state);
            switch (intent.kind) {
                case 'auction':
                    host.reopenAuction();
                    return;
                case 'purchase':
                    host.showPurchase(intent.tileIndex);
                    return;
                case 'end-turn':
                    executeTurn(0, 'end-turn');
                    return;
                case 'roll':
                    void runTurn(0);
                    return;
                case 'none': return;
            }
        },
        startGame() {
            host.emitWithChatError('start-game', {}, 'Only the host can start the game.');
        },
        startRound(onResult) {
            host.emitServer('start-game', {}, response => onResult?.(response));
        },
        buyTile(tile, submittedStatusNode, onSuccess) {
            if (tile?.i == null)
                return;
            const statusNode = submittedStatusNode || host.captureActionStatusNode();
            host.emitPurchase(tile.i, {
                onResponse(response) {
                    host.reportChatError(response, 'That deed is no longer available.', statusNode);
                    if (response?.success === false)
                        return;
                    if (onSuccess)
                        onSuccess();
                    else {
                        state.pendingBuyTile = null;
                        host.dismissPurchase();
                    }
                    host.closePopup();
                },
                onTimeout() {
                    host.announceActionStatus('The purchase could not be confirmed. Try again.', statusNode);
                },
            });
        },
    };
}

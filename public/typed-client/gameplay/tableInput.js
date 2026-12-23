// Generated from client-v2/src/gameplay; do not edit.
function fromClick(event) {
    const target = event.target;
    return target && 'closest' in target && typeof target.closest === 'function'
        ? target : null;
}
export function createTableInput(state, hooks) {
    const select = (selector) => hooks.document.querySelector(selector);
    const required = (selector) => {
        const control = select(selector);
        if (!control)
            throw new TypeError(`Required table control missing: ${selector}`);
        return control;
    };
    let globalEventVoteTimer = null;
    const schedule = hooks.schedule ?? setTimeout;
    const cancel = hooks.cancel ?? clearTimeout;
    function onGlobalEventVoteClick(event) {
        const choice = fromClick(event)?.closest('[data-global-choice]');
        if (!choice || choice.disabled || state.globalEventVotePending)
            return;
        const choiceId = choice.dataset.globalChoice;
        if (choiceId === undefined)
            return;
        const statusNode = hooks.captureActionStatusNode(choice);
        state.globalEventVotePending = true;
        choice.disabled = true;
        if (globalEventVoteTimer !== null)
            cancel(globalEventVoteTimer);
        globalEventVoteTimer = schedule(() => {
            state.globalEventVotePending = false;
            if (state.phase !== 'playing')
                return;
            hooks.warnGlobalEvent('Vote timed out. The table state will refresh when the connection returns.');
            hooks.renderGlobalEvent();
        }, 8000);
        hooks.emitVote('vote-global-event', { choiceId }, response => {
            if (globalEventVoteTimer !== null)
                cancel(globalEventVoteTimer);
            globalEventVoteTimer = null;
            state.globalEventVotePending = false;
            hooks.reportChatError(response, 'Your vote could not be recorded.', statusNode);
            hooks.renderGlobalEvent();
        });
    }
    function payJailFine() {
        hooks.emitWithChatError('pay-jail-fine', {}, 'The jail fine could not be paid.');
    }
    function useJailFree() {
        hooks.emitWithChatError('use-jail-free', {}, 'The card could not be used.');
    }
    // React installs these same callbacks on the HUD component. The original
    // client installs the listeners itself, never alongside the React ones.
    const hudControls = {
        onPrimary: hooks.primaryTurnAction,
        onPayFine: payJailFine,
        onUseCard: useJailFree,
        onFlight: hooks.openFlightDesk,
    };
    function bindGameActions() {
        required('#brand-home').addEventListener('click', hooks.leaveRoomForHome);
        required('#topnav-room-copy').addEventListener('click', hooks.copyRoomCode);
        required('#lobby-invite-copy').addEventListener('click', hooks.copyRoomCode);
        const wallet = select('#hud-cash-action');
        wallet?.addEventListener('click', () => {
            if (!wallet.disabled)
                hooks.openWallet(wallet);
        });
        select('#global-event-banner')?.addEventListener('click', onGlobalEventVoteClick);
        required('#lobby-start-btn').addEventListener('click', hooks.startGame);
        select('#turn-coach-close')?.addEventListener('click', hooks.dismissTurnCoach);
        required('#player-list').addEventListener('click', event => {
            if (fromClick(event)?.closest('[data-add-computer]'))
                hooks.addComputerPlayer();
        });
        if (!hooks.hasHudRenderer()) {
            select('#pay-jail-fine')?.addEventListener('click', payJailFine);
            select('#use-jail-free')?.addEventListener('click', useJailFree);
        }
    }
    function bindBoardLayout() {
        // Preserve both callbacks: a resize can be a new viewport or an in-place
        // board-frame size change from opening or closing a desktop rail.
        const { ResizeObserver } = hooks.window;
        if (ResizeObserver) {
            const frame = select('#board-frame');
            if (frame)
                new ResizeObserver(() => hooks.placePieces()).observe(frame);
        }
        hooks.window.addEventListener('resize', () => hooks.placePieces());
        if (!hooks.hasHudRenderer()) {
            required('#roll-btn').addEventListener('click', hooks.primaryTurnAction);
            const flight = select('#open-flight-desk');
            flight?.addEventListener('click', () => hooks.openFlightDesk(flight));
        }
    }
    return { bindGameActions, bindBoardLayout, hudControls };
}

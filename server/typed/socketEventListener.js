export function createSocketEventListener(deps) {
    const safeOn = deps.createSafeOn({
        check: socketId => deps.check(socketId, deps.peerKey),
        onAccepted: (socketId, eventName) => deps.noteSocketEvent(socketId, eventName)
    });
    return (event, handler) => {
        const actions = deps.actions;
        const acceptedAction = actions && deps.isDurable(event, deps.registered);
        const receive = acceptedAction
            ? (payload, callback) => actions.accept(deps.socket, event, handler, payload, callback)
            : handler;
        return safeOn(event, deps.instrument(receive));
    };
}

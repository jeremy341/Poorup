// Generated from client-v2/src/gameplay; do not edit.
export function createRoomIngress() {
    let factory = null;
    let sendCore = null;
    const observers = new Set();
    function publish(snapshot) {
        for (const observer of observers) {
            try {
                observer(snapshot);
            }
            catch (error) {
                console.warn('Optional board presentation failed.', error);
            }
        }
    }
    return {
        install(create, send = null) {
            if (typeof create !== 'function' || factory)
                throw new Error('Invalid or repeated room receiver installation');
            factory = create;
            sendCore = typeof send === 'function' ? send : null;
        },
        emitCore(socket, event, packet, callback) {
            return sendCore?.(event, packet, callback, (name, value, ack) => socket.emit(name, value, ack)) ?? false;
        },
        observeApplied(observer) {
            observers.add(observer);
            return () => observers.delete(observer);
        },
        bindBoard(socket, consumers) {
            socket.on('update-state', factory ? factory({
                ...consumers,
                reconcile(snapshot) {
                    consumers.reconcile(snapshot);
                    publish(snapshot);
                },
            }) : consumers.apply);
        },
        bindLegacyEntry(socket, reconcile) {
            if (!factory)
                socket?.on('update-state', snapshot => {
                    reconcile(snapshot);
                    publish(snapshot);
                });
        },
    };
}

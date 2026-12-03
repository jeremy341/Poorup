import { reservePeerSocketSlot } from './peerSocketSlots.js';
import { createSocketEventListener } from './socketEventListener.js';
export function registerSocketConnection(deps) {
    deps.onConnection(socket => {
        console.log('A socket connected:', socket.id);
        const peerKey = deps.peerKey(socket.request || socket.conn?.request, socket.handshake);
        reservePeerSocketSlot(socket, peerKey, deps.peerSocketCounts);
        const on = createSocketEventListener({ ...deps.listenerOptions(socket), socket, peerKey, createSafeOn: options => deps.createSafeOn(socket, options) });
        deps.registerHandlers(on, socket);
        socket.emit('bot-provider-status', deps.botStatus() || { state: 'unconfigured', revision: 0, reason: 'missing-credentials' });
        socket.emit('maintenance-state', deps.maintenanceState(socket));
        deps.metric('active-sockets', deps.countSockets());
        deps.metric('active-rooms', deps.countRooms());
        deps.metric('active-rounds', deps.countRounds());
        socket.on('disconnect', () => {
            deps.disconnect(socket);
            deps.metric('active-sockets', deps.countSockets());
        });
    });
}

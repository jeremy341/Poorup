import type { IncomingHttpHeaders, IncomingMessage } from 'node:http';
import { reservePeerSocketSlot, type PeerSocket } from './peerSocketSlots.js';
import { createSocketEventListener, type SocketEventListenerDependencies, type Listener } from './socketEventListener.js';

type ConnectedSocket = PeerSocket & {
  id: string;
  request?: IncomingMessage;
  conn?: PeerSocket['conn'] & { request?: IncomingMessage };
  handshake: { address?: string; headers?: IncomingHttpHeaders };
  emit(event: string, value: unknown): unknown;
  on(event: 'disconnect', listener: () => void): unknown;
};
type ConnectionOptions = Omit<SocketEventListenerDependencies, 'socket' | 'peerKey' | 'createSafeOn'>;
export interface SocketConnectionDependencies {
  onConnection(listener: (socket: ConnectedSocket) => void): void;
  peerKey(request: IncomingMessage | undefined, handshake: ConnectedSocket['handshake']): string;
  peerSocketCounts: Map<string, number>;
  listenerOptions(socket: ConnectedSocket): ConnectionOptions;
  createSafeOn(socket: ConnectedSocket, options: Parameters<SocketEventListenerDependencies['createSafeOn']>[0]): Listener;
  registerHandlers(on: Listener, socket: ConnectedSocket): void;
  botStatus(): unknown;
  maintenanceState(socket: ConnectedSocket): unknown;
  countSockets(): number;
  countRooms(): number;
  countRounds(): number;
  metric(name: string, value: number): void;
  disconnect(socket: ConnectedSocket): void;
}
export function registerSocketConnection(deps: SocketConnectionDependencies): void {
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

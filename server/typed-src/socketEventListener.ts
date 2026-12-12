/** Domain-independent registration for rate-limited socket event handlers. */
export type Handler = (payload: unknown, callback?: unknown) => unknown;
export type Listener = (event: string, handler: Handler) => unknown;
type ActionReceiver = { accept(socket: unknown, event: string, handler: Handler, payload: unknown, callback?: unknown): unknown };
export interface SocketEventListenerDependencies {
  socket: unknown;
  createSafeOn(options: { check(socketId: string): unknown; onAccepted(socketId: string, eventName: string): void }): Listener;
  check(socketId: string, peerKey: string): unknown;
  peerKey: string;
  noteSocketEvent(socketId: string, eventName: string): void;
  actions?: ActionReceiver | null;
  isDurable(event: string, registered: Set<string>): boolean;
  registered: Set<string>;
  instrument(handler: Handler): Handler;
}
export function createSocketEventListener(deps: SocketEventListenerDependencies): Listener {
  const safeOn = deps.createSafeOn({
    check: socketId => deps.check(socketId, deps.peerKey),
    onAccepted: (socketId, eventName) => deps.noteSocketEvent(socketId, eventName)
  });
  return (event, handler) => {
    const actions = deps.actions;
    const acceptedAction = actions && deps.isDurable(event, deps.registered);
    const receive: Handler = acceptedAction
      ? (payload, callback) => actions.accept(deps.socket, event, handler, payload, callback)
      : handler;
    return safeOn(event, deps.instrument(receive));
  };
}

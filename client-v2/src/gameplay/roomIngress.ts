// One transport owns the network. The optional checked decoder only changes
// how the existing room snapshot reaches its consumers, not socket identity or
// receipt metadata. Passive art receives the already-applied view.
type Packet = Readonly<Record<string, unknown>>;
type Ack = ((reply: unknown) => void) | undefined;
type SocketEmit = (name: string, value: Packet, ack: Ack) => unknown;
type SendCore = (name: string, value: Packet, ack: Ack, emit: SocketEmit) => boolean;
type Observer<Snapshot> = (snapshot: Snapshot) => void;
interface BoardConsumers<Snapshot, Core, Fault> {
  viewerClientId(): string | null | undefined;
  apply(snapshot: Snapshot, core?: Core): void;
  reconcile(snapshot: Snapshot): void;
  warn(fault: Fault): void;
}
type CreateDecoder<Snapshot, Core, Fault> = (consumers: BoardConsumers<Snapshot,Core,Fault>) => (raw: unknown) => void;
interface SnapshotSocket<Snapshot> {
  on(event: 'update-state', receiver: Observer<Snapshot>): unknown;
}

export function createRoomIngress<Snapshot = unknown, Core = unknown, Fault = unknown>() {
  let factory: CreateDecoder<Snapshot,Core,Fault> | null = null;
  let sendCore: SendCore | null = null;
  const observers = new Set<Observer<Snapshot>>();
  function publish(snapshot: Snapshot): void {
    for (const observer of observers) {
      try { observer(snapshot); } catch (error) { console.warn('Optional board presentation failed.', error); }
    }
  }

  return {
    install(create: CreateDecoder<Snapshot,Core,Fault>, send: SendCore | null = null): void {
      if (typeof create !== 'function' || factory) throw new Error('Invalid or repeated room receiver installation');
      factory = create;
      sendCore = typeof send === 'function' ? send : null;
    },
    emitCore(socket: { emit: SocketEmit }, event: string, packet: Packet, callback: Ack): boolean {
      return sendCore?.(event, packet, callback, (name,value,ack) => socket.emit(name,value,ack)) ?? false;
    },
    observeApplied(observer: Observer<Snapshot>): () => boolean {
      observers.add(observer);
      return () => observers.delete(observer);
    },
    bindBoard(socket: SnapshotSocket<Snapshot>, consumers: BoardConsumers<Snapshot,Core,Fault>): void {
      socket.on('update-state', factory ? factory({
        ...consumers,
        reconcile(snapshot) {
          consumers.reconcile(snapshot);
          publish(snapshot);
        },
      }) : consumers.apply);
    },
    bindLegacyEntry(socket: SnapshotSocket<Snapshot> | null | undefined, reconcile: Observer<Snapshot>): void {
      if (!factory) socket?.on('update-state', snapshot => {
        reconcile(snapshot);
        publish(snapshot);
      });
    },
  };
}

// A React preview may install its typed room receiver before main.js boots.
// A legacy build registers its original two callbacks in their old places;
// it does not depend on either the preview bundle or a new wire schema.
export function createRoomIngress() {
  let factory = null;
  let sendCore = null;
  return {
    install(create, send = null) {
      if (typeof create !== "function" || factory) throw new Error("Invalid or repeated room receiver installation");
      factory = create;
      sendCore = typeof send === "function" ? send : null;
    },
    emitCore(socket, event, packet, callback) {
      // Both paths retain the original socket, guarded ACK and retry metadata.
      return sendCore?.(event, packet, callback, (name, value, ack) => socket.emit(name, value, ack)) ?? false;
    },
    bindBoard(socket, consumers) {
      socket.on("update-state", factory ? factory(consumers) : consumers.apply);
    },
    bindLegacyEntry(socket, reconcile) {
      if (!factory) socket?.on("update-state", reconcile);
    },
  };
}
export const roomIngress = createRoomIngress();

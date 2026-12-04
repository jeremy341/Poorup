/** Count a connected socket against its resolved peer until its first disconnect or transport close. */
export interface PeerSocket {
  once(event: 'disconnect', listener: () => void): unknown;
  conn?: { once?: (event: 'close', listener: () => void) => unknown };
}
export function reservePeerSocketSlot(socket: PeerSocket, peerKey: string, counts: Map<string, number>): void {
  counts.set(peerKey, (counts.get(peerKey) || 0) + 1);
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    const remaining = (counts.get(peerKey) || 0) - 1;
    if (remaining > 0) counts.set(peerKey, remaining);
    else counts.delete(peerKey);
  };
  socket.once('disconnect', release);
  socket.conn?.once?.('close', release);
}

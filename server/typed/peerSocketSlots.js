export function reservePeerSocketSlot(socket, peerKey, counts) {
    counts.set(peerKey, (counts.get(peerKey) || 0) + 1);
    let released = false;
    const release = () => {
        if (released)
            return;
        released = true;
        const remaining = (counts.get(peerKey) || 0) - 1;
        if (remaining > 0)
            counts.set(peerKey, remaining);
        else
            counts.delete(peerKey);
    };
    socket.once('disconnect', release);
    socket.conn?.once?.('close', release);
}

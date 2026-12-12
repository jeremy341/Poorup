import { projectRoomAuthority } from './roomAuthority.ts';
import type { RoomAuthority } from './roomAuthority.ts';
import { decodeRoomProjection } from './roomProjection.ts';
import type { Decoded, RoomProjection } from './roomProjection.ts';

type Fault = Extract<Decoded<never>, { ok: false }>['reason'];
interface RoomConsumers {
  viewerClientId(): string | null | undefined;
  apply(snapshot: RoomProjection, core: RoomAuthority): void;
  reconcile(snapshot: RoomProjection): void;
  warn(reason: Fault): void;
}

/** A single complete snapshot crosses the React preview's hydration seam.
 * Nothing is cached or replayed. A malformed record cannot reach either
 * consumer, and does not erase the last displayed room or create a socket. */
export function createRoomProjectionDispatch(consumers: RoomConsumers) {
  let warned = false;
  return (raw: unknown): void => {
    const viewer = consumers.viewerClientId();
    const received = decodeRoomProjection(raw, viewer);
    if (!received.ok) {
      if (!warned) { warned = true; consumers.warn(received.reason); }
      return;
    }
    warned = false;
    // Same order as the two historical listeners: apply state/render first,
    // reconcile pending entry second, against the very same object.
    consumers.apply(received.value, projectRoomAuthority(received.value, viewer));
    consumers.reconcile(received.value);
  };
}

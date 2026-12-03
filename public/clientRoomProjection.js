// Stable import and singleton for the native client, React preview and dice observer.
import { createRoomIngress } from "./typed-client/gameplay/roomIngress.js";

export { createRoomIngress };
export const roomIngress = createRoomIngress();

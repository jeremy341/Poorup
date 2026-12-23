// Socket boundary: emits the existing server-authoritative events, plus account socket reconnect.
import { roomIngress } from "../public/clientRoomProjection.js";
import { CLIENT_DURABLE_GAME_EVENTS } from "../public/gameActionIds.js";
import { state } from "./clientState.js";
import { buildGamePacket } from "../client-v2/src/gameplay/gamePacket.js";
import {
  getAccountAuthGeneration,
  guardAccountAuthCallback,
  markAccountSocialStateFresh,
} from "./clientAccountIdentity.js";

import type { Socket } from "socket.io-client";

type Packet = Readonly<Record<string, unknown>>;
type WireAck = (response: unknown) => void;
type ServerEvents = { [name: string]: (packet: unknown) => void };
type ClientEvents = { [name: string]: (packet: Packet, ack: WireAck | undefined) => void };
type BrowserSocket = Socket<ServerEvents, ClientEvents>;

// The existing Socket.IO client script installs the only transport factory.
declare global {
  interface Window { io?: () => BrowserSocket }
}

interface SocketAdapterHost {
  setConnectionStatus(status: "offline", announce: boolean): void;
}
let host: SocketAdapterHost | null = null;

// Configures the one client-owned callback the emit boundary needs.
export function configureSocketAdapter(deps: SocketAdapterHost): void {
  host = deps;
}

export const socket = typeof window.io === "function" ? window.io() : null;

const ACCOUNT_SCOPED_RESPONSE_EVENTS: ReadonlySet<string> = new Set([
  "get-social-data",
  "get-leaderboard-snapshot",
  "get-public-player-card",
  "search-players",
  "respond-friend-request",
  "respond-room-invite",
  "mark-notification-read",
  "clear-recent-players",
  "cancel-friend-request",
  "send-friend-request",
  "remove-friend",
  "send-room-invite",
  "get-match-history",
  "block-player",
  "report-player",
]);

function outgoingPacket(event: string, payload: object): Packet {
  return buildGamePacket(event, payload, state,
    name => CLIENT_DURABLE_GAME_EVENTS.has(name), () => globalThis.crypto?.randomUUID?.());
}

function noteFreshSocialResponse(response: unknown, generation: number): void {
  const reply = response as { readonly success?: unknown; readonly social?: unknown } | null | undefined;
  if (reply?.success && reply.social) markAccountSocialStateFresh(generation);
}

function accountGuardedResponse(event: string, callback: WireAck | undefined): WireAck | undefined {
  if (typeof callback !== "function" || !ACCOUNT_SCOPED_RESPONSE_EVENTS.has(event)) return callback;
  const generation = getAccountAuthGeneration();
  return guardAccountAuthCallback((response: unknown) => {
    if (event === "get-social-data") noteFreshSocialResponse(response, generation);
    callback(response);
  }, generation);
}

export function emitServer<Reply = unknown>(event: string, payload: object = {}, callback?: (response: Reply) => void): void {
  // Event owners know their particular reply shape. Keep the receiver's
  // identity at the untyped wire boundary instead of wrapping every ACK.
  const wireCallback = callback as WireAck | undefined;
  if (!socket) {
    // The browser entry configures this host before any app requests can run.
    host!.setConnectionStatus("offline", true);
    wireCallback?.({ success: false, error: "Live connection unavailable." });
    return;
  }
  const packet = outgoingPacket(event, payload);
  const ack = accountGuardedResponse(event, wireCallback);
  if (!roomIngress.emitCore(socket, event, packet, ack)) socket.emit(event, packet, ack);
}

export function reconnectAccountSocket(): void {
  if (!socket) return;
  if (socket.connected) socket.disconnect();
  socket.connect();
}

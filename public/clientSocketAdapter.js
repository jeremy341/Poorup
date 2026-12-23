// Generated from client-entry/clientSocketAdapter.ts. Run npm run build:typed-clients.
// Socket boundary: emits the existing server-authoritative events, plus account socket reconnect.
import { roomIngress } from "./clientRoomProjection.js";
import { CLIENT_DURABLE_GAME_EVENTS } from "./gameActionIds.js";
import { state } from "./clientState.js";
import { buildGamePacket } from "./typed-client/gameplay/gamePacket.js";
import { getAccountAuthGeneration, guardAccountAuthCallback, markAccountSocialStateFresh, } from "./clientAccountIdentity.js";
let host = null;
// Configures the one client-owned callback the emit boundary needs.
export function configureSocketAdapter(deps) {
    host = deps;
}
export const socket = typeof window.io === "function" ? window.io() : null;
const ACCOUNT_SCOPED_RESPONSE_EVENTS = new Set([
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
function outgoingPacket(event, payload) {
    return buildGamePacket(event, payload, state, name => CLIENT_DURABLE_GAME_EVENTS.has(name), () => globalThis.crypto?.randomUUID?.());
}
function noteFreshSocialResponse(response, generation) {
    const reply = response;
    if (reply?.success && reply.social)
        markAccountSocialStateFresh(generation);
}
function accountGuardedResponse(event, callback) {
    if (typeof callback !== "function" || !ACCOUNT_SCOPED_RESPONSE_EVENTS.has(event))
        return callback;
    const generation = getAccountAuthGeneration();
    return guardAccountAuthCallback((response) => {
        if (event === "get-social-data")
            noteFreshSocialResponse(response, generation);
        callback(response);
    }, generation);
}
export function emitServer(event, payload = {}, callback) {
    // Event owners know their particular reply shape. Keep the receiver's
    // identity at the untyped wire boundary instead of wrapping every ACK.
    const wireCallback = callback;
    if (!socket) {
        // The browser entry configures this host before any app requests can run.
        host.setConnectionStatus("offline", true);
        wireCallback?.({ success: false, error: "Live connection unavailable." });
        return;
    }
    const packet = outgoingPacket(event, payload);
    const ack = accountGuardedResponse(event, wireCallback);
    if (!roomIngress.emitCore(socket, event, packet, ack))
        socket.emit(event, packet, ack);
}
export function reconnectAccountSocket() {
    if (!socket)
        return;
    if (socket.connected)
        socket.disconnect();
    socket.connect();
}

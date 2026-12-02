// Socket boundary: emits the existing server-authoritative events, plus patrol reconnect.
import { roomIngress } from "./clientRoomProjection.js";
import { CLIENT_DURABLE_GAME_EVENTS } from "./gameActionIds.js";
import { state } from "./clientState.js";
import {
  bootstrapAccountCookieSession,
  getAccountAuthGeneration,
  guardAccountAuthCallback,
  markAccountSocialStateFresh,
} from "./clientAccountIdentity.js";
import {
  handlePatrolReconnect,
  hasPendingPatrolSettlement,
} from "./clientNightShift.js";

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

function addDurableActionScope(packet, event) {
  if (!CLIENT_DURABLE_GAME_EVENTS.has(event)) return;
  packet.actionId ??= packet.requestId || globalThis.crypto?.randomUUID?.();
  if (state.roomCode) packet.actionRoomCode = state.roomCode;
  if (state.serverGameStartedAt && event !== "start-game") packet.actionStartedAt = state.serverGameStartedAt;
}

function outgoingPacket(event, payload) {
  const packet = { ...payload, clientId: state.clientId };
  addDurableActionScope(packet, event);
  if (state.account?.sessionToken) packet.sessionToken = state.account.sessionToken;
  return packet;
}

function noteFreshSocialResponse(response, generation) {
  if (response?.success && response.social) markAccountSocialStateFresh(generation);
}

function accountGuardedResponse(event, callback) {
  if (typeof callback !== "function" || !ACCOUNT_SCOPED_RESPONSE_EVENTS.has(event)) return callback;
  const generation = getAccountAuthGeneration();
  return guardAccountAuthCallback((response) => {
    if (event === "get-social-data") noteFreshSocialResponse(response, generation);
    callback(response);
  }, generation);
}

export function emitServer(event, payload = {}, callback) {
  if (!socket) {
    host.setConnectionStatus("offline", true);
    callback?.({ success: false, error: "Live connection unavailable." });
    return;
  }
  const packet = outgoingPacket(event, payload);
  const ack = accountGuardedResponse(event, callback);
  if (!roomIngress.emitCore(socket, event, packet, ack)) socket.emit(event, packet, ack);
}

function isPatrolRetryCurrent(ready, accountId) {
  return Boolean(ready && socket?.connected && state.account?.account?.id === accountId);
}

export function retryPatrolAfterAuthReady() {
  const accountId = state.account?.account?.id;
  if (!hasPendingPatrolSettlement() || !accountId) return;
  bootstrapAccountCookieSession().then((ready) => {
    if (isPatrolRetryCurrent(ready, accountId)) handlePatrolReconnect();
  }).catch(() => {});
}

export function reconnectAccountSocket() {
  if (!socket) return;
  if (socket.connected) socket.disconnect();
  socket.connect();
}

// Generated from client-entry/clientParlorBindings.ts. Run npm run build:typed-clients.
// PARLOR SURFACE BINDINGS: the click/submit dispatch handlers for
// the rankings, social and player-card surfaces (both the in-game
// modal and the full-page variants) plus the profile player-list.
// Selector order inside each dispatch chain must match the main.js
// if-chain exactly. emitServer and leaveRoomForHome are injected.
import { $ } from "./clientDom.js";
import { state } from "./clientState.js";
import { closeSurface, openConfirmModal } from "./clientSurfaces.js";
import { openAccountModal } from "./clientAccountIdentity.js";
import { createVoteKickUi } from "./clientVoteKickUi.js";
import { createSocialActions } from "./typed-client/desktop/socialActions.js";
import { createRankingsControls } from "./typed-client/desktop/rankingsControls.js";
import { isRankingMetric } from "./clientRankingModel.js";
import { announceSocialNotification, renderSocialSurface, openRankingsSurface, renderRankingsSurface, openPlayerSurface, renderPlayerSurface, requestLeaderboardSnapshot, requestSocialData, RANKING_ORDER, beginFriendRequestAction, finishFriendRequestAction, } from "./clientSocialSurfaces.js";
let host = { emitServer: noop, leaveRoomForHome: noop, removeComputerPlayer: noop, openComputerProfile: noop };
let roomVoteKickUi = null;
const SOCIAL_ACTION_TIMEOUT_MS = 8000;
function noop() { }
function beginPendingAction(button) {
    if (!button || button.disabled || button.dataset.pending === "true")
        return false;
    const label = button.querySelector(".cta-text, .t-label");
    button.dataset.pending = "true";
    if (label)
        button.dataset.pendingLabel = label.textContent;
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    if (label)
        label.textContent = "PROCESSING…";
    button._pendingTimer = setTimeout(() => {
        if (button.dataset.pending !== "true")
            return;
        finishPendingAction(button);
        announceSocialNotification({ body: "That social action timed out. Try again." });
    }, SOCIAL_ACTION_TIMEOUT_MS);
    return true;
}
function finishPendingAction(button, labelText = "") {
    if (!button)
        return;
    clearTimeout(button._pendingTimer);
    button._pendingTimer = null;
    const label = button.querySelector(".cta-text, .t-label");
    const original = button.dataset.pendingLabel;
    delete button.dataset.pending;
    delete button.dataset.pendingLabel;
    button.removeAttribute("aria-busy");
    if (label)
        label.textContent = labelText || original || label.textContent;
    button.disabled = false;
}
function pendingActionError(button, response, fallback) {
    finishPendingAction(button);
    announceSocialNotification({ body: response?.error || fallback });
}
function onPlayerListClick(event) {
    if (!(event.target instanceof Element))
        return;
    const player = event.target.closest("[data-player-id]");
    if (player)
        openPlayerSurface(player.dataset.playerId);
}
const { bindRankingsListeners } = createRankingsControls({
    state, rankingOrder: RANKING_ORDER,
    isRankingMetric: isRankingMetric, requestTimeout: SOCIAL_ACTION_TIMEOUT_MS,
    getDocument: () => document, onNextFrame: run => requestAnimationFrame(run),
    setTimeout: (callback, ms) => setTimeout(callback, ms), clearTimeout: timer => clearTimeout(timer),
    emitServer: (...args) => host.emitServer(...args),
    closeSurface, leaveRoomForHome, openPlayerSurface, openRankingsSurface, renderRankingsSurface, requestLeaderboardSnapshot,
});
const { bindSocialListeners, onPlayerFriend } = createSocialActions({
    // These controllers share the active browser object, including lazily
    // initialized search fields. They must not receive detached copies.
    state: state,
    getDocument: () => document, renderSocialSurface, requestSocialData, beginFriendRequestAction, finishFriendRequestAction,
    notice: copy => announceSocialNotification(copy),
    openAccountModal, openPlayerSurface, renderPlayerSurface, leaveRoomForHome, closeSurface,
    openComputerProfile: id => host.openComputerProfile(id),
    emitServer: (...args) => host.emitServer(...args),
    setTimeout: (callback, ms) => setTimeout(callback, ms),
    clearTimeout: timer => clearTimeout(timer),
    beginPendingAction, finishPendingAction, pendingActionError,
});
function playerModalGuards(target) {
    if (target.closest("#player-modal-close")) {
        closeSurface("#player-modal");
        return true;
    }
    if (target.closest("#player-modal-back")) {
        state.selectedPlayerView = "profile";
        renderPlayerSurface();
        return true;
    }
    const historyScope = target.closest("[data-player-history-scope]");
    if (historyScope) {
        state.selectedPlayerHistoryScope = historyScope.dataset.playerHistoryScope || "all";
        renderPlayerSurface();
        return true;
    }
    return false;
}
function playerActionEnabled(action) {
    if (!action)
        return false;
    if (action.disabled)
        return false;
    return Boolean(state.selectedPlayer);
}
function onPlayerInvite(targetId, trigger) {
    host.emitServer("send-room-invite", { targetAccountId: targetId }, (response) => {
        if (response?.success === false) {
            pendingActionError(trigger, response, "Room invite could not be sent.");
            return;
        }
        finishPendingAction(trigger, "INVITE SENT");
        announceSocialNotification({ title: "ROOM INVITE", body: "Invite sent to the player." });
    });
}
function onPlayerHistory(targetId, trigger) {
    host.emitServer("get-match-history", { accountId: targetId }, (response) => {
        if (response?.success === false) {
            pendingActionError(trigger, response, "Match history is unavailable.");
            return;
        }
        finishPendingAction(trigger);
        state.selectedPlayerHistory = response?.history || [];
        state.selectedPlayerView = "history";
        renderPlayerSurface();
    });
}
function onPlayerBlock(targetId, trigger) {
    host.emitServer("block-player", { otherAccountId: targetId }, (response) => {
        if (response?.success === false) {
            pendingActionError(trigger, response, "Player could not be blocked.");
            return;
        }
        finishPendingAction(trigger);
        announceSocialNotification({ title: "PLAYER BLOCKED", body: "Hidden from your social surfaces. Room chat pauses for you and them while you share a room." });
        closeSurface("#player-modal");
    });
}
function onPlayerReport(targetId, trigger) {
    host.emitServer("report-player", { otherAccountId: targetId, reason: "player report from in-room card" }, (response) => {
        if (response?.success === false) {
            pendingActionError(trigger, response, "Report could not be submitted.");
            return;
        }
        finishPendingAction(trigger);
        announceSocialNotification({ title: "PLAYER REPORT", body: "Report recorded for review." });
        closeSurface("#player-modal");
    });
}
const PLAYER_ACTIONS = {
    friend: onPlayerFriend,
    invite: onPlayerInvite,
    history: onPlayerHistory,
    block: onPlayerBlock,
    report: onPlayerReport,
};
function confirmComputerPlayerRemoval() {
    closeSurface("#player-modal");
    openConfirmModal({
        title: "Remove computer player?",
        message: "This takes the computer seat off the table. You can add one again from the player list.",
        confirmLabel: "REMOVE",
        confirmTone: "red",
        onConfirm: () => host.removeComputerPlayer(),
    });
}
function requestPlayerVoteKick(player) {
    const targetId = player.serverId || player.roomPlayerId || player.id;
    if (targetId && roomVoteKickUi)
        roomVoteKickUi.requestStart(targetId, state.players);
}
function dispatchPlayerCardAction(action, player) {
    if (action.dataset.playerAction === "remove-computer") {
        confirmComputerPlayerRemoval();
        return;
    }
    if (action.dataset.playerAction === "vote-kick") {
        requestPlayerVoteKick(player);
        return;
    }
    const handler = PLAYER_ACTIONS[action.dataset.playerAction];
    if (handler && beginPendingAction(action))
        handler(player.accountId, action);
}
function handlePlayerCardClick(event) {
    if (!(event.target instanceof Element) || playerModalGuards(event.target))
        return;
    const action = event.target.closest("[data-player-action]");
    if (!playerActionEnabled(action))
        return;
    const player = state.selectedPlayer;
    dispatchPlayerCardAction(action, player);
}
function leaveRoomForHome() {
    host.leaveRoomForHome();
}
function closeScrimRankings() {
    closeSurface("#rankings-modal");
}
function closeScrimPlayer() {
    closeSurface("#player-modal");
}
function bindPlayerListeners() {
    roomVoteKickUi?.destroy();
    roomVoteKickUi = createVoteKickUi({ container: $("#room-votekick-host"), emit: host.emitServer });
    $("#player-card")?.addEventListener("click", handlePlayerCardClick);
    $("#rankings-scrim")?.addEventListener("click", closeScrimRankings);
    $("#player-scrim")?.addEventListener("click", closeScrimPlayer);
}
export function bindParlorSurfaces(hooks) {
    host = { ...host, ...hooks };
    $("#player-list")?.addEventListener("click", onPlayerListClick);
    bindRankingsListeners();
    bindSocialListeners();
    bindPlayerListeners();
}
export function syncRoomVoteKickUi(vote, players, serverTime) {
    // The actual presence owner supplies the same game seats, with their names
    // and identifiers intact; the general presence type only needs a subset.
    roomVoteKickUi?.update(vote, players, serverTime);
}

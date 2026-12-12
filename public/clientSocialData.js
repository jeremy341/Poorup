// SOCIAL DATA: server fetch/ack round-trips for social snapshots and the
// Generated from client-ts/clientSocialData.ts. Do not edit directly.
// verified leaderboard, sharing the runtime request ids, timers and host hooks.
import { $ } from "./clientDom.js";
import { state as browserState } from "./clientState.js";
import { SOCIAL_REQUEST_TIMEOUT_MS, socialHost, socialAuthToken, socialAuthCurrent, getLeaderboardRequestTimer, setLeaderboardRequestTimer, } from "./clientSocialRuntime.js";
import { focusSocialPage, focusRankingsPage } from "./clientSharedSurfaceBits.js";
import { socialSnapshotHasRows, renderSocialSurface } from "./clientSocialView.js";
import { renderRankingsSurface } from "./clientRankingsView.js";
import { applyLeaderboardSnapshot, leaderboardCurrentRows } from "./clientRankingModel.js";
import { createSocialSnapshot } from "./typed-client/desktop/socialState.js";
// The stable public JS module is emitted from this checked state contract.
const state = browserState;
export const { requestSocialData } = createSocialSnapshot({
    state, socialAuthToken, socialAuthCurrent, focusSocialPage, socialSnapshotHasRows, renderSocialSurface,
    emitServer: (...args) => socialHost().emitServer(...args),
    setTimeout: (callback, ms) => setTimeout(callback, ms),
    clearTimeout: (timer) => clearTimeout(timer),
});
export function socialFetchAndRender(target) {
    requestSocialData(target);
}
function leaderboardSnapshotAck(snapshot, target, requestId) {
    if (requestId !== state.leaderboard.requestId)
        return;
    clearTimeout(getLeaderboardRequestTimer());
    setLeaderboardRequestTimer(null);
    state.leaderboard.loading = false;
    applyLeaderboardSnapshot(snapshot);
    state.leaderboard.stale = !snapshot?.success;
    const pickerFocused = $(target)?.querySelector("[data-ranking-metric]") === document.activeElement;
    renderRankingsSurface(target);
    if (target === "#rankings-page-content" && !pickerFocused)
        focusRankingsPage();
}
export function requestLeaderboardSnapshot(target) {
    const requestId = state.leaderboard.requestId + 1;
    state.leaderboard.requestId = requestId;
    state.leaderboard.loading = true;
    state.leaderboard.error = "";
    state.leaderboard.stale = Boolean(leaderboardCurrentRows(state.leaderboard.snapshots || {}).length);
    clearTimeout(getLeaderboardRequestTimer());
    renderRankingsSurface(target);
    setLeaderboardRequestTimer(setTimeout(() => leaderboardSnapshotAck({ success: false, error: "Rankings sync timed out. Try again." }, target, requestId), SOCIAL_REQUEST_TIMEOUT_MS));
    socialHost().emitServer("get-leaderboard-snapshot", { scope: state.leaderboard.scope, metric: state.leaderboard.metric }, (snapshot) => leaderboardSnapshotAck(snapshot, target, requestId));
}

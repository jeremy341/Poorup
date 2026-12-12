// SOCIAL DATA: server fetch/ack round-trips for social snapshots and the
// verified leaderboard, sharing the runtime request ids, timers and host hooks.
import { $ } from "./clientDom.js";
import { state as browserState } from "./clientState.js";
import {
  SOCIAL_REQUEST_TIMEOUT_MS, socialHost, socialAuthToken, socialAuthCurrent,
  getLeaderboardRequestTimer, setLeaderboardRequestTimer,
} from "./clientSocialRuntime.js";
import { focusSocialPage, focusRankingsPage } from "./clientSharedSurfaceBits.js";
import { socialSnapshotHasRows, renderSocialSurface } from "./clientSocialView.js";
import { renderRankingsSurface } from "./clientRankingsView.js";
import { applyLeaderboardSnapshot, leaderboardCurrentRows } from "./clientRankingModel.js";

import { createSocialSnapshot } from "./typed-client/desktop/socialState.js";
import type { ClientState } from "../client-entry/clientState.js";
import type { createRankingModel, RankingMetric, RankingScope } from "../client-v2/src/desktop/rankingModel.js";
import type { createRankingsControls } from "../client-v2/src/desktop/rankingsControls.js";
import type { createSocialSnapshot as createTypedSocialSnapshot, SocialState, SocialSurface } from "../client-v2/src/desktop/socialState.js";

type RankingSurface = Parameters<Parameters<typeof createRankingsControls>[0]["requestLeaderboardSnapshot"]>[0];
type SocialRead = Parameters<typeof createTypedSocialSnapshot>[0]["emitServer"];
type LeaderboardReply = Parameters<ReturnType<typeof createRankingModel>["applyLeaderboardSnapshot"]>[0];
type LeaderboardRead = (
  event: "get-leaderboard-snapshot",
  payload: { scope: RankingScope; metric: RankingMetric },
  acknowledge: (reply: LeaderboardReply) => void,
) => void;
type BrowserReadHost = { emitServer: SocialRead & LeaderboardRead };
// The stable public JS module is emitted from this checked state contract.
const state = browserState as unknown as Pick<ClientState, "leaderboard"> & SocialState;
// Only these browser-compiled modules run this code; Node's ambient types
// otherwise infer a Node timer object. Keep the existing global timer calls.
type SetBrowserTimeout = (callback: () => void, ms: number) => number;
type ClearBrowserTimeout = (timer: number | null) => void;

export const { requestSocialData } = createSocialSnapshot({
  state, socialAuthToken, socialAuthCurrent, focusSocialPage, socialSnapshotHasRows, renderSocialSurface,
  emitServer: (...args: Parameters<SocialRead>) => (socialHost() as BrowserReadHost).emitServer(...args),
  setTimeout: (callback, ms) => (setTimeout as unknown as SetBrowserTimeout)(callback, ms),
  clearTimeout: (timer: number | null) => (clearTimeout as ClearBrowserTimeout)(timer),
} satisfies Parameters<typeof createTypedSocialSnapshot>[0]);

export function socialFetchAndRender(target: SocialSurface) {
  requestSocialData(target);
}

function leaderboardSnapshotAck(snapshot: LeaderboardReply, target: RankingSurface, requestId: number) {
  if (requestId !== state.leaderboard.requestId) return;
  (clearTimeout as ClearBrowserTimeout)(getLeaderboardRequestTimer());
  setLeaderboardRequestTimer(null);
  state.leaderboard.loading = false;
  applyLeaderboardSnapshot(snapshot);
  state.leaderboard.stale = !snapshot?.success;
  const pickerFocused = $(target)?.querySelector("[data-ranking-metric]") === document.activeElement;
  renderRankingsSurface(target);
  if (target === "#rankings-page-content" && !pickerFocused) focusRankingsPage();
}

export function requestLeaderboardSnapshot(target: RankingSurface) {
  const requestId = state.leaderboard.requestId + 1;
  state.leaderboard.requestId = requestId;
  state.leaderboard.loading = true;
  state.leaderboard.error = "";
  state.leaderboard.stale = Boolean(leaderboardCurrentRows(state.leaderboard.snapshots || {}).length);
  (clearTimeout as ClearBrowserTimeout)(getLeaderboardRequestTimer());
  renderRankingsSurface(target);
  setLeaderboardRequestTimer((setTimeout as unknown as SetBrowserTimeout)(() => leaderboardSnapshotAck({ success: false, error: "Rankings sync timed out. Try again." }, target, requestId), SOCIAL_REQUEST_TIMEOUT_MS));
  (socialHost() as BrowserReadHost).emitServer("get-leaderboard-snapshot", { scope: state.leaderboard.scope, metric: state.leaderboard.metric }, (snapshot) => leaderboardSnapshotAck(snapshot, target, requestId));
}

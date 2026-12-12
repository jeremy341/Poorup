// PARLOR SURFACE BINDINGS: the click/submit dispatch handlers for
// the rankings, social and player-card surfaces (both the in-game
// modal and the full-page variants) plus the profile player-list.
// Selector order inside each dispatch chain must match the main.js
// if-chain exactly. emitServer and leaveRoomForHome are injected.
import { $ } from "../public/clientDom.js";
import { state } from "./clientState.js";
import { closeSurface, openConfirmModal } from "../client-ts/clientSurfaces.js";
import { openAccountModal } from "./clientAccountIdentity.js";
import { createVoteKickUi } from "../public/clientVoteKickUi.js";
import { createSocialActions } from "../client-v2/src/desktop/socialActions.js";
import { createRankingsControls } from "../client-v2/src/desktop/rankingsControls.js";
import { isRankingMetric } from "../public/clientRankingModel.js";
import {
  announceSocialNotification,
  renderSocialSurface,
  openRankingsSurface,
  renderRankingsSurface,
  openPlayerSurface,
  renderPlayerSurface,
  requestLeaderboardSnapshot,
  requestSocialData,
  RANKING_ORDER,
  beginFriendRequestAction,
  finishFriendRequestAction,
} from "../public/clientSocialSurfaces.js";

import type { ClientState } from "./clientState.js";
import type { PresencePlayer } from "../client-v2/src/gameplay/roomPresence.js";
import type { createRoomVoteController } from "../client-v2/src/gameplay/roomVote.js";
import type { SocialReply } from "../client-v2/src/desktop/socialState.js";

type SocialHost = Parameters<typeof createSocialActions>[0];
type RankingsHost = Parameters<typeof createRankingsControls>[0];
type VoteUi = ReturnType<typeof createRoomVoteController>;
type VoteUpdate = Exclude<Parameters<VoteUi["update"]>, []>;
type VoteOptions = NonNullable<Parameters<typeof createRoomVoteController>[1]>;
type Emitter = typeof import("./clientSocketAdapter.js").emitServer;
type PendingButton = HTMLButtonElement & { _pendingTimer?: ReturnType<typeof setTimeout> | null };
type ActionReply = SocialReply & { readonly history?: ClientState["selectedPlayerHistory"] };
type PlayerAction = (targetId: string | undefined, button: PendingButton) => void;
interface SelectedPlayer {
  readonly accountId?: string;
  readonly serverId?: string;
  readonly roomPlayerId?: string;
  readonly id?: string;
}
interface ParlorHost {
  emitServer: Emitter;
  leaveRoomForHome(): void;
  removeComputerPlayer(): void;
  openComputerProfile(id: string): void;
}

let host: ParlorHost = { emitServer: noop, leaveRoomForHome: noop, removeComputerPlayer: noop, openComputerProfile: noop };
let roomVoteKickUi: VoteUi | null = null;
const SOCIAL_ACTION_TIMEOUT_MS = 8000;

function noop(): void {}

function beginPendingAction(button: PendingButton | null): boolean {
  if (!button || button.disabled || button.dataset.pending === "true") return false;
  const label = button.querySelector(".cta-text, .t-label");
  button.dataset.pending = "true";
  if (label) button.dataset.pendingLabel = label.textContent!;
  button.disabled = true;
  button.setAttribute("aria-busy", "true");
  if (label) label.textContent = "PROCESSING…";
  button._pendingTimer = setTimeout(() => {
    if (button.dataset.pending !== "true") return;
    finishPendingAction(button);
    announceSocialNotification({ body: "That social action timed out. Try again." });
  }, SOCIAL_ACTION_TIMEOUT_MS);
  return true;
}

function finishPendingAction(button: PendingButton | null, labelText = ""): void {
  if (!button) return;
  clearTimeout(button._pendingTimer as ReturnType<typeof setTimeout> | undefined);
  button._pendingTimer = null;
  const label = button.querySelector(".cta-text, .t-label");
  const original = button.dataset.pendingLabel;
  delete button.dataset.pending;
  delete button.dataset.pendingLabel;
  button.removeAttribute("aria-busy");
  if (label) label.textContent = labelText || original || label.textContent;
  button.disabled = false;
}

function pendingActionError(button: PendingButton, response: ActionReply | null | undefined, fallback: string): void {
  finishPendingAction(button);
  announceSocialNotification({ body: response?.error || fallback });
}

function onPlayerListClick(event: Event): void {
  if (!(event.target instanceof Element)) return;
  const player = event.target.closest<HTMLElement>("[data-player-id]");
  if (player) openPlayerSurface(player.dataset.playerId);
}

const { bindRankingsListeners } = createRankingsControls({
  state, rankingOrder: RANKING_ORDER as RankingsHost["rankingOrder"],
  isRankingMetric: isRankingMetric as RankingsHost["isRankingMetric"], requestTimeout: SOCIAL_ACTION_TIMEOUT_MS,
  getDocument: () => document, onNextFrame: run => requestAnimationFrame(run),
  setTimeout: (callback, ms) => (setTimeout as typeof window.setTimeout)(callback, ms), clearTimeout: timer => clearTimeout(timer as number | undefined),
  emitServer: (...args) => host.emitServer(...args),
  closeSurface, leaveRoomForHome, openPlayerSurface, openRankingsSurface, renderRankingsSurface, requestLeaderboardSnapshot,
});

const { bindSocialListeners, onPlayerFriend } = createSocialActions({
  // These controllers share the active browser object, including lazily
  // initialized search fields. They must not receive detached copies.
  state: state as typeof state & SocialHost["state"],
  getDocument: () => document, renderSocialSurface, requestSocialData, beginFriendRequestAction, finishFriendRequestAction,
  notice: copy => announceSocialNotification(copy),
  openAccountModal, openPlayerSurface, renderPlayerSurface, leaveRoomForHome, closeSurface,
  openComputerProfile: id => host.openComputerProfile(id),
  emitServer: (...args) => host.emitServer(...args),
  setTimeout: (callback, ms) => (setTimeout as typeof window.setTimeout)(callback, ms),
  clearTimeout: timer => clearTimeout(timer as number | undefined),
  beginPendingAction, finishPendingAction, pendingActionError,
});

function playerModalGuards(target: Element): boolean {
  if (target.closest("#player-modal-close")) {
    closeSurface("#player-modal");
    return true;
  }
  if (target.closest("#player-modal-back")) {
    state.selectedPlayerView = "profile";
    renderPlayerSurface();
    return true;
  }
  const historyScope = target.closest<HTMLElement>("[data-player-history-scope]");
  if (historyScope) {
    state.selectedPlayerHistoryScope = historyScope.dataset.playerHistoryScope || "all";
    renderPlayerSurface();
    return true;
  }
  return false;
}

function playerActionEnabled(action: PendingButton | null): action is PendingButton {
  if (!action) return false;
  if (action.disabled) return false;
  return Boolean(state.selectedPlayer);
}

function onPlayerInvite(targetId: string | undefined, trigger: PendingButton): void {
  host.emitServer("send-room-invite", { targetAccountId: targetId }, (response?: ActionReply | null) => {
    if (response?.success === false) {
      pendingActionError(trigger, response, "Room invite could not be sent.");
      return;
    }
    finishPendingAction(trigger, "INVITE SENT");
    announceSocialNotification({ title: "ROOM INVITE", body: "Invite sent to the player." });
  });
}

function onPlayerHistory(targetId: string | undefined, trigger: PendingButton): void {
  host.emitServer("get-match-history", { accountId: targetId }, (response?: ActionReply | null) => {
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

function onPlayerBlock(targetId: string | undefined, trigger: PendingButton): void {
  host.emitServer("block-player", { otherAccountId: targetId }, (response?: ActionReply | null) => {
    if (response?.success === false) {
      pendingActionError(trigger, response, "Player could not be blocked.");
      return;
    }
    finishPendingAction(trigger);
    announceSocialNotification({ title: "PLAYER BLOCKED", body: "Hidden from your social surfaces. Room chat pauses for you and them while you share a room." });
    closeSurface("#player-modal");
  });
}

function onPlayerReport(targetId: string | undefined, trigger: PendingButton): void {
  host.emitServer("report-player", { otherAccountId: targetId, reason: "player report from in-room card" }, (response?: ActionReply | null) => {
    if (response?.success === false) {
      pendingActionError(trigger, response, "Report could not be submitted.");
      return;
    }
    finishPendingAction(trigger);
    announceSocialNotification({ title: "PLAYER REPORT", body: "Report recorded for review." });
    closeSurface("#player-modal");
  });
}

const PLAYER_ACTIONS: Readonly<Partial<Record<string, PlayerAction>>> = {
  friend: onPlayerFriend,
  invite: onPlayerInvite,
  history: onPlayerHistory,
  block: onPlayerBlock,
  report: onPlayerReport,
};

function confirmComputerPlayerRemoval(): void {
  closeSurface("#player-modal");
  openConfirmModal({
    title: "Remove computer player?",
    message: "This takes the computer seat off the table. You can add one again from the player list.",
    confirmLabel: "REMOVE",
    confirmTone: "red",
    onConfirm: () => host.removeComputerPlayer(),
  });
}

function requestPlayerVoteKick(player: SelectedPlayer): void {
  const targetId = player.serverId || player.roomPlayerId || player.id;
  if (targetId && roomVoteKickUi) roomVoteKickUi.requestStart(targetId, state.players);
}

function dispatchPlayerCardAction(action: PendingButton, player: SelectedPlayer): void {
  if (action.dataset.playerAction === "remove-computer") {
    confirmComputerPlayerRemoval();
    return;
  }
  if (action.dataset.playerAction === "vote-kick") {
    requestPlayerVoteKick(player);
    return;
  }
  const handler = PLAYER_ACTIONS[action.dataset.playerAction!];
  if (handler && beginPendingAction(action)) handler(player.accountId, action);
}

function handlePlayerCardClick(event: Event): void {
  if (!(event.target instanceof Element) || playerModalGuards(event.target)) return;
  const action = event.target.closest<PendingButton>("[data-player-action]");
  if (!playerActionEnabled(action)) return;
  const player = state.selectedPlayer as SelectedPlayer;
  dispatchPlayerCardAction(action, player);
}

function leaveRoomForHome(): void {
  host.leaveRoomForHome();
}

function closeScrimRankings(): void {
  closeSurface("#rankings-modal");
}

function closeScrimPlayer(): void {
  closeSurface("#player-modal");
}

function bindPlayerListeners(): void {
  roomVoteKickUi?.destroy();
  roomVoteKickUi = createVoteKickUi({ container: $("#room-votekick-host") as HTMLElement | null, emit: host.emitServer } satisfies VoteOptions);
  $("#player-card")?.addEventListener("click", handlePlayerCardClick);
  $("#rankings-scrim")?.addEventListener("click", closeScrimRankings);
  $("#player-scrim")?.addEventListener("click", closeScrimPlayer);
}

export function bindParlorSurfaces(hooks: Partial<ParlorHost>): void {
  host = { ...host, ...hooks };
  $("#player-list")?.addEventListener("click", onPlayerListClick);
  bindRankingsListeners();
  bindSocialListeners();
  bindPlayerListeners();
}

export function syncRoomVoteKickUi(vote: VoteUpdate[0], players?: readonly PresencePlayer[], serverTime?: number): void {
  // The actual presence owner supplies the same game seats, with their names
  // and identifiers intact; the general presence type only needs a subset.
  roomVoteKickUi?.update(vote, players as VoteUpdate[1], serverTime);
}

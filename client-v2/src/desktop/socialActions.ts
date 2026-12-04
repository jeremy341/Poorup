// Shared Social-page/card inputs. Existing player-card and room controllers
// remain in charge of the modal lifecycle and the seat.
import { SOCIAL_PAGE, SOCIAL_CARD, SOCIAL_REQUEST_TIMEOUT_MS, socialTab } from "./socialState.js";
import type { SocialState, SocialDraw, SocialIdentity, SocialPlayer, SocialRefresh, SocialReply, SocialSurface, SocialTimers } from "./socialState.js";

interface SocialCommands {
  "respond-friend-request": { friendshipId: string; accept: boolean };
  "cancel-friend-request": { friendshipId: string };
  "respond-room-invite": { inviteId?: string; accept: boolean };
  "mark-notification-read": { notificationId?: string };
  "clear-recent-players": Record<string, never>;
  "search-players": { query: string };
  "remove-friend": { otherAccountId?: string };
  "send-friend-request": { targetAccountId?: string };
}
interface SearchReply extends SocialReply {
  readonly players?: readonly SocialPlayer[];
}
type SocialEvent = keyof SocialCommands;

interface SocialActionsHost extends SocialTimers, Pick<SocialIdentity, "beginFriendRequestAction" | "finishFriendRequestAction"> {
  readonly state: SocialState;
  getDocument(): Document;
  emitServer<E extends SocialEvent>(event: E, payload: SocialCommands[E], ack: (response?: E extends "search-players" ? SearchReply : SocialReply) => void): void;
  renderSocialSurface: SocialDraw;
  requestSocialData: SocialRefresh;
  notice(copy: { title?: string; body: string }): void;
  openAccountModal(mode: "register", trigger: HTMLElement | null): void;
  openComputerProfile(id: string): void;
  openPlayerSurface(id?: string): void;
  renderPlayerSurface(): void;
  leaveRoomForHome(): void;
  closeSurface(selector: "#social-modal"): void;
  beginPendingAction(button: HTMLButtonElement): boolean;
  finishPendingAction(button: HTMLButtonElement): void;
  pendingActionError(button: HTMLButtonElement, response: SocialReply | undefined, fallback: string): void;
}

function socialRenderTarget(event: Event): SocialSurface {
  return event.currentTarget instanceof HTMLElement && event.currentTarget.id === "social-page-content" ? SOCIAL_PAGE : SOCIAL_CARD;
}

export function createSocialActions(host: SocialActionsHost) {
  const { state, renderSocialSurface, requestSocialData, notice } = host;
  const $ = (selector: string) => host.getDocument().querySelector<HTMLElement>(selector);
  let latestSearch = 0;
  let searchTimer: number | null = null;

  function onSocialPlayer(player: HTMLElement) {
    const id = player.dataset.socialPlayer;
    if (id?.startsWith("computer:")) {
      host.openComputerProfile(id.slice("computer:".length));
      return;
    }
    host.openPlayerSurface(id);
  }

  function renderFriendRequestSurfaces() {
    renderSocialSurface(SOCIAL_CARD);
    if ($(SOCIAL_PAGE)) renderSocialSurface(SOCIAL_PAGE);
  }

  function submitFriendRequestAction(button: HTMLButtonElement, action: { kind: "respond"; accept: boolean } | { kind: "cancel" }) {
    if (button.disabled) return;
    const friendshipId = button.dataset.friendshipId;
    if (!friendshipId) return;
    const token = host.beginFriendRequestAction(friendshipId);
    if (!token) return;
    const surface = button.closest(SOCIAL_PAGE) ? SOCIAL_PAGE : SOCIAL_CARD;
    const document = host.getDocument();
    const row = button.closest(".social-request-row");
    const restoreAction = !!row?.contains(document.activeElement);
    const pressedAction = button.dataset.socialRequest;
    const cancel = button.hasAttribute("data-social-request-cancel");
    renderFriendRequestSurfaces();
    const focusAnchor = restoreAction ? document.activeElement : null;
    const renderResult = (success: boolean) => {
      const restore = focusAnchor && document.activeElement === focusAnchor;
      renderFriendRequestSurfaces();
      if (!restore) return;
      const card = $(surface);
      const actions = [...(card?.querySelectorAll<HTMLButtonElement>("[data-friendship-id]") || [])];
      const target = success ? actions.find(node => !node.disabled) : actions.find(node => node.dataset.friendshipId === friendshipId
        && (cancel ? node.hasAttribute("data-social-request-cancel") : node.dataset.socialRequest === pressedAction) && !node.disabled);
      (target || card?.querySelector<HTMLElement>(".social-feed"))?.focus({ preventScroll: true });
    };
    const timer = host.setTimeout(() => {
      if (!host.finishFriendRequestAction(friendshipId, token)) return;
      renderResult(false);
      notice({ body: "That friend request action timed out. Try again." });
    }, SOCIAL_REQUEST_TIMEOUT_MS);
    const settle = (response?: SocialReply) => {
      host.clearTimeout(timer);
      if (!host.finishFriendRequestAction(friendshipId, token)) return;
      if (!response?.success) {
        renderResult(false);
        notice({ body: response?.error || "Friend request could not be updated. Try again." });
        return;
      }
      // A stale row cannot be acted on again during the refresh.
      for (const key of ["requests", "outgoing"] as const) {
        if (state.social?.[key]) state.social[key] = state.social[key].filter(row => String(row.id) !== String(friendshipId));
      }
      renderResult(true);
      const message = action.kind === "cancel" ? "Friend request canceled."
        : action.accept ? "Friend request accepted." : "Friend request declined.";
      notice({ title: "FRIEND REQUEST", body: message });
      requestSocialData(surface, { preserveFocus: true });
    };
    if (action.kind === "cancel") host.emitServer("cancel-friend-request", { friendshipId }, settle);
    else host.emitServer("respond-friend-request", { friendshipId, accept: action.accept }, settle);
  }

  function lightweightAction<E extends "respond-room-invite" | "mark-notification-read" | "clear-recent-players">(
    button: HTMLButtonElement, event: E, payload: SocialCommands[E], surface: SocialSurface, fallback: string, copy?: { title: string; body: string },
  ) {
    if (!host.beginPendingAction(button)) return;
    host.emitServer(event, payload, response => {
      if (response?.success === false) {
        host.pendingActionError(button, response, fallback);
        return;
      }
      host.finishPendingAction(button);
      if (copy) notice(copy);
      requestSocialData(surface);
    });
  }

  function onSocialInvite(button: HTMLButtonElement) {
    const accept = button.dataset.socialInvite === "accept";
    lightweightAction(button, "respond-room-invite", { inviteId: button.dataset.inviteId, accept }, button.closest(SOCIAL_PAGE) ? SOCIAL_PAGE : SOCIAL_CARD,
      "Room invite could not be updated.", { title: "ROOM INVITE", body: accept ? "Invite accepted." : "Invite declined." });
  }

  const clicks: readonly (readonly [string, (node: HTMLButtonElement, event: Event) => void])[] = [
    ["[data-social-tab]", (button, event) => { state.socialTab = socialTab(button.dataset.socialTab); renderSocialSurface(socialRenderTarget(event)); }],
    ["[data-social-action=account]", button => host.openAccountModal("register", button)],
    ["[data-social-retry]", (_button, event) => requestSocialData(socialRenderTarget(event))],
    ["[data-social-player]", onSocialPlayer],
    ["[data-social-request]", button => submitFriendRequestAction(button, { kind: "respond", accept: button.dataset.socialRequest === "accept" })],
    ["[data-social-invite]", onSocialInvite],
    ["[data-notification-read]", button => lightweightAction(button, "mark-notification-read", { notificationId: button.dataset.notificationRead },
      button.closest(SOCIAL_PAGE) ? SOCIAL_PAGE : SOCIAL_CARD, "Notification could not be marked read.")],
    ["[data-social-clear-recent]", (button, event) => lightweightAction(button, "clear-recent-players", {}, socialRenderTarget(event),
      "Recent players could not be cleared.", { title: "RECENT PLAYERS", body: "Recent player history cleared." })],
    ["[data-social-request-cancel]", button => submitFriendRequestAction(button, { kind: "cancel" })],
    [".social-close, #social-close", (_button, event) => {
      if (socialRenderTarget(event) === SOCIAL_PAGE) host.leaveRoomForHome();
      else host.closeSurface("#social-modal");
    }],
  ];

  function handleSocialClick(event: Event) {
    const target = event.target;
    if (!(target instanceof Element)) return;
    for (const [selector, handler] of clicks) {
      const button = target.closest<HTMLButtonElement>(selector);
      if (!button) continue;
      handler(button, event);
      return;
    }
  }

  function handleSocialSubmit(event: Event) {
    if (!(event.target instanceof HTMLFormElement) || !event.target.matches("[data-social-search-form]")) return;
    event.preventDefault();
    const input = event.target.querySelector<HTMLInputElement>("[data-social-search-input]");
    state.socialSearchQuery = input?.value || "";
    input?.setAttribute("value", state.socialSearchQuery);
    const surface = socialRenderTarget(event);
    const requestId = ++latestSearch;
    host.clearTimeout(searchTimer);
    state.socialSearchResults = [];
    state.socialSearchError = "";
    if (state.socialSearchQuery.trim().length < 3) {
      state.socialSearchLoading = false;
      renderSocialSurface(surface);
      return;
    }
    state.socialSearchLoading = true;
    renderSocialSurface(surface);
    function settle(response?: SearchReply) {
      if (requestId !== latestSearch) return;
      host.clearTimeout(searchTimer);
      searchTimer = null;
      state.socialSearchLoading = false;
      state.socialSearchError = response?.success === false ? response.error || "Player search is unavailable." : "";
      state.socialSearchResults = response?.players || [];
      renderSocialSurface(surface);
    }
    searchTimer = host.setTimeout(() => settle({ success: false, error: "Player search timed out. Try again." }), SOCIAL_REQUEST_TIMEOUT_MS);
    host.emitServer("search-players", { query: input?.value || "" }, settle);
  }

  function onPlayerFriend(targetId: string | undefined, trigger: HTMLButtonElement) {
    const accepted = state.selectedPlayerRelationship === "accepted"
      || (state.selectedPlayerRelationship === "none" && (state.social.friends || []).some(friend => friend.id === targetId));
    function settle(response?: SocialReply) {
      if (response?.success === false) {
        host.pendingActionError(trigger, response, accepted ? "Friend could not be removed." : "Friend request could not be sent.");
        return;
      }
      host.finishPendingAction(trigger);
      state.selectedPlayerRelationship = accepted ? "none" : "requested";
      if (accepted) state.social.friends = (state.social.friends || []).filter(friend => friend.id !== targetId);
      notice({ title: accepted ? "FRIEND REMOVED" : "FRIEND REQUEST", body: accepted ? "Friend removed." : "Friend request sent." });
      host.renderPlayerSurface();
    }
    if (accepted) host.emitServer("remove-friend", { otherAccountId: targetId }, settle);
    else host.emitServer("send-friend-request", { targetAccountId: targetId }, settle);
  }

  const closeScrimSocial = () => host.closeSurface("#social-modal");
  function bindSocialListeners() {
    for (const surface of [SOCIAL_CARD, SOCIAL_PAGE]) {
      $(surface)?.addEventListener("click", handleSocialClick);
      $(surface)?.addEventListener("submit", handleSocialSubmit);
    }
    $("#social-scrim")?.addEventListener("click", closeScrimSocial);
  }

  return { bindSocialListeners, onPlayerFriend };
}

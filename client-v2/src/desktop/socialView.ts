// Visible Social page/card projection. Relationships, actions, and refreshes
// remain with the signed-in snapshot/action controllers.
import type { PixelFace } from "./lobbySetup.js";
import type { SocialPlayer, SocialSnapshot, SocialState, SocialTab } from "./socialState.js";

type SocialViewState = Readonly<Pick<SocialState, "account" | "socialTab" | "socialLoading" | "socialError" |
  "socialSearchQuery" | "socialSearchLoading" | "socialSearchError" | "socialSearchResults">> & {
  readonly social: SocialSnapshot | null;
  readonly phase: string;
  readonly players: readonly (SocialPlayer & { readonly serverId?: string; readonly bot?: boolean })[];
  readonly roomCode?: string | null;
};

export interface SocialFriendRow {
  readonly id: string;
  readonly name: string;
  readonly line: string;
  readonly face: PixelFace;
}

export type SocialRowAction = "BOT" | "VIEW" | "REVISIT";

// One row as React draws it: only what is on screen, never the source record.
export type SocialRow = SocialFriendRow & { readonly action: SocialRowAction };

export type SocialRoster<Row> = { readonly kind: "no-room" | "alone" } | { readonly kind: "rows"; readonly rows: readonly Row[] };

export type SocialSearchResults<Row> =
  | { readonly kind: "none" | "searching" | "no-match" }
  | { readonly kind: "error"; readonly message: string }
  | { readonly kind: "rows"; readonly rows: readonly Row[] };

export interface SocialRequestView<Row> {
  readonly id: string;
  readonly pending: boolean;
  readonly row: Row;
}

export interface SocialInviteView {
  readonly id: string;
  readonly roomName: string;
  readonly visibility: string;
  readonly expires: string;
}

export interface SocialNotificationView {
  readonly id: string;
  readonly title: string;
  readonly body: string;
  readonly date: string;
  readonly unread: boolean;
}

export type SocialBody<Row> =
  | { readonly kind: "signin" }
  | { readonly kind: "friends"; readonly emptyMessage: string | null; readonly rows: readonly Row[] }
  | { readonly kind: "requests"; readonly incoming: readonly SocialRequestView<Row>[]; readonly outgoing: readonly SocialRequestView<Row>[] }
  | { readonly kind: "invites"; readonly invites: readonly SocialInviteView[] }
  | { readonly kind: "recent"; readonly rows: readonly Row[] }
  | { readonly kind: "notifications"; readonly notifications: readonly SocialNotificationView[] };

export interface SocialViewModel<Row> {
  // A new number per paint: React replaces the nodes, as the HTML renderer does.
  readonly revision: number;
  readonly surfaceKey: "page" | "modal";
  readonly signedIn: boolean;
  readonly returnBar: { readonly closeId: string; readonly label: string; readonly roomCode: string } | null;
  readonly friendsCount: number;
  readonly pendingCount: number;
  readonly inboxCount: number;
  readonly sync: null | { readonly kind: "loading" | "error"; readonly message: string };
  readonly searchValue: string;
  readonly searchResults: SocialSearchResults<Row>;
  readonly tabs: readonly { readonly id: SocialTab; readonly label: string; readonly count: number; readonly active: boolean }[];
  readonly networkLabel: string;
  readonly feedSource: string;
  readonly activeLabel: string;
  readonly body: SocialBody<Row>;
  readonly phaseLabel: string;
  readonly roomValue: string;
  readonly seatedValue: string;
  readonly roster: SocialRoster<Row>;
}

export type SocialSurfaceModel = SocialViewModel<SocialRow | null>;

interface SocialViewHost {
  readonly state: SocialViewState;
  getDocument(): Pick<Document, "activeElement">;
  escape(value: unknown): string;
  surfaceCard(target: string, fallback: string): HTMLElement | null;
  tableReturnBarHTML(closeId: string, label: string): string;
  friendRequestPending(id: string | number): boolean;
  socialFriendRowView(player: SocialPlayer): SocialFriendRow;
  socialPlayerRowHTML(player: SocialPlayer | undefined, action?: SocialRowAction): string;
  hasSurfaceRenderer(): boolean;
  renderSurface(card: HTMLElement, model: SocialSurfaceModel): boolean;
}

export function socialGuestGateHTML(surfaceKey = "social") {
  const titleId = `social-${surfaceKey}-guest-title`;
  return `<section class="social-guest-gate" data-social-guest-gate role="status" tabindex="-1" aria-labelledby="${titleId}">
    <div class="social-guest-gate-card">
      <span class="t-micro g400">ACCOUNT GATE</span>
      <h3 class="t-section g100" id="${titleId}">YOU DO NOT HAVE AN ACCOUNT</h3>
      <p class="t-body ink-2">Create an account to keep friends, invitations, and social history across rooms.</p>
      <button class="cta-red" type="button" data-social-action="account"><span class="cta-text cta-text-sm">CREATE ACCOUNT</span></button>
    </div>
  </section>`;
}

const FRIENDS_EMPTY_COPY = "NO FRIENDS YET. Search by username or open someone from the table.";

const SOCIAL_TABS: readonly (readonly [SocialTab, string])[] = [["friends", "FRIENDS"], ["requests", "REQUESTS"], ["invites", "INVITES"], ["recent", "RECENT"], ["notifications", "INBOX"]];

type RowRenderer<Row> = (player: SocialPlayer | undefined, action: SocialRowAction) => Row;

export function createSocialView({
  state, getDocument, escape: esc, surfaceCard, tableReturnBarHTML,
  friendRequestPending, socialFriendRowView, socialPlayerRowHTML, hasSurfaceRenderer, renderSurface,
}: SocialViewHost) {
  function socialRoster<Row>(row: RowRenderer<Row>): SocialRoster<Row> {
    const activeRoom = state.phase !== "home" && state.players?.length;
    if (!activeRoom) return { kind: "no-room" };
    const roster = state.players.filter((player) => player.id !== "p1").slice(0, 8);
    if (!roster.length) return { kind: "alone" };
    return { kind: "rows", rows: roster.map((player) => row({ ...player, id: player.serverId || player.id }, player.bot ? "BOT" : "VIEW")) };
  }

  function listCount(list?: readonly unknown[] | null) {
    return (list || []).length;
  }

  function unreadCount(social: SocialSnapshot) {
    return (social.notifications || []).filter((item) => !item.readAt).length;
  }

  function requestsTotal(social: SocialSnapshot) {
    return listCount(social.requests) + listCount(social.invites);
  }

  function pendingTotal(social: SocialSnapshot) {
    return listCount(social.requests) + listCount(social.outgoing);
  }

  function tabCount(id: SocialTab, social: SocialSnapshot, count: number) {
    if (id === "friends") return listCount(social.friends);
    if (id === "requests") return count;
    if (id === "invites") return listCount(social.invites);
    if (id === "recent") return listCount(social.recentPlayers);
    return unreadCount(social);
  }

  function activeTabLabel(tabs: typeof SOCIAL_TABS) {
    const found = tabs.find(([id]) => id === state.socialTab);
    return found ? found[1] : "FRIENDS";
  }

  function socialSearchResults<Row>(row: RowRenderer<Row>): SocialSearchResults<Row> {
    const results = state.socialSearchResults || [];
    if (state.socialSearchLoading) return { kind: "searching" };
    if (state.socialSearchError) return { kind: "error", message: String(state.socialSearchError) };
    if (!results.length) return { kind: String(state.socialSearchQuery || "").trim().length >= 3 ? "no-match" : "none" };
    return { kind: "rows", rows: results.map((player) => row(player, "VIEW")) };
  }

  function socialSnapshotHasRows() {
    return Object.values(state.social || {}).some((value) => Array.isArray(value) && value.length > 0);
  }

  function socialSyncStatus(): SocialViewModel<never>["sync"] {
    if (!state.account?.account) return null;
    if (state.socialLoading) {
      return { kind: "loading", message: `SYNCING SOCIAL…${socialSnapshotHasRows() ? " LAST SYNC SHOWN BELOW." : ""}` };
    }
    if (!state.socialError) return null;
    return { kind: "error", message: `${state.socialError}${socialSnapshotHasRows() ? " LAST SYNC SHOWN BELOW." : ""}` };
  }

  function requestsBody<Row>(social: SocialSnapshot, row: RowRenderer<Row>): SocialBody<Row> {
    const request = (id: string | number, player: SocialPlayer | undefined) => ({ id: String(id), pending: friendRequestPending(id), row: row(player, "VIEW") });
    return {
      kind: "requests",
      incoming: social.requests?.map((item) => request(item.id, item.from)) || [],
      outgoing: social.outgoing?.map((item) => request(item.id, item.to)) || [],
    };
  }

  function socialDateLabel(value?: string | null) {
    const date = value ? new Date(value) : null;
    if (!date || Number.isNaN(date.getTime())) return "";
    return date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).toUpperCase();
  }

  function invitesBody<Row>(social: SocialSnapshot): SocialBody<Row> {
    return {
      kind: "invites",
      invites: (social.invites || []).map((invite) => ({
        id: String(invite.id), roomName: String(invite.roomName || "AFTER HOURS"),
        visibility: String(invite.visibility || "public").toUpperCase(), expires: socialDateLabel(invite.expiresAt) || "-",
      })),
    };
  }

  function notificationsBody<Row>(social: SocialSnapshot): SocialBody<Row> {
    return {
      kind: "notifications",
      notifications: (social.notifications || []).map((notification) => ({
        id: String(notification.id), title: String(notification.title), body: String(notification.body),
        date: socialDateLabel(notification.createdAt), unread: !notification.readAt,
      })),
    };
  }

  function socialTabBody<Row>(social: SocialSnapshot, signedIn: boolean, row: RowRenderer<Row>): SocialBody<Row> {
    if (!signedIn) return { kind: "signin" };
    if (state.socialTab === "friends") {
      return { kind: "friends", emptyMessage: social.friends?.length ? null : FRIENDS_EMPTY_COPY, rows: (social.friends || []).map((player) => row(player, "VIEW")) };
    }
    if (state.socialTab === "requests") return requestsBody(social, row);
    if (state.socialTab === "invites") return invitesBody(social);
    if (state.socialTab === "recent") return { kind: "recent", rows: (social.recentPlayers || []).map((player) => row(player, "REVISIT")) };
    return notificationsBody(social);
  }

  function socialRailContext(signedIn: boolean) {
    const networkLabel = signedIn ? "ACCOUNT SYNC" : "GUEST VIEW";
    const feedSource = signedIn ? "SERVER-SYNCED" : "ACCOUNT REQUIRED";
    const phaseLabel = state.phase === "home" ? "NO ROOM" : "IN ROOM";
    return { networkLabel, feedSource, phaseLabel };
  }

  function socialTableContext() {
    const home = state.phase === "home";
    const roomValue = home ? "-" : String(state.roomCode || "PUBLIC");
    const seatedValue = home ? "-" : String(state.players.length);
    return { roomValue, seatedValue };
  }

  let revision = 0;

  function socialSurfaceView<Row>(card: HTMLElement, row: RowRenderer<Row>): SocialViewModel<Row> {
    const social = state.social || {};
    const signedIn = Boolean(state.account?.account);
    const pageSurface = card.id === "social-page-content";
    const count = requestsTotal(social);
    revision += 1;
    return {
      revision, signedIn, surfaceKey: pageSurface ? "page" : "modal",
      returnBar: pageSurface ? null : { closeId: "social-close", label: "Social", roomCode: String(state.roomCode || "") },
      friendsCount: listCount(social.friends), pendingCount: pendingTotal(social), inboxCount: unreadCount(social),
      sync: socialSyncStatus(),
      searchValue: String(state.socialSearchQuery || ""),
      searchResults: signedIn ? socialSearchResults(row) : { kind: "none" },
      tabs: SOCIAL_TABS.map(([id, label]) => ({ id, label, count: tabCount(id, social, count), active: state.socialTab === id })),
      activeLabel: activeTabLabel(SOCIAL_TABS), body: socialTabBody(social, signedIn, row),
      ...socialRailContext(signedIn), ...socialTableContext(), roster: socialRoster(row),
    };
  }

  // From here to the focus helpers: the HTML renderer of that model.
  type HtmlView = SocialViewModel<string>;

  function searchResultsHTML(results: HtmlView["searchResults"]) {
    if (results.kind === "searching") return `<p class="t-micro ink-3" data-social-search-status aria-live="polite">SEARCHING…</p>`;
    if (results.kind === "error") return `<p class="t-micro red" data-social-search-status role="alert">${esc(results.message)}</p>`;
    if (results.kind === "no-match") return `<p class="t-micro ink-3">NO EXACT USERNAME MATCH.</p>`;
    return results.kind === "rows" ? results.rows.join("") : "";
  }

  function syncStatusHTML(sync: HtmlView["sync"]) {
    if (!sync) return "";
    if (sync.kind === "loading") return `<p class="t-micro ink-3 social-sync-status" data-social-sync-status aria-live="polite">${sync.message}</p>`;
    return `<div class="social-sync-status social-sync-error" data-social-sync-status role="alert"><p class="t-body ink-2">${esc(sync.message)}</p><button class="btn-dark" type="button" data-social-retry><span class="t-label f11">TRY AGAIN</span></button></div>`;
  }

  function rosterHTML(roster: HtmlView["roster"]) {
    if (roster.kind === "no-room") return `<div class="social-context-empty"><span class="t-micro g400">NO ACTIVE ROOM</span><span class="t-body ink-2">Join a table to see the people currently sharing it.</span></div>`;
    return roster.kind === "rows" ? roster.rows.join("") : `<div class="social-context-empty"><span class="t-micro ink-3">ONLY YOU AT THE TABLE</span></div>`;
  }

  function requestsHTML({ incoming, outgoing }: Extract<HtmlView["body"], { kind: "requests" }>) {
    const pending = (request: SocialRequestView<string>) => request.pending ? ' disabled aria-busy="true"' : "";
    const accept = incoming.map((request) => `<div class="social-request-row">${request.row}<div class="social-request-actions"><button class="btn-dark social-request-accept" type="button" data-social-request="accept" data-friendship-id="${esc(request.id)}"${pending(request)}><span class="t-label f11">ACCEPT</span></button><button class="btn-dark" type="button" data-social-request="decline" data-friendship-id="${esc(request.id)}"${pending(request)}><span class="t-label f11">DECLINE</span></button></div></div>`).join("");
    const cancel = outgoing.map((request) => `<div class="social-request-row">${request.row}<div class="social-request-actions"><span class="t-micro ink-3">REQUEST SENT</span><button class="btn-dark" type="button" data-social-request-cancel data-friendship-id="${esc(request.id)}"${pending(request)}><span class="t-label f11">CANCEL</span></button></div></div>`).join("");
    return accept || cancel ? `${accept}${cancel}` : `<p class="t-body ink-3 social-empty">NO PENDING REQUESTS.</p>`;
  }

  function invitesHTML(invites: readonly SocialInviteView[]) {
    return invites.length ? invites.map((invite) => `<div class="social-invite-row"><div><strong class="t-label f12 g100">${esc(invite.roomName)}</strong><span class="t-micro ink-3">${invite.visibility} ROOM · EXPIRES ${esc(invite.expires)}</span></div><div class="social-request-actions"><button class="cta-red" type="button" data-social-invite="accept" data-invite-id="${esc(invite.id)}"><span class="cta-text cta-text-sm">JOIN</span></button><button class="btn-dark" type="button" data-social-invite="decline" data-invite-id="${esc(invite.id)}"><span class="t-label f11">DECLINE</span></button></div></div>`).join("") : `<p class="t-body ink-3 social-empty">NO ROOM INVITES.</p>`;
  }

  function recentHTML(rows: readonly string[]) {
    const body = rows.length ? rows.join("") : `<p class="t-body ink-3 social-empty">NO RECENT PLAYERS YET. COMPLETE A MATCH TO BUILD YOUR TABLE HISTORY.</p>`;
    return `<div class="recent-players-wrap"><div class="recent-players-actions"><span class="t-micro ink-3">LAST 30 DAYS · 20 PLAYERS MAX</span><div class="recent-players-clear"><button class="btn-dark" type="button" data-social-clear-recent><span class="t-label f11">CLEAR RECENT PLAYERS</span></button><span class="t-micro ink-3">Removes this list only; friends stay.</span></div></div>${body}</div>`;
  }

  function notificationsHTML(notifications: readonly SocialNotificationView[]) {
    return notifications.length ? notifications.map((notification) => `<div class="social-notification-row${notification.unread ? " is-unread" : ""}"><div><strong class="t-label f12 g100">${esc(notification.title)}</strong><span class="t-body ink-2">${esc(notification.body)}</span><span class="t-micro ink-3">${esc(notification.date)}</span></div>${notification.unread ? `<button class="btn-dark" type="button" data-notification-read="${esc(notification.id)}"><span class="t-label f11">READ</span></button>` : ""}</div>`).join("") : `<p class="t-body ink-3 social-empty">NO NOTIFICATIONS.</p>`;
  }

  function bodyHTML(body: HtmlView["body"]) {
    if (body.kind === "signin") return `<div class="social-signin-note"><span class="t-label f13 g100">ACCOUNT REQUIRED</span><p class="t-body ink-2">Create an account to keep friends, invitations, and social history across rooms.</p></div>`;
    if (body.kind === "friends") return body.emptyMessage ? `<p class="t-body ink-3 social-empty">${body.emptyMessage}</p>` : body.rows.join("");
    if (body.kind === "requests") return requestsHTML(body);
    if (body.kind === "invites") return invitesHTML(body.invites);
    if (body.kind === "recent") return recentHTML(body.rows);
    return notificationsHTML(body.notifications);
  }

  function socialSearchMarkup(view: HtmlView) {
    return `<div class="social-search-band panel noise"><form class="social-search" data-social-search-form id="social-${view.surfaceKey}-search-form"><div class="social-search-row"><label class="social-search-label" for="social-${view.surfaceKey}-search-input"><span class="t-micro g400">FIND A PLAYER</span><input class="field" id="social-${view.surfaceKey}-search-input" data-social-search-input name="username" autocomplete="off" placeholder="SEARCH USERNAME…" maxlength="16" pattern="[A-Za-z0-9_]{3,16}" value="${esc(view.searchValue)}" aria-describedby="social-${view.surfaceKey}-search-help"><span class="t-micro ink-3" id="social-${view.surfaceKey}-search-help">Unique usernames only · 3–16 characters</span></label><button class="btn-dark social-search-submit" type="submit"><span class="t-label f11">FIND</span></button></div><div class="social-search-results" data-social-search-results id="social-${view.surfaceKey}-search-results">${searchResultsHTML(view.searchResults)}</div></form></div>`;
  }

  function socialTabsMarkup(view: HtmlView) {
    return view.tabs.map(({ id, label, count, active }) => `<button class="social-tab${active ? " is-active" : ""}" type="button" aria-pressed="${active}" data-social-tab="${id}"><span class="t-label f11">${label}</span><span class="social-tab-count">${count}</span></button>`).join("");
  }

  function socialNetworkMarkup(view: HtmlView) {
    return `<div class="social-network-grid"><aside class="social-network-rail panel noise"><div class="social-rail-head"><span class="t-micro g400">NETWORK</span><span class="t-micro ink-3">${view.networkLabel}</span></div><nav class="social-rail-nav" aria-label="Social views">${socialTabsMarkup(view)}</nav></aside><section class="social-feed panel noise" tabindex="0" aria-labelledby="social-${view.surfaceKey}-feed-title"><div class="social-feed-head"><div><span class="t-micro g400">ACTIVE FEED</span><h3 class="t-section g100" id="social-${view.surfaceKey}-feed-title">${view.activeLabel}</h3></div><span class="t-micro ink-3">${view.feedSource}</span></div><div class="social-surface-body thin-scroll">${bodyHTML(view.body)}</div></section><aside class="social-context panel noise" aria-labelledby="social-${view.surfaceKey}-context-title"><div class="social-context-head"><div><span class="t-micro g400">TABLE CONTEXT</span><h3 class="t-section g100" id="social-${view.surfaceKey}-context-title">People nearby</h3></div><span class="t-micro ink-3">${view.phaseLabel}</span></div><div class="social-context-stats"><div><span class="t-micro ink-3">ROOM</span><strong class="t-label f11 g100">${esc(view.roomValue)}</strong></div><div><span class="t-micro ink-3">SEATED</span><strong class="t-label f11 green">${view.seatedValue}</strong></div></div><div class="social-context-roster">${rosterHTML(view.roster)}</div><div class="social-context-foot"><span class="t-micro g400">PRIVACY</span><span class="t-body ink-2">Only public identity and relationship actions are shown here. Cash, loans, and hidden match details stay private.</span></div></aside></div>`;
  }

  function socialHeroMarkup(view: HtmlView) {
    const shellClass = view.returnBar ? "social-page-shell is-modal" : "social-page-shell is-page";
    const closeBtn = view.returnBar ? tableReturnBarHTML(view.returnBar.closeId, view.returnBar.label) : "";
    const guestClass = view.signedIn ? "" : " is-guest";
    const guestContentState = view.signedIn ? "" : ' aria-hidden="true"';
    const gate = view.signedIn ? "" : socialGuestGateHTML(view.surfaceKey);
    return `<div class="${shellClass}">${closeBtn}<section class="social-hero panel noise"><div class="social-hero-mark"><img src="/assets/social-network.svg" alt="" width="32" height="32"></div><div class="social-hero-copy"><span class="t-micro g400">PARLOR SOCIAL · PLAYER INDEX</span><h2 class="t-section g100" id="social-${view.surfaceKey}-title">People who keep the table moving</h2><p class="t-body ink-2" id="social-${view.surfaceKey}-description">Find people by their unique username, then manage friends and room invites without leaving the parlor.</p></div><div class="social-hero-stats"><div><span class="t-micro ink-3">FRIENDS</span><strong class="t-label f20 g100">${view.friendsCount}</strong></div><div><span class="t-micro ink-3">PENDING</span><strong class="t-label f20 g300">${view.pendingCount}</strong></div><div><span class="t-micro ink-3">INBOX</span><strong class="t-label f20 green">${view.inboxCount}</strong></div></div></section>${syncStatusHTML(view.sync)}<div class="social-guest-shell${guestClass}"><div class="social-guest-content" data-social-guest-content${guestContentState}>${socialSearchMarkup(view)}${socialNetworkMarkup(view)}</div>${gate}</div></div>`;
  }

  function focusedSocialPlayerId(card: HTMLElement, active: HTMLElement | null) {
    if (!active || !card.contains?.(active)) return null;
    return active.closest?.<HTMLElement>("[data-social-player]")?.dataset.socialPlayer ?? null;
  }

  function socialRequestFocusWanted(card: HTMLElement, active: HTMLElement | null) {
    if (!active || !card.contains?.(active)) return false;
    return Boolean(active.dataset?.friendshipId || active.matches?.(".social-feed"));
  }

  function captureSocialFocus(card: HTMLElement) {
    const active = getDocument().activeElement as HTMLElement | null;
    return {
      playerId: focusedSocialPlayerId(card, active),
      requestFocus: socialRequestFocusWanted(card, active),
      friendshipId: active?.dataset?.friendshipId,
      action: active?.dataset?.socialRequest,
      cancel: active?.hasAttribute?.("data-social-request-cancel"),
    };
  }

  function focusSocialReplacement(card: HTMLElement, replacement: HTMLElement | undefined) {
    (replacement || card.querySelector<HTMLElement>(".social-feed"))?.focus({ preventScroll: true });
  }

  function matchesSocialRequestControl(button: HTMLButtonElement, focus: ReturnType<typeof captureSocialFocus>) {
    const sameControl = focus.cancel ? button.hasAttribute("data-social-request-cancel") : button.dataset.socialRequest === focus.action;
    return button.dataset.friendshipId === focus.friendshipId && sameControl && !button.disabled;
  }

  function restoreSocialFocus(card: HTMLElement, focus: ReturnType<typeof captureSocialFocus>) {
    if (focus.playerId) {
      focusSocialReplacement(card, [...card.querySelectorAll<HTMLElement>("[data-social-player]")].find(button => button.dataset.socialPlayer === focus.playerId));
    }
    if (focus.requestFocus) {
      const controls = focus.friendshipId ? [...card.querySelectorAll<HTMLButtonElement>("[data-friendship-id]")] : [];
      focusSocialReplacement(card, controls.find(button => matchesSocialRequestControl(button, focus)));
    }
  }

  const htmlRow: RowRenderer<string> = (player, action) => socialPlayerRowHTML(player, action);
  const reactRow: RowRenderer<SocialRow | null> = (player, action) => player ? { ...socialFriendRowView(player), action } : null;

  function renderSocialSurface(target = "#social-card") {
    const card = surfaceCard(target, "#social-card");
    if (!card) return;
    const focus = captureSocialFocus(card);
    const signedIn = Boolean(state.account?.account);
    // A renderer commits synchronously, so inert and focus apply to its nodes.
    if (!hasSurfaceRenderer() || !renderSurface(card, socialSurfaceView(card, reactRow))) {
      card.innerHTML = socialHeroMarkup(socialSurfaceView(card, htmlRow));
    }
    const guestContent = card.querySelector<HTMLElement>("[data-social-guest-content]");
    if (guestContent) guestContent.inert = !signedIn;
    restoreSocialFocus(card, focus);
  }

  return { renderSocialSurface, socialSnapshotHasRows };
}

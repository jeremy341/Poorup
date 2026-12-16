// The signed-in Social surface owns fetch order and the request buttons, not
// relationships: those still come from the server's Social snapshot.
export const SOCIAL_REQUEST_TIMEOUT_MS = 8_000;
export const SOCIAL_PAGE = "#social-page-content";
export const SOCIAL_CARD = "#social-card";
export type SocialSurface = typeof SOCIAL_PAGE | typeof SOCIAL_CARD;
const TABS = ["friends", "requests", "invites", "recent", "notifications"] as const;
export type SocialTab = typeof TABS[number];
export function socialTab(value?: string): SocialTab {
  return TABS.find(tab => tab === value) ?? "friends";
}

export interface SocialPlayer {
  readonly id?: string;
  readonly accountId?: string;
  readonly displayName?: string;
  readonly username?: string | null;
  readonly name?: string;
  readonly computer?: boolean;
  readonly mutualFriends?: number | null;
}

type SocialRequest = { readonly id: string | number; readonly from?: SocialPlayer; readonly to?: SocialPlayer };
type SocialInvite = { readonly id: string; readonly roomName?: string; readonly visibility?: string; readonly expiresAt?: string };
type SocialNotification = { readonly id: string; readonly title?: string; readonly body?: string; readonly readAt?: string | null; readonly createdAt?: string };

export interface SocialSnapshot {
  friends?: readonly SocialPlayer[];
  requests?: readonly SocialRequest[];
  outgoing?: readonly SocialRequest[];
  invites?: readonly SocialInvite[];
  notifications?: readonly SocialNotification[];
  recentPlayers?: readonly SocialPlayer[];
}

export interface SocialState {
  readonly account?: { readonly account?: { readonly id?: string } | null } | null;
  social: SocialSnapshot;
  socialTab: SocialTab;
  socialRequestId?: number;
  socialLoading: boolean;
  socialError: string;
  socialStale: boolean;
  socialSearchQuery: string;
  socialSearchLoading: boolean;
  socialSearchError: string;
  socialSearchResults: readonly SocialPlayer[];
  selectedPlayerRelationship: string;
}

export interface SocialReply {
  readonly success?: boolean;
  readonly error?: string;
}

export interface SocialTimers {
  setTimeout(run: () => void, ms: number): number;
  clearTimeout(timer: number | null): void;
}

type AccountState = Pick<SocialState, "account">;
interface AccountFence {
  readonly accountId?: string;
  readonly generation: number;
}

type AuthGeneration = () => number;
type FenceValidator = (token: AccountFence | undefined) => boolean;

function currentSocialFence(state: AccountState, getAuthGeneration: AuthGeneration, token: AccountFence | undefined) {
  return Boolean(token?.accountId && token.accountId === state.account?.account?.id && token.generation === getAuthGeneration());
}

function beginSocialFriendRequest(state: AccountState, pending: Map<string, AccountFence>, id: string | number | undefined, token: () => AccountFence, isCurrent: FenceValidator) {
  if (!id || !state.account?.account || isCurrent(pending.get(String(id)))) return null;
  const request = token();
  pending.set(String(id), request);
  return request;
}

function finishSocialFriendRequest(pending: Map<string, AccountFence>, id: string | number | undefined, token: AccountFence, isCurrent: FenceValidator) {
  if (pending.get(String(id)) !== token) return false;
  pending.delete(String(id));
  return isCurrent(token);
}

export function createSocialIdentity(state: AccountState, getAuthGeneration: () => number) {
  const pendingFriendRequests = new Map<string, AccountFence>();
  const socialAuthToken = (): AccountFence => ({ accountId: state.account?.account?.id, generation: getAuthGeneration() });
  const socialAuthCurrent: FenceValidator = token => currentSocialFence(state, getAuthGeneration, token);
  const friendRequestPending = (id: string | number | undefined) => socialAuthCurrent(pendingFriendRequests.get(String(id)));
  const beginFriendRequestAction = (id: string | number | undefined) => beginSocialFriendRequest(state, pendingFriendRequests, id, socialAuthToken, socialAuthCurrent);
  const finishFriendRequestAction = (id: string | number | undefined, token: AccountFence) => finishSocialFriendRequest(pendingFriendRequests, id, token, socialAuthCurrent);
  return { socialAuthToken, socialAuthCurrent, friendRequestPending, beginFriendRequestAction, finishFriendRequestAction };
}

export type SocialIdentity = ReturnType<typeof createSocialIdentity>;
export type SocialRefresh = (target: SocialSurface, options?: { preserveFocus?: boolean }) => void;
export type SocialDraw = (target: SocialSurface) => void;

interface SnapshotReply extends SocialReply {
  readonly social?: SocialSnapshot;
}
interface SocialSnapshotHost extends SocialTimers, Pick<SocialIdentity, "socialAuthToken" | "socialAuthCurrent"> {
  readonly state: SocialState;
  emitServer(event: "get-social-data", payload: Record<string, never>, ack: (response: SnapshotReply | undefined) => void): void;
  renderSocialSurface: SocialDraw;
  focusSocialPage(): void;
  socialSnapshotHasRows(): boolean;
}

function settleSocialRequest({
  requestId, latestRequest, session, response, host, state, renderSocialSurface, target, preserveFocus, timer, resetTimer,
}: {
  readonly requestId: number;
  readonly latestRequest: number;
  readonly session: AccountFence;
  readonly response: SnapshotReply | undefined;
  readonly host: SocialSnapshotHost;
  readonly state: SocialState;
  readonly renderSocialSurface: SocialDraw;
  readonly target: SocialSurface;
  readonly preserveFocus: boolean;
  readonly timer: number | null;
  readonly resetTimer: () => void;
}) {
  if (requestId !== latestRequest || !host.socialAuthCurrent(session)) return;
  host.clearTimeout(timer);
  resetTimer();
  state.socialLoading = false;
  if (response?.success && response.social) {
    state.social = response.social;
    state.socialError = "";
    state.socialStale = false;
    renderSocialSurface(target);
    if (target === SOCIAL_PAGE && !preserveFocus) host.focusSocialPage();
    return;
  }
  state.socialError = response?.error || "Social data is temporarily unavailable. Try again.";
  state.socialStale = host.socialSnapshotHasRows();
  renderSocialSurface(target);
}

export function createSocialSnapshot(host: SocialSnapshotHost) {
  const { state, renderSocialSurface } = host;
  let latestRequest = 0;
  let timer: number | null = null;

  const requestSocialData: SocialRefresh = (target, { preserveFocus = false } = {}) => {
    if (!state.account?.account) {
      state.socialLoading = false;
      state.socialError = "";
      renderSocialSurface(target);
      return;
    }
    const requestId = ++latestRequest;
    state.socialRequestId = requestId;
    const session = host.socialAuthToken();
    state.socialLoading = true;
    state.socialError = "";
    state.socialStale = host.socialSnapshotHasRows();
    host.clearTimeout(timer);
    renderSocialSurface(target);

    const settle = (response: SnapshotReply | undefined) => settleSocialRequest({
      requestId, latestRequest, session, response, host, state, renderSocialSurface, target, preserveFocus, timer, resetTimer: () => { timer = null; },
    });
    timer = host.setTimeout(() => settle({ success: false, error: "Social sync timed out. Try again." }), SOCIAL_REQUEST_TIMEOUT_MS);
    host.emitServer("get-social-data", {}, settle);
  };

  return { requestSocialData };
}

interface SocialPageHost {
  readonly state: Pick<SocialState, "socialTab">;
  showView(view: "social"): void;
  renderSocialSurface: SocialDraw;
  focusSocialPage(): void;
  requestSocialData: SocialRefresh;
}

export function createSocialPage(host: SocialPageHost) {
  return (tab?: string) => {
    host.state.socialTab = socialTab(tab);
    host.showView("social");
    host.renderSocialSurface(SOCIAL_PAGE);
    host.focusSocialPage();
    host.requestSocialData(SOCIAL_PAGE);
  };
}

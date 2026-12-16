// The signed-in Social surface owns fetch order and the request buttons, not
// relationships: those still come from the server's Social snapshot.
export const SOCIAL_REQUEST_TIMEOUT_MS = 8_000;
export const SOCIAL_PAGE = "#social-page-content";
export const SOCIAL_CARD = "#social-card";
const TABS = ["friends", "requests", "invites", "recent", "notifications"];
export function socialTab(value) {
    return TABS.find(tab => tab === value) ?? "friends";
}
function currentSocialFence(state, getAuthGeneration, token) {
    return Boolean(token?.accountId && token.accountId === state.account?.account?.id && token.generation === getAuthGeneration());
}
function beginSocialFriendRequest(state, pending, id, token, isCurrent) {
    if (!id || !state.account?.account || isCurrent(pending.get(String(id))))
        return null;
    const request = token();
    pending.set(String(id), request);
    return request;
}
function finishSocialFriendRequest(pending, id, token, isCurrent) {
    if (pending.get(String(id)) !== token)
        return false;
    pending.delete(String(id));
    return isCurrent(token);
}
export function createSocialIdentity(state, getAuthGeneration) {
    const pendingFriendRequests = new Map();
    const socialAuthToken = () => ({ accountId: state.account?.account?.id, generation: getAuthGeneration() });
    const socialAuthCurrent = token => currentSocialFence(state, getAuthGeneration, token);
    const friendRequestPending = (id) => socialAuthCurrent(pendingFriendRequests.get(String(id)));
    const beginFriendRequestAction = (id) => beginSocialFriendRequest(state, pendingFriendRequests, id, socialAuthToken, socialAuthCurrent);
    const finishFriendRequestAction = (id, token) => finishSocialFriendRequest(pendingFriendRequests, id, token, socialAuthCurrent);
    return { socialAuthToken, socialAuthCurrent, friendRequestPending, beginFriendRequestAction, finishFriendRequestAction };
}
function settleSocialRequest({ requestId, latestRequest, session, response, host, state, renderSocialSurface, target, preserveFocus, timer, resetTimer, }) {
    if (requestId !== latestRequest || !host.socialAuthCurrent(session))
        return;
    host.clearTimeout(timer);
    resetTimer();
    state.socialLoading = false;
    if (response?.success && response.social) {
        state.social = response.social;
        state.socialError = "";
        state.socialStale = false;
        renderSocialSurface(target);
        if (target === SOCIAL_PAGE && !preserveFocus)
            host.focusSocialPage();
        return;
    }
    state.socialError = response?.error || "Social data is temporarily unavailable. Try again.";
    state.socialStale = host.socialSnapshotHasRows();
    renderSocialSurface(target);
}
export function createSocialSnapshot(host) {
    const { state, renderSocialSurface } = host;
    let latestRequest = 0;
    let timer = null;
    const requestSocialData = (target, { preserveFocus = false } = {}) => {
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
        const settle = (response) => settleSocialRequest({
            requestId, latestRequest, session, response, host, state, renderSocialSurface, target, preserveFocus, timer, resetTimer: () => { timer = null; },
        });
        timer = host.setTimeout(() => settle({ success: false, error: "Social sync timed out. Try again." }), SOCIAL_REQUEST_TIMEOUT_MS);
        host.emitServer("get-social-data", {}, settle);
    };
    return { requestSocialData };
}
export function createSocialPage(host) {
    return (tab) => {
        host.state.socialTab = socialTab(tab);
        host.showView("social");
        host.renderSocialSurface(SOCIAL_PAGE);
        host.focusSocialPage();
        host.requestSocialData(SOCIAL_PAGE);
    };
}

// The signed-in Social surface owns fetch order and the request buttons, not
// relationships: those still come from the server's Social snapshot.
export const SOCIAL_REQUEST_TIMEOUT_MS = 8_000;
export const SOCIAL_PAGE = "#social-page-content";
export const SOCIAL_CARD = "#social-card";
const TABS = ["friends", "requests", "invites", "recent", "notifications"];
export function socialTab(value) {
    return TABS.find(tab => tab === value) ?? "friends";
}
export function createSocialIdentity(state, getAuthGeneration) {
    const pendingFriendRequests = new Map();
    function socialAuthToken() {
        return { accountId: state.account?.account?.id, generation: getAuthGeneration() };
    }
    function socialAuthCurrent(token) {
        return !!token?.accountId && token.accountId === state.account?.account?.id && token.generation === getAuthGeneration();
    }
    function friendRequestPending(id) {
        return socialAuthCurrent(pendingFriendRequests.get(String(id)));
    }
    function beginFriendRequestAction(id) {
        if (!id || !state.account?.account || friendRequestPending(id))
            return null;
        const token = socialAuthToken();
        pendingFriendRequests.set(String(id), token);
        return token;
    }
    function finishFriendRequestAction(id, token) {
        if (pendingFriendRequests.get(String(id)) !== token)
            return false;
        pendingFriendRequests.delete(String(id));
        return socialAuthCurrent(token);
    }
    return { socialAuthToken, socialAuthCurrent, friendRequestPending, beginFriendRequestAction, finishFriendRequestAction };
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
        function settle(response) {
            if (requestId !== latestRequest || !host.socialAuthCurrent(session))
                return;
            host.clearTimeout(timer);
            timer = null;
            state.socialLoading = false;
            if (response?.success && response.social) {
                state.social = response.social;
                state.socialError = "";
                state.socialStale = false;
                renderSocialSurface(target);
                if (target === SOCIAL_PAGE && !preserveFocus)
                    host.focusSocialPage();
            }
            else {
                state.socialError = response?.error || "Social data is temporarily unavailable. Try again.";
                state.socialStale = host.socialSnapshotHasRows();
                renderSocialSurface(target);
            }
        }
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

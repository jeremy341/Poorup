// SOCIAL RUNTIME: shared host hooks, auth-generation checks, request timers and
// friend-action locks used by the social, rankings and player surface modules.
import { state } from "./clientState.js";
import { getAccountAuthGeneration } from "./clientAccountIdentity.js";

import { createSocialIdentity } from "./typed-client/desktop/socialState.js";
export { SOCIAL_REQUEST_TIMEOUT_MS } from "./typed-client/desktop/socialState.js";

let host = { emitServer: () => {}, showView: () => {} };
let leaderboardRequestTimer = null;

export function configureSocialSurfaces(hooks) {
  host = { ...host, ...hooks };
}

export const socialHost = () => host;
export const getLeaderboardRequestTimer = () => leaderboardRequestTimer;
export const setLeaderboardRequestTimer = timer => { leaderboardRequestTimer = timer; };

export const {
  socialAuthToken, socialAuthCurrent, beginFriendRequestAction, friendRequestPending, finishFriendRequestAction,
} = createSocialIdentity(state, getAccountAuthGeneration);

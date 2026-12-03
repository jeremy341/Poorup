// Generated from client-entry/clientChatView.ts. Run npm run build:typed-clients.
import { hasClientRenderer, renderClientSlot } from "./clientRenderer.js";
import { createChatFeedProjection } from "./typed-client/gameplay/tableCommunication.js";
export { createChatFeedProjection, getChatRenderPlan, hasUnrenderedMessages } from "./typed-client/gameplay/tableCommunication.js";
const feedProjections = new WeakMap();
export function renderChatFeed(body, recent, tailIndex) {
    if (!body || !hasClientRenderer('chatFeed'))
        return false;
    let project = feedProjections.get(body);
    if (!project) {
        project = createChatFeedProjection();
        feedProjections.set(body, project);
    }
    return renderClientSlot('chatFeed', body, project(recent, tailIndex));
}

// Generated from client-entry/clientVoteKickUi.ts. Run npm run build:typed-clients.
// Existing live table entry. The shared controller owns both renderer modes.
import { hasClientRenderer, renderClientSlot } from "./clientRenderer.js";
import { createRoomVoteController } from "./typed-client/gameplay/roomVote.js";
const renderVoteSlot = renderClientSlot;
export function createVoteKickUi(options) {
    return createRoomVoteController({
        hasRenderer: () => hasClientRenderer("roomVote"),
        render: (node, model) => renderVoteSlot("roomVote", node, model),
    }, options);
}

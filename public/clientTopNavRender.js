// Generated from client-entry/clientTopNavRender.ts. Run npm run build:typed-clients.
// Browser composition for room identity, connection and turn labels.
import { renderClientSlot } from "./clientRenderer.js";
import { setText } from "./clientDom.js";
import { state } from "./clientState.js";
import { createTopNav } from "./typed-client/desktop/topNav.js";
export { CONNECTION_COPY } from "./typed-client/desktop/topNav.js";
export const { renderConnectionStatus, renderTopNav, turnTagText } = createTopNav({
    getDocument: () => document,
    getState: () => state,
    setText,
    renderRoomHeader: (node, model) => renderClientSlot('gameRoomHeader', node, model),
    renderTurnLabel: (node, model) => renderClientSlot('gameTurnLabel', node, model),
});

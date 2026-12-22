// Generated from client-entry/clientPlayerView.ts. Run npm run build:typed-clients.
// Browser composition for both checked Player Card renderers.
import { $, esc } from "./clientDom.js";
import { avatarFaceView, avatarHTML } from "./clientSprites.js";
import { hasClientRenderer, renderClientSlot } from "./clientRenderer.js";
import { state } from "./clientState.js";
import { formatHistoryDate } from "./clientHistoryFormat.js";
import { closeButtonHTML } from "./clientCloseButton.js";
import { createPlayerView } from "./typed-client/desktop/playerView.js";
export const { publicPlayerAck, renderPlayerSurface, playerHistoryHTML } = createPlayerView({
    state,
    findCard: () => $("#player-card"),
    escape: esc,
    // The seat also carries the optional sprite fields outside the card projection.
    avatarHTML: avatarHTML,
    avatarFaceView: avatarFaceView,
    hasCardRenderer: () => hasClientRenderer("playerCard"),
    renderCard: (card, model) => renderClientSlot("playerCard", card, model),
    formatHistoryDate,
    closeButtonHTML,
});

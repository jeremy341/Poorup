// Generated from client-entry/clientGlobalEventRender.ts. Run npm run build:typed-clients.
// Existing event HUD entry for both renderers.
import { esc } from "./clientDom.js";
import { formatMoney } from "./clientMoney.js";
import { hasClientRenderer, renderClientSlot } from "./clientRenderer.js";
import { state } from "./clientState.js";
import { spriteHTML } from "./clientSprites.js";
import { createGlobalEventController } from "./typed-client/gameplay/globalEvent.js";
const renderEventSlot = renderClientSlot;
export { observeGlobalEventAnnouncement } from "./typed-client/gameplay/globalEvent.js";
export const { renderGlobalEvent } = createGlobalEventController({
    document: () => globalThis.document,
    window: () => globalThis.window,
    // Live ingress owns this projection. Keep the singleton and its local
    // announcement/compact state, narrowing only the installed event wire view.
    state: state,
    formatMoney,
    escapeText: esc,
    spriteHTML,
    hasEventBanner: () => hasClientRenderer("eventBanner"),
    renderEventRibbon: (node, model) => renderEventSlot("eventRibbon", node, model),
    renderEventBanner: (node, model) => renderEventSlot("eventBanner", node, model),
});

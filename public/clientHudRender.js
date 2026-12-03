// Generated from client-entry/clientHudRender.ts. Run npm run build:typed-clients.
// Stable entry for the plain client and the React slot-backed HUD.
import { hasClientRenderer, renderClientSlot } from "./clientRenderer.js";
import { hydrateSprites } from "./clientSprites.js";
import { REDUCED_MOTION, setHtml, setText } from "./clientDom.js";
import { state } from "./clientState.js";
import { createHudRenderer } from "./typed-client/gameplay/hud.js";
// Constrain each model to its actual registered slot, without replacing the registry.
const renderHudSlot = renderClientSlot;
export const { configureHudSound, configureHudControls, dismissTurnCoach, renderHud } = createHudRenderer({
    document,
    window,
    state,
    storage: () => localStorage,
    reducedMotion: () => REDUCED_MOTION,
    hasReactActions: () => hasClientRenderer("hudActions"),
    renderDice: (node, model) => renderHudSlot("hudDice", node, model),
    renderActions: (node, model) => renderHudSlot("hudActions", node, model),
    hydrateSprites,
    setHtml,
    setText,
});

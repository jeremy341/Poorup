// Generated from client-entry/clientRulesView.ts. Run npm run build:typed-clients.
// Browser composition for both checked Rules renderers.
import { $, esc } from "./clientDom.js";
import { hydrateSprites } from "./clientSprites.js";
import { state } from "./clientState.js";
import { RULES_SECTIONS } from "./rulesSections.js";
import { hasClientRenderer, renderClientSlot } from "./clientRenderer.js";
import { createRulesView } from "./typed-client/desktop/rulesView.js";
export const { rulesSectionById, renderRulesSurface } = createRulesView({
    state,
    sections: RULES_SECTIONS,
    // The reader targets an HTML mount; keep the existing DOM lookup.
    findRoot: $,
    findAnchor: id => document.getElementById(id),
    escape: esc,
    getLocation: () => globalThis.location,
    nextFrame: callback => requestAnimationFrame(callback),
    hasRulesBook: () => hasClientRenderer("rulesBook"),
    renderRulesBook: (root, model) => renderClientSlot("rulesBook", root, model),
    hydrateSprites,
});

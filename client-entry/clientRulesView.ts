// Browser composition for both checked Rules renderers.
import { $, esc } from "./clientDom.js";
import { hydrateSprites } from "../client-ts/clientSprites.js";
import { state } from "./clientState.js";
import { RULES_SECTIONS } from "../client-ts/rulesSections.js";
import { hasClientRenderer, renderClientSlot } from "../client-ts/clientRenderer.js";
import { createRulesView } from "../client-v2/src/desktop/rulesView.js";

export const { rulesSectionById, renderRulesSurface } = createRulesView({
  state,
  sections: RULES_SECTIONS,
  // The reader targets an HTML mount; keep the existing DOM lookup.
  findRoot: $ as Parameters<typeof createRulesView>[0]["findRoot"],
  findAnchor: id => document.getElementById(id),
  escape: esc,
  getLocation: () => globalThis.location,
  nextFrame: callback => requestAnimationFrame(callback),
  hasRulesBook: () => hasClientRenderer("rulesBook"),
  renderRulesBook: (root, model) => renderClientSlot("rulesBook", root, model),
  hydrateSprites,
});

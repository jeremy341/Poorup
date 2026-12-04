// Stable entry for the plain client and the React slot-backed HUD.
import { hasClientRenderer, renderClientSlot } from "../public/clientRenderer.js";
import { hydrateSprites } from "../client-ts/clientSprites.js";
import { REDUCED_MOTION, setHtml, setText } from "./clientDom.js";
import { state } from "./clientState.js";
import { createHudRenderer } from "../client-v2/src/gameplay/hud.js";
import type { SlotViews } from "../client-v2/src/contracts.js";

type HudSlot = keyof Pick<SlotViews, "hudDice" | "hudActions">;
// Constrain each model to its actual registered slot, without replacing the registry.
const renderHudSlot: <Slot extends HudSlot>(slot: Slot, node: Element | null, model: SlotViews[Slot]) => boolean = renderClientSlot;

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

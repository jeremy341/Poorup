// Existing event HUD entry for both renderers.
import { esc } from "./clientDom.js";
import { formatMoney } from "../public/clientMoney.js";
import { hasClientRenderer, renderClientSlot } from "../public/clientRenderer.js";
import { state } from "./clientState.js";
import { spriteHTML } from "../client-ts/clientSprites.js";
import { createGlobalEventController } from "../client-v2/src/gameplay/globalEvent.js";
import type { SlotViews } from "../client-v2/src/contracts.js";

type EventEnvironment = Parameters<typeof createGlobalEventController>[0];
type EventSlot = keyof Pick<SlotViews, "eventBanner" | "eventRibbon">;
const renderEventSlot: <Slot extends EventSlot>(slot: Slot, node: HTMLElement, model: SlotViews[Slot]) => boolean = renderClientSlot;

export { observeGlobalEventAnnouncement } from "../client-v2/src/gameplay/globalEvent.js";
export const { renderGlobalEvent } = createGlobalEventController({
  document: () => globalThis.document,
  window: () => globalThis.window,
  // Live ingress owns this projection. Keep the singleton and its local
  // announcement/compact state, narrowing only the installed event wire view.
  state: state as typeof state & Pick<EventEnvironment["state"], "globalEvent">,
  formatMoney,
  escapeText: esc,
  spriteHTML,
  hasEventBanner: () => hasClientRenderer("eventBanner"),
  renderEventRibbon: (node, model) => renderEventSlot("eventRibbon", node, model),
  renderEventBanner: (node, model) => renderEventSlot("eventBanner", node, model),
});

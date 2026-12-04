// Renderer registry only: no room data, network, or game rules. Both entries
// use the same canonical client state and Socket.IO adapter.
type RendererRegistry = Readonly<Record<PropertyKey, unknown>>;
type SlotRenderer = (target: Element, model: unknown) => unknown;

let clientRenderers: RendererRegistry = Object.freeze({});
let rendererInstalled = false;

export function installClientRenderers(renderers: object | null | undefined) {
  if (!renderers || rendererInstalled) throw new Error("Client renderer may be registered only once");
  clientRenderers = Object.freeze({ ...renderers });
  rendererInstalled = true;
}

export function hasClientRenderer(slot: PropertyKey) {
  return Object.hasOwn(clientRenderers, slot) && typeof clientRenderers[slot] === "function";
}

export function renderClientSlot(slot: PropertyKey, target: Element | null | undefined, model: unknown) {
  if (!target || !hasClientRenderer(slot)) return false;
  // The slot was checked above. Call it as a registry member so the receiver,
  // synchronous rendering, and return precedence stay the same.
  (clientRenderers[slot] as SlotRenderer)(target, model);
  return true;
}

// Renderer registry only: no room data, network, or game rules. Both entries
// use the same canonical client state and Socket.IO adapter.
let clientRenderers = Object.freeze({});
let rendererInstalled = false;

export function installClientRenderers(renderers) {
  if (!renderers || rendererInstalled) throw new Error("Client renderer may be registered only once");
  clientRenderers = Object.freeze({ ...renderers });
  rendererInstalled = true;
}

export function hasClientRenderer(slot) {
  return Object.hasOwn(clientRenderers, slot) && typeof clientRenderers[slot] === "function";
}

export function renderClientSlot(slot, target, model) {
  if (!target || !hasClientRenderer(slot)) return false;
  clientRenderers[slot](target, model);
  return true;
}

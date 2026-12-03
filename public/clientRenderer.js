// Generated from client-ts/clientRenderer.ts. Do not edit directly.
let clientRenderers = Object.freeze({});
let rendererInstalled = false;
export function installClientRenderers(renderers) {
    if (!renderers || rendererInstalled)
        throw new Error("Client renderer may be registered only once");
    clientRenderers = Object.freeze({ ...renderers });
    rendererInstalled = true;
}
export function hasClientRenderer(slot) {
    return Object.hasOwn(clientRenderers, slot) && typeof clientRenderers[slot] === "function";
}
export function renderClientSlot(slot, target, model) {
    if (!target || !hasClientRenderer(slot))
        return false;
    // The slot was checked above. Call it as a registry member so the receiver,
    // synchronous rendering, and return precedence stay the same.
    clientRenderers[slot](target, model);
    return true;
}

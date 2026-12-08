// Generated from client-ts/clientTileInteraction.ts. Run npm run build:shared-browser.
/** Corner spaces are display-only; board actions live on the game controls. */
export function tileSupportsInspection(tile) {
    return !String(tile?.kind || "").startsWith("corner-");
}

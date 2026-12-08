/** Corner spaces are display-only; board actions live on the game controls. */
export function tileSupportsInspection(tile?: { readonly kind?: unknown } | null) {
  return !String(tile?.kind || "").startsWith("corner-");
}

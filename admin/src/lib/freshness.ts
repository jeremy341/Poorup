// A reading is stale when the last successful read is older than the allowed age. Pages pass twice their poll
// interval, so one missed poll is tolerated and a longer gap is shown as "Stale" in amber, never as healthy.
export function isOlderThan(iso: string | null | undefined, maxAgeMs: number, nowMs = Date.now()): boolean {
  if (!iso) return false;
  const at = Date.parse(iso);
  return Number.isFinite(at) && nowMs - at > maxAgeMs;
}

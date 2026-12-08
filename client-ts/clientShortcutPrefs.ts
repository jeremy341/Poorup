// Remove the retired preference without restoring any shortcut action.
export function retireShortcutPreference() {
  try {
    globalThis.localStorage?.removeItem("poorup.shortcuts.v1");
  } catch {
    // Storage may be unavailable.
  }
}

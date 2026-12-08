// Remove the retired preference without restoring any shortcut action.
// Generated from client-ts/clientShortcutPrefs.ts. Do not edit directly.
export function retireShortcutPreference() {
    try {
        globalThis.localStorage?.removeItem("poorup.shortcuts.v1");
    }
    catch {
        // Storage may be unavailable.
    }
}

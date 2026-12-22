// The browser modules under test read window, document, timers and storage from
// the global object. Tests install partial stand-ins there, which the DOM types
// reject on globalThis itself, so they assign through this untyped-value view of
// the same object.
export const testGlobals = globalThis as unknown as Record<string, unknown>;

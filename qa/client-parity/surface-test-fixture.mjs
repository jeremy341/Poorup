export function installSurfaceTestGlobals({ document, requestAnimationFrame }) {
  globalThis.document = document;
  globalThis.window = { matchMedia: () => ({ matches: false }), addEventListener() {} };
  globalThis.localStorage = { getItem: () => null, setItem() {} };
  globalThis.requestAnimationFrame = requestAnimationFrame;
}

// Generated from client-entry/clientHomeAmbient.ts. Run npm run build:typed-clients.
// Browser wiring for the Home clock.
import { createHomeAmbient } from "./typed-client/desktop/ambient.js";
export const { renderHomeLocalTime, startHomeClock, stopHomeClock } = createHomeAmbient({
    getDocument: () => document,
    setInterval: (run, delay) => window.setInterval(run, delay),
    clearInterval: timer => window.clearInterval(timer),
});

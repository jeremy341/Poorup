// Generated from client-entry/clientHomeAmbient.ts. Run npm run build:typed-clients.
// Browser wiring for the existing home clock and gated ambient effects.
import { REDUCED_MOTION } from "./clientDom.js";
import { state } from "./clientState.js";
import { PARLOR_PATROL_ENABLED } from "./clientParlorPatrolFlag.js";
import { createHomeAmbient } from "./typed-client/desktop/ambient.js";
export const { renderPatrolHud, renderHomeLocalTime, startHomeClock, stopHomeClock, playPatrolHitSound, stopHomeHelicopter, scheduleHomeHelicopter, hitHomeHelicopter, } = createHomeAmbient({
    getDocument: () => document,
    getStorage: () => localStorage,
    getState: () => state,
    isReducedMotion: () => REDUCED_MOTION,
    enabled: PARLOR_PATROL_ENABLED,
    setTimeout: (run, delay) => window.setTimeout(run, delay),
    clearTimeout: timer => window.clearTimeout(timer),
    setInterval: (run, delay) => window.setInterval(run, delay),
    clearInterval: timer => window.clearInterval(timer),
});

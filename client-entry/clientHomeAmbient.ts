// Browser wiring for the Home clock.
import { createHomeAmbient } from "../client-v2/src/desktop/ambient.js";

export const { renderHomeLocalTime, startHomeClock, stopHomeClock } = createHomeAmbient({
  getDocument: () => document,
  setInterval: (run, delay) => window.setInterval(run, delay),
  clearInterval: timer => window.clearInterval(timer),
});

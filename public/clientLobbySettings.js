// Compatibility binding: the checked lobby settings controller owns validation and bounds.
import { state } from "./clientState.js";
import { stepperLimitsFor, clampLobbyBots } from "./typed-client/desktop/lobbySettings.js";

export { normalizeSettingValue, isSettingField, isStepperEnabled } from "./typed-client/desktop/lobbySettings.js";
export const stepperLimits = key => stepperLimitsFor(state.settings, key);
export const clampBotsToSeats = () => clampLobbyBots(state.settings);

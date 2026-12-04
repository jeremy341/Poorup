// Declare the stable browser URL for Node without compiling outside server/typed-src.
export const DICE_ROLL_MS: number;
export const DICE_SHAKE_CYCLE_MS: number;
export const HUMAN_MOVEMENT_STEP_MS: number;
export const BOT_MOVEMENT_STEP_MS: number;
export const LANDING_DELAY_MS: number;
export const ROLL_LEAD_MS: number;
export function walkStepDurationsMs(count: number, baseStepMs: number): number[];
export function walkDurationMs(count: number, baseStepMs: number): number;
export function presentationRemainingMs(game: unknown, now?: number): number;

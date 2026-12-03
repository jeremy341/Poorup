// Stable browser module URL for the board and its tests. The presentation
// timing rule is shared with the server; only the interpolation is client-owned.
import { HUMAN_MOVEMENT_STEP_MS, walkStepDurationsMs } from "./gamePresentationTiming.js";
import { createBoardMotion } from "./typed-client/gameplay/boardMotion.js";

export const PIECE_WALK_STEP_MS = HUMAN_MOVEMENT_STEP_MS;
export const createWalkTimeline = createBoardMotion(PIECE_WALK_STEP_MS, walkStepDurationsMs);

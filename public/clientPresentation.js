// Both clients share the TypeScript queue and the server's timing constants.
import { DICE_ROLL_MS } from './gamePresentationTiming.js';
import { createTimedPresentation } from './typed-client/gameplay/presentation.js';

export function createPresentationQueue(hooks) {
  return createTimedPresentation(DICE_ROLL_MS, hooks);
}

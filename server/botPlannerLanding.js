// Stable landing forecast entry; use the existing board and rent collaborators.
import { calculateRentFromFacts, rentFactsFromSnapshot } from './botRentForecast.js';
import { DICE_PAIRS, DICE_TOTALS, ALLOWED_ROLLOUT_BUDGETS, boardSignature, expectedCardDelta, landingRent, passStartValue, tileOwner } from './botPlannerBoard.js';
import { createBotPlannerLanding } from './typed/botPlannerLanding.js';

export const { expectedLandingValue, liveOpponents, expectedOpponentRent } = createBotPlannerLanding({
  calculateRentFromFacts, rentFactsFromSnapshot, DICE_PAIRS, DICE_TOTALS, ALLOWED_ROLLOUT_BUDGETS,
  boardSignature, expectedCardDelta, landingRent, passStartValue, tileOwner,
});

// Bounded, side-effect-free future evaluation for bot candidates. The planner consumes the provider-safe
// strategic snapshot and never receives or mutates a live GameState. A small deterministic horizon beats an unbounded
// tree in a real-time table.
import { MARKET_FEE_RATE } from './marketLogic.js';
import { PROPERTY_HOUSE_COST_BY_GROUP } from './gameData.js';
import { forecastMarketOrder } from './botMarketForecast.js';
import {
  applyCoverShort,
  applyOpenMargin,
  applyOpenShort,
  applyReduceMargin,
  applySettleShortDefault,
  leveragedHoldingCost,
  leveragedNetWorth
} from './botMarketPositions.js';
import { bestGainGroup, dynamicReserve } from './botDevelopmentForecast.js';
import { trafficPercent } from './botTradeValuation.js';
import { ALLOWED_ROLLOUT_BUDGETS, boardSignature, landingRent, tileFor } from './botPlannerBoard.js';
import { expectedLandingValue, liveOpponents } from './botPlannerLanding.js';
import { createBotPlannerMutators, marketQuote } from './typed/botPlannerMutators.js';
import { createBotPlannerScoring } from './typed/botPlannerScoring.js';

export { NO_AI_POLICY_VERSION, INVESTMENT_ROUNDS_BY_DIFFICULTY, INVESTMENT_ROUNDS } from './typed/botPlannerScoring.js';

const { applyCandidate } = createBotPlannerMutators({
  MARKET_FEE_RATE, tileFor, applyOpenMargin, applyReduceMargin, applyOpenShort, applyCoverShort, applySettleShortDefault,
});

export const {
  normalizeRolloutBudget, currentReserve, estimatedNetWorth, planningHorizon, investmentRounds,
  evaluateCandidate, rankCandidates,
} = createBotPlannerScoring({
  PROPERTY_HOUSE_COST_BY_GROUP, forecastMarketOrder, leveragedHoldingCost, leveragedNetWorth,
  bestGainGroup, dynamicReserve, trafficPercent, ALLOWED_ROLLOUT_BUDGETS,
  boardSignature, landingRent, tileFor, expectedLandingValue, liveOpponents, marketQuote, applyCandidate,
});

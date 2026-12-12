import type { createBotPlannerScoring } from './typed-src/botPlannerScoring.js';
export { INVESTMENT_ROUNDS, INVESTMENT_ROUNDS_BY_DIFFICULTY, NO_AI_POLICY_VERSION } from './typed-src/botPlannerScoring.js';

type Planner = ReturnType<typeof createBotPlannerScoring>;
export const normalizeRolloutBudget: Planner['normalizeRolloutBudget'];
export const currentReserve: Planner['currentReserve'];
export const estimatedNetWorth: Planner['estimatedNetWorth'];
export const planningHorizon: Planner['planningHorizon'];
export const investmentRounds: Planner['investmentRounds'];
export const evaluateCandidate: Planner['evaluateCandidate'];
export const rankCandidates: Planner['rankCandidates'];

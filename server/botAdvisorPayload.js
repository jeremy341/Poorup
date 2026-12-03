// Builds the privacy-scrubbed, allowlisted context snapshot and candidate list that is sent to the AI provider.
import { normalizeRolloutBudget, planningHorizon, rankCandidates } from './botFuturePlanner.js';
import { BOT_CONTEXT_VERSION } from './botStrategicContext.js';
import { DIFFICULTY_CONFIG, normalizeDifficulty } from './botAdvisorDifficulty.js';
import { createBotAdvisorPayload } from './typed/botAdvisorPayload.js';

export const { plannerEvaluations, nothingBeatsPassing, serializeAdvisorContext } = createBotAdvisorPayload({
  BOT_CONTEXT_VERSION, DIFFICULTY_CONFIG, normalizeDifficulty, rankCandidates, planningHorizon, normalizeRolloutBudget,
});

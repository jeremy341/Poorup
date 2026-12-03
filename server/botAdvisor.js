// Bot decision providers: the deterministic house brain is always available. The AI advisor only ranks
// an already-legal candidate list and never writes to GameState directly. Provider failures, quota
// exhaustion, malformed output and timeouts fall back to the deterministic path immediately.
import { NO_AI_POLICY_VERSION, normalizeRolloutBudget, planningHorizon } from './botFuturePlanner.js';
import { deriveProviderEndpoint, detectProtocolFromUrl, environmentProviderProfile, extractProviderText } from './aiProviderConfig.js';
import { DIFFICULTY_CONFIG, normalizeBrain, normalizeDifficulty } from './botAdvisorDifficulty.js';
import { actionKindFromId } from './botAdvisorShortlist.js';
import { nothingBeatsPassing, plannerEvaluations, serializeAdvisorContext } from './botAdvisorPayload.js';
import { createBotAdvisorRuntime } from './typed/botAdvisorRuntime.js';
import { createBotAdvisorTransport, refuseUnguardedFetch } from './typed/botAdvisorRequest.js';

export { BOT_ADVISOR_PROMPT_VERSION } from './typed/botAdvisorRuntime.js';
export { shortlistAdvisorCandidates } from './botAdvisorShortlist.js';

const transport = createBotAdvisorTransport({ deriveProviderEndpoint, detectProtocolFromUrl, serializeAdvisorContext });

export const { AiAdvisor, DeterministicAdvisor, createBotAdvisor } = createBotAdvisorRuntime({
  NO_AI_POLICY_VERSION, DIFFICULTY_CONFIG, normalizeBrain, normalizeDifficulty, normalizeRolloutBudget, planningHorizon,
  plannerEvaluations, nothingBeatsPassing, actionKindFromId, extractProviderText, environmentProviderProfile,
  refuseUnguardedFetch, transport,
});

export const DeepSeekAdvisor = AiAdvisor;

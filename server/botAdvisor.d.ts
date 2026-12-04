import type { createBotAdvisorRuntime } from './typed-src/botAdvisorRuntime.js';

type Runtime = ReturnType<typeof createBotAdvisorRuntime>;

export { BOT_ADVISOR_PROMPT_VERSION } from './typed-src/botAdvisorRuntime.js';
export const AiAdvisor: Runtime['AiAdvisor'];
export const DeepSeekAdvisor: Runtime['AiAdvisor'];
export const DeterministicAdvisor: Runtime['DeterministicAdvisor'];
export const createBotAdvisor: Runtime['createBotAdvisor'];
export { shortlistAdvisorCandidates } from './botAdvisorShortlist.js';

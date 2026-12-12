import type { createAdvisorChoices } from './typed-src/advisorChoices.js';
import type { createAdvisorRequests } from './typed-src/advisorRequests.js';

type Choices = ReturnType<typeof createAdvisorChoices>;
type Requests = ReturnType<typeof createAdvisorRequests>;

export const PHASE_EXECUTORS: Choices['PHASE_EXECUTORS'];
export const clearingTradeCounter: Choices['clearingTradeCounter'];
export const getBotChoiceCandidates: Choices['getBotChoiceCandidates'];
export const runPaymentChoice: Choices['runPaymentChoice'];
export const chooseActionSafely: Requests['chooseActionSafely'];
export const runAdvisorChoicePhase: Requests['runAdvisorChoicePhase'];
export const runAdvisorTurn: Requests['runAdvisorTurn'];

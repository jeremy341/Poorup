import type { createBotPlannerLanding } from './typed-src/botPlannerLanding.js';

type PlannerLanding = ReturnType<typeof createBotPlannerLanding>;
export const expectedLandingValue: PlannerLanding['expectedLandingValue'];
export const liveOpponents: PlannerLanding['liveOpponents'];
export const expectedOpponentRent: PlannerLanding['expectedOpponentRent'];

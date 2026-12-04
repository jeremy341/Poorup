import type { createDevelopmentReserve } from './typed-src/botDevelopmentForecast.js';
export {
  rentAtLevel, houseDeltaPerCircuit, buildPaybackRounds, groupBuildPlan, bestBuildTarget,
  groupGainToThree, bestGainGroup, developmentStage, trafficPercent,
} from './typed-src/botDevelopmentForecast.js';

export const forecastMaxHit: ReturnType<typeof createDevelopmentReserve>['forecastMaxHit'];
export const dynamicReserve: ReturnType<typeof createDevelopmentReserve>['dynamicReserve'];

// Public compatibility entry. Implementation is generated from typed-src.
import { rentFromSnapshot } from './botRentForecast.js';
import { createDevelopmentReserve } from './typed/botDevelopmentForecast.js';

export {
  rentAtLevel, houseDeltaPerCircuit, buildPaybackRounds, groupBuildPlan, bestBuildTarget,
  groupGainToThree, bestGainGroup, developmentStage, trafficPercent,
} from './typed/botDevelopmentForecast.js';

export const { forecastMaxHit, dynamicReserve } = createDevelopmentReserve(rentFromSnapshot);

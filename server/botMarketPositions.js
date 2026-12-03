// Supply the existing forecast policy rates to the strictly typed accounting projections.
import { SHORT_HOLD_CHARGE_RATE, SHORT_TAIL_RESERVE_RATE } from './botMarketForecast.js';
import { createLeveragedHoldingCost } from './typed/botMarketPositions.js';

export {
  applyOpenMargin, applyReduceMargin, applyOpenShort, applyCoverShort, applySettleShortDefault, leveragedNetWorth,
} from './typed/botMarketPositions.js';
export const leveragedHoldingCost = createLeveragedHoldingCost({ SHORT_HOLD_CHARGE_RATE, SHORT_TAIL_RESERVE_RATE });

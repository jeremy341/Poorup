// Stable entry for the strict strategy snapshot and existing collaborators.
import { playerFinanceEnabled } from './financeRules.js';
import { rentShareConstructionAllowed } from './rentShareRules.js';
import { JAIL_FINE, JAIL_MAX_TURNS, START_PASS_CASH, START_TILE_INDEX } from './gameData.js';
import { decksForVariant } from './boardRegistry.js';
import { MARKET_FEE_RATE, marketQuoteHistorySnapshot } from './marketLogic.js';
import { COMPLEXITY_RANK, MARGIN_MAINTENANCE_RATE } from './marketExpansion.js';
import { summarizePublicActionProfile, PUBLIC_ACTION_PROFILE_PRODUCTION_ENABLED } from './publicActionHistory.js';
import { createBotStrategicContext } from './typed/botStrategicContext.js';

export { BOT_CONTEXT_VERSION, BOT_RULE_VERSION, seatOf } from './typed/botStrategicContext.js';

export const { buildBotStrategicContext } = createBotStrategicContext({
  playerFinanceEnabled, rentShareConstructionAllowed, JAIL_FINE, JAIL_MAX_TURNS, START_PASS_CASH, START_TILE_INDEX,
  decksForVariant, MARKET_FEE_RATE, marketQuoteHistorySnapshot, COMPLEXITY_RANK, MARGIN_MAINTENANCE_RATE,
  summarizePublicActionProfile, PUBLIC_ACTION_PROFILE_PRODUCTION_ENABLED,
});

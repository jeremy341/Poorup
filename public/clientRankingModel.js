// Generated from client-entry/clientRankingModel.ts. Run npm run build:typed-clients.
// Browser composition for the checked rankings model and compatibility exports.
import { state } from "./clientState.js";
import { PARLOR_PATROL_ENABLED } from "./clientParlorPatrolFlag.js";
import { createRankingModel } from "./typed-client/desktop/rankingModel.js";
export { normalizeRankingScope, rankingDescription, rankingValueLabel, RANKING_PAGE_SIZE, rankingsPageSlice } from "./typed-client/desktop/rankingModel.js";
export const { RANKING_LABELS, RANKING_ORDER, isRankingMetric, normalizeRankingMetric, applyLeaderboardSnapshot, leaderboardCurrentRows, } = createRankingModel(() => state.leaderboard, PARLOR_PATROL_ENABLED);

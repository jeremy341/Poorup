// Browser composition for the checked rankings model and compatibility exports.
import { state } from "./clientState.js";
import { PARLOR_PATROL_ENABLED } from "../public/clientParlorPatrolFlag.js";
import { createRankingModel } from "../client-v2/src/desktop/rankingModel.js";

export { normalizeRankingScope, rankingDescription, rankingValueLabel, RANKING_PAGE_SIZE, rankingsPageSlice } from "../client-v2/src/desktop/rankingModel.js";

export const {
  RANKING_LABELS, RANKING_ORDER, isRankingMetric, normalizeRankingMetric, applyLeaderboardSnapshot, leaderboardCurrentRows,
} = createRankingModel(() => state.leaderboard, PARLOR_PATROL_ENABLED);

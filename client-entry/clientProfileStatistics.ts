// Browser composition for both checked Profile → Statistics renderers.
import { PARLOR_PATROL_ENABLED } from "../public/clientParlorPatrolFlag.js";
import { state } from "./clientState.js";
import { hydrateSprites } from "../client-ts/clientSprites.js";
import { renderClientSlot } from "../public/clientRenderer.js";
import { createProfileStatistics } from "../client-v2/src/desktop/profileStatistics.js";

export { formatStatDate } from "../client-v2/src/desktop/profileStatistics.js";
export const {
  profileStatisticsHTML, renderProfileStatistics, bindProfileStatisticsControls,
} = createProfileStatistics({
  getDocument: () => document,
  getAccount: () => state.account?.account || null,
  patrolEnabled: PARLOR_PATROL_ENABLED,
  hydrateSprites,
  renderClientSlot,
});

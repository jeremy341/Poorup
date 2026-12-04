// Generated from client-entry/clientProfileStatistics.ts. Run npm run build:typed-clients.
// Browser composition for both checked Profile → Statistics renderers.
import { PARLOR_PATROL_ENABLED } from "./clientParlorPatrolFlag.js";
import { state } from "./clientState.js";
import { hydrateSprites } from "./clientSprites.js";
import { renderClientSlot } from "./clientRenderer.js";
import { createProfileStatistics } from "./typed-client/desktop/profileStatistics.js";
export { formatStatDate } from "./typed-client/desktop/profileStatistics.js";
export const { profileStatisticsHTML, renderProfileStatistics, bindProfileStatisticsControls, } = createProfileStatistics({
    getDocument: () => document,
    getAccount: () => state.account?.account || null,
    patrolEnabled: PARLOR_PATROL_ENABLED,
    hydrateSprites,
    renderClientSlot,
});

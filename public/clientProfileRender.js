// Generated from client-entry/clientProfileRender.ts. Run npm run build:typed-clients.
// Browser composition for the checked Profile identity, records and design views.
import { esc } from "./clientDom.js";
import { createProfileDesigns } from "./typed-client/desktop/profileDesigns.js";
import { createProfileOverview } from "./typed-client/desktop/profileOverview.js";
import { state, getProfileById, getAppearanceMeta } from "./clientState.js";
import { spriteFromGrid, avatarHTML, avatarFaceView } from "./clientSprites.js";
import { hasClientRenderer, renderClientSlot } from "./clientRenderer.js";
import { MAX_PROFILES, profileDesignName } from "./clientSanitize.js";
import { renderAccountRights } from "./clientAccountRights.js";
import { renderProfileStatistics } from "./clientProfileStatistics.js";
import { renderProfileHistory } from "./clientProfileHistory.js";
export { historyNetWorthChartSpec } from "./clientProfileHistoryDetails.js";
export { formatStatDate, profileStatisticsHTML, renderProfileStatistics } from "./clientProfileStatistics.js";
export { profileHistoryToggleAccessibleName, profileHistoryRowHTML, setProfileHistoryExpanded, selectProfileHistoryDetailTab, profileHistorySummary, filterProfileHistory, profileHistoryCountLabel, historyPanelHTML, setProfileHistoryFilter, setAllProfileHistoryRowsExpanded, renderProfileHistory } from "./clientProfileHistory.js";
let host = { renderAchievements: () => { }, loadSavedGame: () => null, renderHomeSignals: () => { } };
export function configureProfileRender(hooks) {
    host = { ...host, ...hooks };
}
export const { setText, selectedProfile, renderProfileSummary, renderAccountPanel, renderGuestAliasField, requireGuestAlias, applyProfileToHomeUI, } = createProfileOverview({
    state,
    getDocument: () => document,
    getProfileById, getAppearanceMeta, profileDesignName, spriteFromGrid, avatarHTML, avatarFaceView,
    hasClientRenderer, renderClientSlot, renderProfileStatistics, renderProfileHistory, renderAccountRights,
    renderAchievements: () => host.renderAchievements(),
    loadSavedGame: () => host.loadSavedGame(),
    renderHomeSignals: () => host.renderHomeSignals(),
});
export const { renderProfileLibrary, renderProfileEditor, updateProfilePreview, paintFaceCell, setFaceFocus } = createProfileDesigns({
    state,
    maxProfiles: MAX_PROFILES,
    getDocument: () => document,
    profileDesignName,
    escape: esc,
    spriteFromGrid,
    avatarFaceView,
    renderClientSlot,
    renderProfileSummary,
});

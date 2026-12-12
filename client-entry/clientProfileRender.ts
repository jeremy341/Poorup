// Browser composition for the checked Profile identity, records and design views.
import { esc } from "./clientDom.js";
import { createProfileDesigns } from "../client-v2/src/desktop/profileDesigns.js";
import { createProfileOverview } from "../client-v2/src/desktop/profileOverview.js";
import { state, getProfileById, getAppearanceMeta } from "./clientState.js";
import { spriteFromGrid, avatarHTML, avatarFaceView } from "../client-ts/clientSprites.js";
import { hasClientRenderer, renderClientSlot } from "../public/clientRenderer.js";
import { MAX_PROFILES, profileDesignName } from "./clientSanitize.js";
import { renderAccountRights } from "../client-ts/clientAccountRights.js";

import { renderProfileStatistics } from "../public/clientProfileStatistics.js";
import { renderProfileHistory } from "./clientProfileHistory.js";
export { historyNetWorthChartSpec } from "../public/clientProfileHistoryDetails.js";
export { formatStatDate, profileStatisticsHTML, renderProfileStatistics } from "../public/clientProfileStatistics.js";
export { profileHistoryToggleAccessibleName, profileHistoryRowHTML, setProfileHistoryExpanded, selectProfileHistoryDetailTab, profileHistorySummary, filterProfileHistory, profileHistoryCountLabel, historyPanelHTML, setProfileHistoryFilter, setAllProfileHistoryRowsExpanded, renderProfileHistory } from "./clientProfileHistory.js";

type OverviewHost = Parameters<typeof createProfileOverview>[0];
type ProfileRenderHooks = Pick<OverviewHost, "renderAchievements" | "loadSavedGame" | "renderHomeSignals">;

let host: ProfileRenderHooks = { renderAchievements: () => {}, loadSavedGame: () => null, renderHomeSignals: () => {} };

export function configureProfileRender(hooks: Partial<ProfileRenderHooks>) {
  host = { ...host, ...hooks };
}

export const {
  setText, selectedProfile, renderProfileSummary, renderAccountPanel, renderGuestAliasField, requireGuestAlias, applyProfileToHomeUI,
} = createProfileOverview({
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

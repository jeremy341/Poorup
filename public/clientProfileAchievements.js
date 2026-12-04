// Generated from client-entry/clientProfileAchievements.ts. Run npm run build:typed-clients.
// Browser composition for both checked Profile → Achievements renderers.
import { esc } from "./clientDom.js";
import { ACHIEVEMENTS, achievementIconHref, achievementIconHTML } from "./clientAchievements.js";
import { PARLOR_PATROL_ENABLED } from "./clientParlorPatrolFlag.js";
import { renderClientSlot } from "./clientRenderer.js";
import { state } from "./clientState.js";
import { openSurface, closeSurface, setSurfaceReturnFocus } from "./clientSurfaces.js";
import { createProfileAchievements } from "./typed-client/desktop/profileAchievements.js";
export const { renderAchievements, openAchievementModal, closeAchievementModal, setAchievementFilter, setAchievementDateFilter, setAchievementRarityFilter, bindProfileAchievementsControls, } = createProfileAchievements({
    // The checked collection controls own the filter values on the same
    // browser state; nothing is copied, persisted here or unlocked by viewing.
    state: state,
    catalog: ACHIEVEMENTS,
    patrolEnabled: PARLOR_PATROL_ENABLED,
    getDocument: () => document,
    now: () => Date.now(),
    escape: esc,
    iconHref: achievementIconHref,
    iconHTML: achievementIconHTML,
    renderClientSlot,
    setSurfaceReturnFocus,
    openSurface,
    closeSurface,
});

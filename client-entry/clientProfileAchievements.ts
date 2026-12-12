// Browser composition for both checked Profile → Achievements renderers.
import { esc } from "../public/clientDom.js";
import { ACHIEVEMENTS, achievementIconHref, achievementIconHTML } from "./clientAchievements.js";
import { PARLOR_PATROL_ENABLED } from "../public/clientParlorPatrolFlag.js";
import { renderClientSlot } from "../public/clientRenderer.js";
import { state } from "./clientState.js";
import { openSurface, closeSurface, setSurfaceReturnFocus } from "../client-ts/clientSurfaces.js";
import { createProfileAchievements } from "../client-v2/src/desktop/profileAchievements.js";

type DisplayState = Parameters<typeof createProfileAchievements>[0]["state"];

export const {
  renderAchievements, openAchievementModal, closeAchievementModal, setAchievementFilter, setAchievementDateFilter,
  setAchievementRarityFilter, bindProfileAchievementsControls,
} = createProfileAchievements({
  // The checked collection controls own the filter values on the same
  // browser state; nothing is copied, persisted here or unlocked by viewing.
  state: state as typeof state & DisplayState,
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

// Browser dependencies for the checked Home and Rules navigation binding.
import { state } from "./clientState.js";
import { leaveRoomForHome } from "./clientLobbyUi.js";
import {
  openInGameSocialSurface, openRankingsSurface, openRulesSurface, openSocialSurface, renderRulesSurface,
} from "./clientSocialSurfaces.js";
import { openProfileEditor } from "./clientProfileBindings.js";
import { openRoomsModal, renderHome, requestRoomsDirectory, setHomeTab } from "./clientRoomsUi.js";
import { createHomeNavigationBinding } from "./typed-client/desktop/homeNavigationBinding.js";

export const {
  configureHomeNavigation, onTopSurfaceClick, onTopBackClick, onHomeTabClick, openPlayNow, bindHomeNavigation, bindRulesPage,
} = createHomeNavigationBinding(() => ({
  document,
  navigation: location,
  state,
  getHistory: () => history,
  nextFrame: run => requestAnimationFrame(run),
  openProfileEditor,
  leaveRoomForHome,
  openInGameSocialSurface,
  openRankingsSurface,
  openRulesSurface,
  openSocialSurface,
  renderRulesSurface,
  openRoomsModal,
  renderHome,
  requestRoomsDirectory,
  setHomeTab,
}));

// Browser composition for the checked profile/editor bindings. Keep the
// existing exports for the shared navigation and keyboard entry points.
import { state, getProfileById, upsertProfile, deleteProfile } from "./clientState.js";
import { MAX_PROFILES, profileDesignName } from "./clientSanitize.js";
import { emptyFaceGrid, faceGridFromPreset, cloneFaceGrid } from "./clientSprites.js";
import { saveFaceToAccount } from "./clientAccountAppearance.js";
import {
  renderProfileSummary, renderProfileLibrary, renderProfileEditor, updateProfilePreview,
  paintFaceCell, renderAccountPanel, setFaceFocus,
} from "./clientProfileRender.js";
import { openConfirmModal } from "./clientSurfaces.js";
import { openAccountModal, closeAccountModal, logoutAccount } from "./clientAccountIdentity.js";
import { bindProfileHistoryControls } from "./clientProfileHistory.js";
import { bindProfileStatisticsControls } from "./clientProfileStatistics.js";
import { bindProfileAchievementsControls } from "./clientProfileAchievements.js";
import { setActiveAppearance, renderSetup, renderLobbyRail, leaveRoomForHome } from "./clientLobbyUi.js";
import { closeRoomsModal, renderHome } from "./clientRoomsUi.js";
import { createProfileBindings } from "./typed-client/desktop/profileBindings.js";

export const { configureProfileBindings, bindProfileUi, openProfileEditor, closeProfileEditor, showComputerProfile } = createProfileBindings(() => ({
  state, maxProfiles: MAX_PROFILES,
  getDocument: () => document,
  getWindow: () => window,
  onNextFrame: run => requestAnimationFrame(run),
  random: () => Math.random(),
  getProfileById, upsertProfile, deleteProfile, profileDesignName,
  emptyFaceGrid, faceGridFromPreset, cloneFaceGrid, saveFaceToAccount,
  closeRoomsModal, openConfirmModal, openAccountModal, closeAccountModal, logoutAccount,
  setActiveAppearance, leaveRoomForHome, renderHome, renderSetup, renderLobbyRail,
  renderAccountPanel, renderProfileSummary, renderProfileLibrary, renderProfileEditor,
  updateProfilePreview, paintFaceCell, setFaceFocus, bindProfileStatisticsControls,
  bindProfileHistoryControls, bindProfileAchievementsControls,
}));

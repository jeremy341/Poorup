// Existing lobby API and browser adapters. Desktop TypeScript owns the
// room-entry lifecycle, setup presentation, wire retries and table settings.
import { esc } from "./clientDom.js";
import { hasClientRenderer, renderClientSlot } from "./clientRenderer.js";
import { updateRoomJoinView } from "./clientRoomJoinView.js";
import {
  state,
  activeAppearance,
  syncLocalAppearance,
  buildPlayers,
  getAppearanceMeta,
} from "./clientState.js";
import { saveActiveDesignId, hasSavedActiveDesign } from "./clientSanitize.js";
import { accountAppearancePayload, saveFaceToAccount } from "./clientAccountAppearance.js";
import { placePieces } from "./clientBoardRender.js";
import { setBoardVariant } from "./clientBoardData.js";
import { renderTopNav } from "./clientTopNavRender.js";
import {
  applyProfileToHomeUI,
  renderAccountPanel,
  renderProfileLibrary,
  requireGuestAlias,
} from "./clientProfileRender.js";
import { closeAllSurfaces, focusSurface } from "./clientSurfaces.js";
import { parlorNotice } from "./clientSocialSurfaces.js";
import { stopAuctionTimer } from "./clientAuctionUi.js";
import { sendRoomEntryWithRetries, roomEntryAckFromSnapshot, chooseQuickTableRoom } from "./clientLobbyWire.js";
import { bindSetupControls, renderSetup } from "./clientLobbyAppearance.js";
import { normalizeSettingValue } from "./clientLobbySettings.js";
import { createLobbyUi } from "./typed-client/desktop/lobbyUi.js";

export const {
  addComputerPlayer, removeComputerPlayer, configureLobbyUi, reconcileParlorEntrySnapshot, enterParlor, goHome,
  leaveRoomForHome, bindLobbyUi, renderLobbyRail, setActiveAppearance,
} = createLobbyUi({
  state,
  getDocument: () => document,
  escape: esc,
  renderClientSlot,
  hasClientRenderer,
  activeAppearance,
  getAppearanceMeta,
  buildPlayers,
  setBoardVariant,
  hasSavedActiveDesign,
  saveActiveDesignId,
  updateRoomJoinView,
  closeAllSurfaces,
  stopAuctionTimer,
  placePieces,
  renderTopNav,
  renderSetup,
  requireGuestAlias,
  focusSurface,
  parlorNotice,
  syncLocalAppearance,
  applyProfileToHomeUI,
  renderAccountPanel,
  renderProfileLibrary,
  bindSetupControls,
  accountAppearancePayload,
  saveFaceToAccount,
  warn: (...args) => console.warn(...args),
});

export { renderSetup, sendRoomEntryWithRetries, roomEntryAckFromSnapshot, chooseQuickTableRoom, normalizeSettingValue };

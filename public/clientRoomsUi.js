import { updateDesktopNavigation, updateDesktopHomeTab } from './clientDesktopShell.js';
import { esc, setText } from "./clientDom.js";
import { hasClientRenderer, renderClientSlot } from "./clientRenderer.js";
import { paintReactJoinPanel } from "./clientRoomJoinView.js";
import { state } from "./clientState.js";
import { hydrateSprites, spriteHTML } from "./clientSprites.js";
import { paintSkyline } from "./clientBoardRender.js";
import { getTheme } from "./clientThemeData.js";
import { renderConnectionStatus } from "./clientTopNavRender.js";
import { applyProfileToHomeUI, renderAccountPanel, requireGuestAlias } from "./clientProfileRender.js";
import { closeSurface, openSurface } from "./clientSurfaces.js";
import { parlorNotice } from "./clientSocialSurfaces.js";
import { renderHomeLocalTime, renderPatrolHud } from "./clientHomeAmbient.js";
import { createRoomsUi } from "./typed-client/desktop/roomsUi.js";

export const {
  lobbyState, configureRoomsUi, requestRoomsDirectory, applyRoomsUpdated, openRoomsModal, closeRoomsModal,
  renderHome, refreshHomeDirectory, setHomeTab, syncGlobalNavigation, renderHomeSignals, bindRoomsUi,
} = createRoomsUi({
  state,
  getDocument: () => document,
  escape: esc,
  setText,
  hasClientRenderer,
  renderSlot: renderClientSlot,
  updateDesktopNavigation,
  updateDesktopHomeTab,
  paintReactJoinPanel,
  sprite: spriteHTML,
  getTheme,
  paintSkyline,
  hydrateSprites,
  renderConnectionStatus,
  applyProfileToHomeUI,
  renderAccountPanel,
  requireGuestAlias,
  closeSurface,
  openSurface,
  parlorNotice,
  renderHomeLocalTime,
  renderPatrolHud,
  getClipboard: () => navigator.clipboard,
  getWindow: () => window,
});

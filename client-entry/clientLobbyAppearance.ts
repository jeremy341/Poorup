// Browser composition for the checked setup chooser and its controls.
import { esc } from "./clientDom.js";
import { state, activeAppearance, getAppearanceMeta, getProfileById } from "./clientState.js";
import { APPEARANCES, MAX_PROFILES, profileDesignName } from "./clientSanitize.js";
import { avatarFaceView, avatarHTML } from "../client-ts/clientSprites.js";
import { hasClientRenderer, renderClientSlot } from "../public/clientRenderer.js";
import { createLobbySetup } from "../client-v2/src/desktop/lobbySetup.js";

export const { configureSetupRenderer, renderSetup, bindSetupControls } = createLobbySetup({
  state,
  presets: APPEARANCES,
  maxProfiles: MAX_PROFILES,
  getDocument: () => document,
  activeAppearance,
  getAppearanceMeta,
  getProfileById,
  profileDesignName,
  escape: esc,
  avatarFaceView,
  avatarHTML,
  hasClientRenderer,
  renderClientSlot,
});

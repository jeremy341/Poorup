// Generated from client-entry/clientLobbyAppearance.ts. Run npm run build:typed-clients.
// Browser composition for the checked setup chooser and its controls.
import { esc } from "./clientDom.js";
import { state, activeAppearance, getAppearanceMeta, getProfileById } from "./clientState.js";
import { APPEARANCES, MAX_PROFILES, profileDesignName } from "./clientSanitize.js";
import { avatarFaceView, avatarHTML } from "./clientSprites.js";
import { hasClientRenderer, renderClientSlot } from "./clientRenderer.js";
import { createLobbySetup } from "./typed-client/desktop/lobbySetup.js";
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

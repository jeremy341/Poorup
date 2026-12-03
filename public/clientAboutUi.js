// Generated from client-entry/clientAboutUi.ts. Run npm run build:typed-clients.
// Browser composition for About history, keyboard focus and content.
import { renderAboutContent } from "./clientAboutContent.js";
import { hydrateSprites } from "./clientSprites.js";
import { closeHeaderMenus } from "./clientHomeMenu.js";
import { createAboutUi } from "./typed-client/desktop/aboutUi.js";
export const { configureAboutUi, openAboutSurface, syncAboutNavigation, bindAboutUi } = createAboutUi({
    getWindow: () => window,
    getDocument: () => document,
    renderAboutContent,
    hydrateSprites,
    closeHeaderMenus,
});

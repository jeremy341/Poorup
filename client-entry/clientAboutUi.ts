// Browser composition for About history, keyboard focus and content.
import { renderAboutContent } from '../public/clientAboutContent.js';
import { hydrateSprites } from '../client-ts/clientSprites.js';
import { closeHeaderMenus } from '../public/clientHomeMenu.js';
import { createAboutUi } from '../client-v2/src/desktop/aboutUi.js';

export const { configureAboutUi, openAboutSurface, syncAboutNavigation, bindAboutUi } = createAboutUi({
  getWindow: () => window,
  getDocument: () => document,
  renderAboutContent,
  hydrateSprites,
  closeHeaderMenus,
});

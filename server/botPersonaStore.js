// The composition root supplies the configured data directory; the default
// falls back to server/data for development, like the other stores.
import { createBotPersonaStore } from './typed/botPersonaStore.js';
import { resolveAuxiliaryStorePaths } from './serverStorePaths.js';

export { createBotPersonaStore };
export const botPersonaStore = createBotPersonaStore(resolveAuxiliaryStorePaths(process.env).botPersonas);

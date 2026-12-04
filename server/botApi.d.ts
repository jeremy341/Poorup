import type { createBotApi } from './typed-src/botApi.js';

export const botApi: ReturnType<typeof createBotApi>['botApi'];
export const jailStayBeatsExit: ReturnType<typeof createBotApi>['jailStayBeatsExit'];

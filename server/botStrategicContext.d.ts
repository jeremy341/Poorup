import type { createBotStrategicContext } from './typed-src/botStrategicContext.js';
export { BOT_CONTEXT_VERSION, BOT_RULE_VERSION, seatOf } from './typed-src/botStrategicContext.js';
export type { BotStrategicContext } from './typed-src/botStrategicContext.js';

export const buildBotStrategicContext: ReturnType<typeof createBotStrategicContext>['buildBotStrategicContext'];

// Compatibility entry for the typed bot scheduler and its existing strategy collaborators.
import { presentationRemainingMs } from '../public/gamePresentationTiming.js';
import {
  selectBotTurnTarget,
  botMayStillAct,
  runBotTurn,
  resolvePurchaseOffer,
  isAuctionBotParticipant,
  decideBotAuction
} from './botLogic.js';
import { buildBotStrategicContext, BOT_RULE_VERSION } from './botStrategicContext.js';
import { botStatusPayload } from './botStatus.js';
import { botMovementSettleDelayMs, scheduleBotTimer } from './botTiming.js';
import { noteBotFallback } from './matchTelemetry.js';
import { contractResponderId } from './contractLogic.js';
import { botChatPayload, runRoomTimer } from './socketRuntimeHelpers.js';
import { BOT_DECISION_WATCHDOG_MS, BOT_DECISION_WATCHDOG_MARGIN_MS } from './socketRuntimeConstants.js';

import { createBotsDomain as createTypedBotsDomain } from './typed/socketRuntimeBots.js';

export function createBotsDomain(ctx) {
  return createTypedBotsDomain(ctx, {
    presentationRemainingMs, selectBotTurnTarget, botMayStillAct, runBotTurn, resolvePurchaseOffer,
    isAuctionBotParticipant, decideBotAuction, buildBotStrategicContext, BOT_RULE_VERSION, botStatusPayload,
    botMovementSettleDelayMs, scheduleBotTimer, noteBotFallback, contractResponderId, botChatPayload, runRoomTimer,
    BOT_DECISION_WATCHDOG_MS, BOT_DECISION_WATCHDOG_MARGIN_MS,
  });
}

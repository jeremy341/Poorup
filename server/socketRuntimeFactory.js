// Compatibility entry for the typed socket runtime and its legacy domain modules.
import { createMaintenanceGate } from './maintenanceGate.js';
import { createRoomPresenceRuntime } from './roomPresenceRuntime.js';
import { createRoomVoteKickRuntime } from './roomVoteKickRuntime.js';
import { safeBotProviderStatus } from './botStatus.js';
import { createRuntime as createTypedRuntime } from './typed/socketRuntimeFactory.js';
import { createBroadcastDomain } from './socketRuntimeBroadcast.js';
import { createSeatsDomain } from './socketRuntimeSeats.js';
import { createBotsDomain } from './socketRuntimeBots.js';
import { createAuctionTimersDomain } from './socketRuntimeAuctionTimers.js';
import { createInvitesDomain } from './socketRuntimeInvites.js';
import { createLiveRoundActions } from './liveRoundActions.js';

function installDomains(ctx) {
  createBroadcastDomain(ctx);
  createSeatsDomain(ctx);
  createBotsDomain(ctx);
  createAuctionTimersDomain(ctx);
  createInvitesDomain(ctx);
}

export function createRuntime(deps) {
  return createTypedRuntime(deps, {
    installDomains, createLiveRoundActions, createRoomPresenceRuntime, createRoomVoteKickRuntime,
    createMaintenanceGate, safeBotProviderStatus,
  });
}

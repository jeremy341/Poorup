// Public compatibility entry: keep the existing game, strategy, and state implementations wired in.
import { RoomManager } from './gameLogic.js';
import { buildBotStrategicContext } from './botStrategicContext.js';
import { stateFingerprint } from './botTournamentState.js';
import { auctionWillingness } from './botAuctionPolicy.js';
import {
  decideBotAuction, isAuctionBotParticipant, resolvePurchaseOffer, runBotTurn, selectBotTurnTarget
} from './botLogic.js';
import { createTournamentSimulation } from './typed/botTournamentSimulation.js';

export { MAX_SIMULATION_SEED, STEPS_PER_SEAT_ROUND, defaultStepLimit, withSeededSimulationGlobals } from './typed/botTournamentSimulation.js';

export const { createSimulationRoom, assertHealthyCash, auctionResponseOrder, simulateBotMatch } = createTournamentSimulation({
  RoomManager, buildBotStrategicContext, stateFingerprint, auctionWillingness, decideBotAuction, isAuctionBotParticipant,
  resolvePurchaseOffer, runBotTurn, selectBotTurnTarget,
});

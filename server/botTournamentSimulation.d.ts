import type { createTournamentSimulation } from './typed-src/botTournamentSimulation.js';
export { MAX_SIMULATION_SEED, STEPS_PER_SEAT_ROUND, defaultStepLimit, withSeededSimulationGlobals } from './typed-src/botTournamentSimulation.js';

type TournamentSimulation = ReturnType<typeof createTournamentSimulation>;
export const createSimulationRoom: TournamentSimulation['createSimulationRoom'];
export const assertHealthyCash: TournamentSimulation['assertHealthyCash'];
export const auctionResponseOrder: TournamentSimulation['auctionResponseOrder'];
export const simulateBotMatch: TournamentSimulation['simulateBotMatch'];

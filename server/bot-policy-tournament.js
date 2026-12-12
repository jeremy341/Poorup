// Stable package/CLI entry; inject the existing simulator and report writer.
import { simulateBotMatch } from './botTournamentSimulation.js';
import { buildTournamentSummary } from './botTournamentSummary.js';
import { runTournamentCli } from './botTournamentCli.js';
import { createTournamentRunner, launchTournamentEntry } from './typed/bot-policy-tournament.js';

export { assertHealthyCash, createSimulationRoom, defaultStepLimit, simulateBotMatch, withSeededSimulationGlobals } from './botTournamentSimulation.js';
export { buildMatchResult } from './botTournamentResults.js';
export { stateFingerprint } from './botTournamentState.js';
export { createBotPolicy, createDefaultPolicySet, createRandomLegalAdvisor } from './botTournamentPolicies.js';
export { createCappedFetch } from './typed/bot-policy-tournament.js';

export const runBotTournament = createTournamentRunner({ simulateBotMatch, buildTournamentSummary });
launchTournamentEntry(import.meta.url, runTournamentCli, runBotTournament);

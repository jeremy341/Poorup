// Existing collaborators for the compiled tournament CLI; flags and output live in typed-src.
import { BOT_ADVISOR_PROMPT_VERSION } from './botAdvisor.js';
import { createDefaultPolicySet } from './botTournamentPolicies.js';
import { MAX_SIMULATION_SEED } from './botTournamentSimulation.js';
import { createTournamentCli } from './typed/botTournamentCli.js';

export const runTournamentCli = createTournamentCli({
  BOT_ADVISOR_PROMPT_VERSION, createDefaultPolicySet, MAX_SIMULATION_SEED
});

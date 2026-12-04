// Scenario expansion and standalone entry handling for the tournament. The
// legacy entry point injects the simulator without changing its match engine.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AdvisorContext, FetchAdvisor } from './botAdvisorTypes.js';
import type { buildTournamentSummary, TournamentMatchRow } from './botTournamentSummary.js';
import type { createTournamentCli } from './botTournamentCli.js';

type Decision = { actionId?: string | null };
type Advisor = {
  supportsChoicePhases?: boolean;
  supportsChoicePhase?(phase: string): boolean;
  chooseAction(context: AdvisorContext): Decision | Promise<Decision>;
};
export interface TournamentPolicy {
  policyId: string;
  brain?: string | null;
  difficulty?: string | null;
  advisor: Advisor;
  createAdvisor?(): Advisor;
}
type CappedFetch = ((...args: Parameters<FetchAdvisor>) => Promise<Awaited<ReturnType<FetchAdvisor>>>) & {
  botEvalCallCapTracker?: CappedFetchTracker;
};
type CapOptions = { maxCalls?: number; fetchImpl?: FetchAdvisor };
interface CappedFetchTracker {
  maxCalls: number;
  calls: number;
  capExhaustions: number;
  exhausted: boolean;
  fetchImpl: CappedFetch;
}
type PendingTracker = Omit<CappedFetchTracker, 'maxCalls' | 'fetchImpl'> & {
  maxCalls?: number;
  fetchImpl: CappedFetch | null;
};
type CallCap = { calls: number; fetchImpl: FetchAdvisor; capExhaustions?: number; maxCalls?: number; exhausted?: boolean };
type SettingValues = Readonly<Record<string, unknown>>;
type Scenario = { seed: number; policySet: readonly TournamentPolicy[]; seatRotation: number; boardVariant: string };
type SimulationMatch = TournamentMatchRow & { stepLimit: number };
type ScenarioMatch<Match> = Match & { seatRotation: number; boardVariant: string };
type SimulationOptions = {
  seed: number;
  policyBySeat: readonly TournamentPolicy[];
  boardVariant: string;
  settings: SettingValues & { seatCount: number };
  stepLimit?: number | null;
  callCapTracker?: CallCap | null;
  captureShadowTrace?: boolean;
};
export interface TournamentOptions {
  seeds?: readonly number[] | null;
  policySets?: readonly (readonly TournamentPolicy[])[] | null;
  seatRotations?: readonly number[];
  boardVariants?: readonly string[];
  settings?: SettingValues;
  stepLimit?: number | null;
  callCapTracker?: CallCap | null;
  captureShadowTrace?: boolean;
}
interface RunnerDependencies<Match extends SimulationMatch> {
  simulateBotMatch(options: SimulationOptions): Promise<Match>;
  buildTournamentSummary: typeof buildTournamentSummary;
}
type Cli = ReturnType<typeof createTournamentCli>;

export function createCappedFetch({ maxCalls, fetchImpl = globalThis.fetch }: CapOptions = {}): CappedFetchTracker {
  if (!Number.isInteger(maxCalls) || maxCalls! <= 0) throw new TypeError('maxCalls must be a positive integer');
  if (typeof fetchImpl !== 'function') throw new TypeError('fetchImpl must be a function');
  const tracker: PendingTracker = {
    maxCalls,
    calls: 0,
    capExhaustions: 0,
    exhausted: false,
    fetchImpl: null
  };
  tracker.fetchImpl = async (...args) => {
    if (tracker.calls >= tracker.maxCalls!) {
      tracker.capExhaustions += 1;
      tracker.exhausted = true;
      const error: Error & { code?: string } = new Error('Bot evaluation live provider call cap reached');
      error.code = 'POORUP_BOT_EVAL_CALL_CAP';
      throw error;
    }
    tracker.calls += 1;
    return fetchImpl(...args);
  };
  tracker.fetchImpl.botEvalCallCapTracker = tracker as CappedFetchTracker;
  return tracker as CappedFetchTracker;
}

function scenariosForPolicySet(seed: number, policySet: readonly TournamentPolicy[], seatRotations: readonly number[], boardVariants: readonly string[]): Scenario[] {
  return seatRotations.flatMap(seatRotation => boardVariants.map(boardVariant => ({
    seed,
    policySet,
    seatRotation,
    boardVariant,
  })));
}

function scenariosForSeed(seed: number, policySets: NonNullable<TournamentOptions['policySets']>, seatRotations: readonly number[], boardVariants: readonly string[]): Scenario[] {
  return policySets.flatMap(policySet => scenariosForPolicySet(seed, policySet, seatRotations, boardVariants));
}

function tournamentScenarios(seeds: readonly number[], policySets: NonNullable<TournamentOptions['policySets']>, seatRotations: readonly number[], boardVariants: readonly string[]): Scenario[] {
  return seeds.flatMap(seed => scenariosForSeed(seed, policySets, seatRotations, boardVariants));
}

export function createTournamentRunner<Match extends SimulationMatch>({ simulateBotMatch, buildTournamentSummary }: RunnerDependencies<Match>) {
  async function simulateTournamentScenarios(scenarios: readonly Scenario[], options: Pick<TournamentOptions, 'settings' | 'stepLimit' | 'callCapTracker' | 'captureShadowTrace'>): Promise<ScenarioMatch<Match>[]> {
    const matches = [];
    for (const scenario of scenarios) {
      const policyBySeat = scenario.policySet.map((_, index) => scenario.policySet[(index + scenario.seatRotation) % scenario.policySet.length]);
      const result = await simulateBotMatch({
        seed: scenario.seed,
        policyBySeat,
        boardVariant: scenario.boardVariant,
        settings: { ...options.settings, seatCount: scenario.policySet.length },
        stepLimit: options.stepLimit,
        callCapTracker: options.callCapTracker,
        captureShadowTrace: options.captureShadowTrace,
      });
      matches.push({ ...result, seatRotation: scenario.seatRotation, boardVariant: scenario.boardVariant });
    }
    return matches;
  }

  return async function runBotTournament({ seeds, policySets, seatRotations = [0], boardVariants = ['standard-40'], settings = {}, stepLimit, callCapTracker = null, captureShadowTrace = false }: TournamentOptions) {
    const configuredPolicies = policySets || [];
    const policyIds = [...new Set(configuredPolicies.flatMap(set => set.map(policy => policy.policyId)))];
    const scenarios = tournamentScenarios(seeds || [], configuredPolicies, seatRotations, boardVariants);
    const matches = await simulateTournamentScenarios(scenarios, { settings, stepLimit, callCapTracker, captureShadowTrace });
    return buildTournamentSummary(matches, policyIds);
  };
}

// Resolve the original public entry path, not this generated module's path.
// Importing the API from another script must not start a campaign or write.
export function launchTournamentEntry(entryUrl: string, runTournamentCli: Cli, runBotTournament: Parameters<Cli>[0]['runBotTournament']) {
  if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(entryUrl)) {
    runTournamentCli({ runBotTournament, createCappedFetch }).catch((error: Error) => {
      console.error(error.message);
      process.exitCode = 1;
    });
  }
}

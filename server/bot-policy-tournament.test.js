import assert from 'node:assert/strict';
import * as tournamentApi from './bot-policy-tournament.js';
import { AiAdvisor } from './botAdvisor.js';
import { buildBotStrategicContext } from './botStrategicContext.js';
import { buildMatchResult, playerNetWorth } from './botTournamentResults.js';
import { buildTournamentSummary } from './botTournamentSummary.js';
import { runTournamentCli } from './botTournamentCli.js';
import { stubBidAmount } from './botTournamentPolicies.js';
import { rollDice } from './gameData.js';
import {
  createBotPolicy,
  createDefaultPolicySet,
  createSimulationRoom,
  runBotTournament,
  simulateBotMatch,
  stateFingerprint,
  withSeededSimulationGlobals
} from './bot-policy-tournament.js';

const defaultAiStub = createDefaultPolicySet().find(policy => policy.policyId === 'ai-stub').advisor;
const policies = [
  createBotPolicy('first', { brain: 'no-ai', difficulty: 'table' }),
  createBotPolicy('second', { brain: 'ai', difficulty: 'expert', advisor: defaultAiStub })
];
assert.equal('personality' in policies[0], false);
assert.equal(policies[0].brain, 'no-ai');
assert.equal(policies[0].difficulty, 'table');
assert.equal(policies[1].brain, 'ai');
assert.equal(policies[1].difficulty, 'expert');

// A lone candidate is no decision and never reaches the provider, so the stub is
// offered a real choice; it must pick the planner-best option wherever the advisor shows it.
for (let game = 1; game <= 12; game += 1) {
  const defaultAiChoice = await defaultAiStub.chooseAction({
    botBrain: 'ai', gameId: `default-ai-stub-${game}`, candidates: [
      { id: 'weaker-candidate', kind: 'build', score: 0, cost: 100 },
      { id: 'selected-candidate', kind: 'roll', score: 1 },
      { id: 'weakest-candidate', kind: 'mortgage', score: -1 }
    ]
  });
  assert.equal(defaultAiChoice.provider, 'ai');
  assert.equal(defaultAiChoice.actionId, 'selected-candidate', 'the stub picks the best-scored option wherever the shuffled prompt lists it');
}

const greedyAdvisor = createDefaultPolicySet().find(policy => policy.policyId === 'score-greedy').advisor;
const greedyChoice = await greedyAdvisor.chooseAction({ candidates: [{ id: 'low', score: 1 }, { id: 'high', score: 2 }] });
assert.equal(greedyChoice.actionId, 'high');
const conservativeAdvisor = createDefaultPolicySet().find(policy => policy.policyId === 'conservative-cash').advisor;
const conservativeChoice = await conservativeAdvisor.chooseAction({ candidates: [{ id: 'costly', score: 10, cost: 900 }, { id: 'steady', score: 2, cost: 0 }] });
assert.equal(conservativeChoice.actionId, 'steady');

assert.equal(typeof tournamentApi.createCappedFetch, 'function', 'live campaigns expose a capped provider transport with observable exhaustion');

const cappedTransport = tournamentApi.createCappedFetch({
  maxCalls: 1,
  fetchImpl: async () => ({ ok: false, status: 500 })
});
const cappedAdvisor = new AiAdvisor({ apiKey: 'test-key', fetchImpl: cappedTransport.fetchImpl, circuitCooldownMs: 60_000 });
const cappedPolicies = [
  createBotPolicy('capped-ai-a', { brain: 'ai', advisor: cappedAdvisor }),
  createBotPolicy('capped-ai-b', { brain: 'ai', advisor: cappedAdvisor })
];
const cappedMatch = await simulateBotMatch({ seed: 400, policyBySeat: cappedPolicies, stepLimit: 12 });
assert.equal(cappedTransport.calls, 1, 'provider invocation count never exceeds the configured cap');
assert.ok(cappedTransport.capExhaustions > 0, 'an over-cap request is counted as an exhaustion');
assert.equal(cappedMatch.liveAiStatus, 'cap-exhausted-fallbacks');
assert.ok(cappedMatch.liveAiFallbacks > 0, 'cap-triggered advisor fallback is counted on the match');
assert.equal(cappedMatch.liveAiCapExhaustions, cappedTransport.capExhaustions);
const campaignTransport = tournamentApi.createCappedFetch({
  maxCalls: 1,
  fetchImpl: async () => ({ ok: false, status: 500 })
});
const campaignAdvisor = new AiAdvisor({ apiKey: 'test-key', fetchImpl: campaignTransport.fetchImpl, circuitCooldownMs: 60_000 });
const cappedCampaign = await runBotTournament({
  seeds: [401],
  policySets: [[
    createBotPolicy('campaign-ai-a', { brain: 'ai', advisor: campaignAdvisor }),
    createBotPolicy('campaign-ai-b', { brain: 'ai', advisor: campaignAdvisor })
  ]],
  seatRotations: [0],
  // Decisions with nothing to choose between do not reach the provider, so the
  // second (cap-exhausting) request needs a few more steps than it once did.
  stepLimit: 40,
  callCapTracker: campaignTransport
});
assert.equal(cappedCampaign.liveAiCalls, 1);
assert.equal(cappedCampaign.liveAiStatus, 'cap-exhausted-fallbacks');
assert.equal(cappedCampaign.liveAiCappedMatches, 1);
assert.ok(cappedCampaign.liveAiFallbacks > 0);

await assert.rejects(simulateBotMatch({
  seed: 101,
  policyBySeat: [policies[0], { ...policies[1], policyId: 'first' }],
  stepLimit: 1
}), /policyId values must be unique/);

const originalRandomInt = (await import('node:crypto')).default.randomInt;
await assert.rejects(withSeededSimulationGlobals(14, async () => { throw new Error('seed-scope-check'); }), /seed-scope-check/);
assert.equal((await import('node:crypto')).default.randomInt, originalRandomInt, 'seeded globals restore after callback rejection');
await withSeededSimulationGlobals(15, async ({ advanceTime }) => {
  const startedAt = Date.now();
  advanceTime(300);
  assert.equal(Date.now(), startedAt + 300, 'simulations advance deterministic virtual time for timed game rules');
});
// Seeded dice must roll doubles at the real rate. A plain LCG alternates
// parity on every draw, so die one and die two could never match.
const DICE_SAMPLE = 20_000;
const seededDicePairs = seed => withSeededSimulationGlobals(seed, () => Array.from({ length: DICE_SAMPLE }, () => rollDice()));
const seededDice = await seededDicePairs(4242);
const doublesRate = seededDice.filter(([first, second]) => first === second).length / seededDice.length;
assert.ok(doublesRate >= 0.15 && doublesRate <= 0.18, `seeded dice roll doubles at about 1 in 6 (got ${doublesRate.toFixed(4)})`);
assert.ok(seededDice.every(pair => pair.every(face => Number.isInteger(face) && face >= 1 && face <= 6)), 'seeded dice faces stay within 1-6');
assert.deepEqual(await seededDicePairs(4242), seededDice, 'the same seed reproduces the dice sequence');
assert.notDeepEqual(await seededDicePairs(4243), seededDice, 'different seeds produce different dice sequences');
const delayedProvider = new AiAdvisor({
  apiKey: 'latency-test-key',
  fetchImpl: async (_url, options) => {
    await new Promise(resolve => setTimeout(resolve, 20));
    const request = JSON.parse(options.body);
    const prompt = request.messages?.[1]?.content || request.input?.[1]?.content?.[0]?.text;
    const actionId = JSON.parse(prompt).candidates[0].actionId;
    return {
      ok: true,
      status: 200,
      json: async () => ({ choices: [{ message: { content: JSON.stringify({ actionId, confidence: 0.8 }) } }] })
    };
  }
});
const delayedDecision = await withSeededSimulationGlobals(16, () => delayedProvider.chooseAction({
  botBrain: 'ai',
  gameId: 'virtual-clock-provider-latency',
  candidates: [{ id: 'roll', kind: 'roll', score: 1 }, { id: 'build:1', kind: 'build', score: 0, cost: 100 }]
}));
assert.ok(delayedDecision.latencyMs >= 10, 'AI provider latency uses elapsed wall time, not the frozen simulation clock');

// 30 steps: the stub is only asked at real decisions, and the first one falls after step 10.
const first = await simulateBotMatch({ seed: 7123, policyBySeat: policies, stepLimit: 30, captureTrace: true });
const replay = await simulateBotMatch({ seed: 7123, policyBySeat: policies, stepLimit: 30, captureTrace: true });
assert.deepEqual(replay.decisionTrace, first.decisionTrace, 'same seed and policies reproduce the decision trace');
const firstLegality = first.legalityByPolicy?.first;
assert.ok(firstLegality, 'match output includes an explicit legality metric for each policy');
assert.ok(firstLegality.actionAttempts > 0, 'authoritative action attempts are counted');
assert.equal(firstLegality.legalActions + firstLegality.illegalActions + firstLegality.unclassifiedActions, firstLegality.actionAttempts);
assert.equal(typeof firstLegality.legalityRate, 'number');
assert.equal(first.ended, false);
assert.equal(first.stepLimitReached, true);
assert.equal(first.completed, false, 'a step-limited match is censored rather than treated as completed');
assert.ok(Number.isFinite(first.runtimeMs));
assert.equal(first.strategyMetricsByPolicy.first.providerCalls, 0);
assert.ok(first.strategyMetricsByPolicy.second.providerCalls > 0, 'AI stub calls are attributed to its policy');
assert.equal(typeof first.marketPnlByPolicy.first, 'number');
assert.equal(typeof first.strategyMetricsByPolicy.second.maxAuctionBidPremium, 'number');

const tournament = await runBotTournament({
  seeds: [9],
  policySets: [policies],
  seatRotations: [0, 1],
  boardVariants: ['standard-40'],
  stepLimit: 1
});
assert.equal(tournament.matches.length, 2);
assert.equal(tournament.incompleteCount, 2, 'capped matches count as incomplete');
assert.equal(tournament.completedCount, 0, 'capped matches do not count as wins');
assert.deepEqual(tournament.matches.map(match => match.policyBySeat), [['first', 'second'], ['second', 'first']]);
assert.equal(tournament.policyOutcomes.first.legality.actionAttempts,
  tournament.matches.reduce((sum, match) => sum + match.legalityByPolicy.first.actionAttempts, 0),
  'campaign legality metrics aggregate the underlying match action results');
assert.ok(tournament.matches.every(match => match.winnerPolicyId === null));
assert.ok(tournament.matches.every(match => match.stalls === 0));

const shadowStub = new AiAdvisor({
  apiKey: 'evaluation-only-key',
  shadow: true,
  fetchImpl: async (_url, options) => {
    const body = JSON.parse(options.body);
    const providerContext = JSON.parse(body.messages[1].content);
    // An auction bid must carry a legal amount or the reply is invalid and trips the breaker.
    const picked = providerContext.candidates[0];
    const amount = stubBidAmount(picked);
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: JSON.stringify({ actionId: picked.actionId, confidence: 0.75, reasonCode: 'best-value', ...(amount == null ? {} : { parameters: { amount } }) }) } }] }) };
  }
});
const shadowPolicy = createBotPolicy('shadow-eval', { brain: 'ai', advisor: shadowStub });
// The shadow advisor is only asked at real decisions (not a lone roll), which take longer to reach.
const shadowMatch = await simulateBotMatch({ seed: 611, policyBySeat: [shadowPolicy, createBotPolicy('shadow-control')], stepLimit: 150, captureShadowTrace: true });
assert.ok(shadowMatch.shadowTrace.length > 0);
for (const entry of shadowMatch.shadowTrace) {
  assert.equal(typeof entry.actionKind, 'string');
  assert.equal(typeof entry.deterministicActionKind, 'string');
  assert.equal(typeof entry.agreement, 'boolean');
  assert.ok(entry.candidateCoverage.totalCount >= entry.candidateCoverage.sentCount);
  assert.equal(typeof entry.provider, 'string');
  assert.equal(typeof entry.model, 'string');
  assert.equal(typeof entry.promptVersion, 'string');
  assert.equal(typeof entry.fallback, 'boolean');
  assert.equal(typeof entry.latencyMs, 'number');
  assert.ok(entry.linkedOutcome && typeof entry.linkedOutcome.ended === 'boolean');
  const serializedTrace = JSON.stringify(entry);
  for (const field of ['actionId', 'candidateIds', 'playerId', 'accountId', 'socketId', 'promptText', 'reasoning']) {
    assert.equal(Object.hasOwn(entry, field), false, `shadow evaluation must not expose ${field}`);
    assert.equal(serializedTrace.includes('private-player'), false);
  }
}
const shadowTournament = await runBotTournament({
  seeds: [612],
  policySets: [[shadowPolicy, createBotPolicy('shadow-aggregate-control')]],
  seatRotations: [0],
  stepLimit: 100,
  captureShadowTrace: true
});
const aggregateShadow = shadowTournament.shadowEvaluationSummary['shadow-eval'];
assert.ok(aggregateShadow.decisions > 0);
assert.ok(aggregateShadow.aggregatePolicyOutcome);
assert.equal(aggregateShadow.aggregatePolicyOutcome.matches, 1);
assert.equal(typeof aggregateShadow.agreementRate, 'number');
assert.ok(Object.keys(aggregateShadow.actionKinds).length > 0);

const randomLegalAdvisor = createDefaultPolicySet().find(policy => policy.policyId === 'random-legal').advisor;
const realRandomInt = (await import('node:crypto')).default.randomInt;
let sharedRandomDraw = 0;
(await import('node:crypto')).default.randomInt = (min, max) => min + (sharedRandomDraw++ % (max - min));
let rotatedRandomChoices;
try {
  rotatedRandomChoices = await Promise.all([0, 1, 2].map(seatRotation => randomLegalAdvisor.chooseAction({
    candidates: [{ id: 'first' }, { id: 'second' }, { id: 'third' }],
    simulationSeed: 812,
    policyId: 'random-legal',
    policyDecisionIndex: 7,
    seatRotation
  })));
} finally {
  (await import('node:crypto')).default.randomInt = realRandomInt;
}
assert.equal(new Set(rotatedRandomChoices.map(decision => decision.actionId)).size, 1,
  'random-legal chooses the same action for a policy decision index across seat rotations');

const tile = { index: 1, ownerId: 'player-a', mortgaged: false, houseCount: 0, equityShares: [] };
const fingerprintGame = {
  currentPlayerId: 'player-a',
  hasRolled: false,
  awaitingEndTurn: false,
  extraRollPending: false,
  roundNumber: 1,
  auction: { active: true, currentPlayerId: 'player-b', highestBid: 10, highestBidderId: 'player-b' },
  marketQuotes: { ACME: 10 },
  surpriseDeck: ['hidden-a', 'hidden-b'],
  getTile: index => index === 1 ? tile : null,
  players: [{ id: 'player-a', cash: 500, position: 1, properties: [1], bankrupt: false, inJail: false, jailTurns: 0, marketPositions: { ACME: 1 } }]
};
const unchangedFingerprint = stateFingerprint(fingerprintGame);
assert.equal(stateFingerprint(fingerprintGame), unchangedFingerprint, 'an unchanged decision state has a stable fingerprint');
tile.houseCount += 1;
assert.notEqual(stateFingerprint(fingerprintGame), unchangedFingerprint, 'property development changes the fingerprint');
tile.houseCount -= 1;
tile.mortgaged = true;
assert.notEqual(stateFingerprint(fingerprintGame), unchangedFingerprint, 'mortgage changes the fingerprint');
tile.mortgaged = false;
fingerprintGame.players[0].marketPositions.ACME += 1;
assert.notEqual(stateFingerprint(fingerprintGame), unchangedFingerprint, 'market holdings change the fingerprint');
fingerprintGame.players[0].marketPositions.ACME -= 1;
fingerprintGame.currentPlayerId = 'player-b';
assert.notEqual(stateFingerprint(fingerprintGame), unchangedFingerprint, 'turn ownership changes the fingerprint');
fingerprintGame.currentPlayerId = 'player-a';
fingerprintGame.auction.highestBid += 1;
assert.notEqual(stateFingerprint(fingerprintGame), unchangedFingerprint, 'auction state changes the fingerprint');
fingerprintGame.auction.highestBid -= 1;
fingerprintGame.surpriseDeck.reverse();
assert.equal(stateFingerprint(fingerprintGame), unchangedFingerprint, 'hidden deck order is excluded from the strategy fingerprint');

// A stable dictionary ordering must not hide an order change in the payable
// queue. These JSON snapshots are also the simulator's stall-detection inputs.
const orderedFingerprint = {
  ...fingerprintGame,
  pendingPayment: { playerId: 'player-a', creditorId: null, amountRemaining: 25 },
  pendingPaymentQueue: [
    { payment: { playerId: 'player-b', creditorId: 'player-a', amountRemaining: 10 } },
    { payment: { playerId: 'player-a', creditorId: 'player-b', amountRemaining: 15 } },
  ],
  marketQuotes: { ZULU: 15, ALPHA: 10 },
  marketShortInventory: { ZULU: 3, ALPHA: 7 },
  globalEvent: { id: 'city-election', phase: 'voting', votes: { 'player-b': 'low-tax', 'player-a': 'bank-first' } },
};
const stableDecisionState = stateFingerprint(orderedFingerprint);
assert.equal(stableDecisionState, stateFingerprint({
  ...orderedFingerprint,
  marketQuotes: { ALPHA: 10, ZULU: 15 },
  marketShortInventory: { ALPHA: 7, ZULU: 3 },
  globalEvent: { ...orderedFingerprint.globalEvent, votes: { 'player-a': 'bank-first', 'player-b': 'low-tax' } },
}), 'different insertion orders in visible dictionaries describe the same decision state');
assert.notEqual(stableDecisionState, stateFingerprint({
  ...orderedFingerprint, pendingPaymentQueue: orderedFingerprint.pendingPaymentQueue.toReversed()
}), 'reordering pending obligations changes the visible decision state');
const publicContextRoom = createSimulationRoom({ settings: { seatCount: 2 } });
const publicBot = publicContextRoom.game.players[0];
const publicContextBefore = buildBotStrategicContext(publicContextRoom.game, publicBot, 'pre-roll', 1);
publicContextRoom.game.surpriseDeck.reverse();
publicContextRoom.game.treasureDeck.reverse();
assert.deepEqual(buildBotStrategicContext(publicContextRoom.game, publicBot, 'pre-roll', 1), publicContextBefore,
  'hidden card order never changes policy input');

const stratifiedPolicies = ['left', 'right', 'control-c', 'control-d'].map(policyId => createBotPolicy(policyId));
const stratifiedTournament = await runBotTournament({
  seeds: [23],
  policySets: [
    stratifiedPolicies.slice(0, 3),
    [stratifiedPolicies[0], stratifiedPolicies[1], stratifiedPolicies[3]]
  ],
  seatRotations: [0, 1, 2],
  stepLimit: 1
});
for (const [key, control] of [['left:right:vs:control-c', 'control-c'], ['left:right:vs:control-d', 'control-d']]) {
  const stratum = stratifiedTournament.pairedDifferences[key];
  assert.equal(stratum.pairs, 3, `${key} includes every seat rotation`);
  const rows = stratifiedTournament.matches.filter(match => match.policyBySeat.includes('left')
    && match.policyBySeat.includes('right')
    && match.policyBySeat.includes(control));
  assert.deepEqual(rows.map(match => match.seatRotation).sort(), [0, 1, 2]);
  assert.ok(rows.every(match => match.policyBySeat.filter(id => id !== 'left' && id !== 'right').join() === control));
}

const difficultyPolicy = (brain, difficulty) => createBotPolicy(`${brain}-${difficulty}`, {
  brain,
  difficulty,
  ...(brain === 'ai' ? { advisor: defaultAiStub } : {})
});
const mixedDifficultyTournament = await runBotTournament({
  seeds: [9271],
  policySets: [
    [difficultyPolicy('no-ai', 'house'), difficultyPolicy('ai', 'table'), difficultyPolicy('no-ai', 'expert')],
    [difficultyPolicy('ai', 'house'), difficultyPolicy('no-ai', 'table'), difficultyPolicy('ai', 'expert')]
  ],
  seatRotations: [0],
  stepLimit: 2
});
assert.equal(mixedDifficultyTournament.matches.length, 2);
for (const match of mixedDifficultyTournament.matches) {
  assert.equal(match.censored, true, 'short matches remain step-limited/censored');
  for (const policyId of match.policyBySeat) {
    assert.ok(match.strategyMetricsByPolicy[policyId]);
    assert.ok(match.policyConfiguration[policyId]);
  }
}
assert.equal(mixedDifficultyTournament.matches[0].policyConfiguration['no-ai-house'].difficulty, 'house');
assert.equal(mixedDifficultyTournament.matches[0].policyConfiguration['ai-table'].brain, 'ai');

const ledgerRoom = createSimulationRoom({ settings: { seatCount: 2, market: true } });
const marketPlayer = ledgerRoom.game.players[0];
marketPlayer.cash = 100;
marketPlayer.marketPositions = { brazil: { quantity: 1, averageCost: 102, realizedPnl: 15 } };
ledgerRoom.game.marketQuotes = { ...ledgerRoom.game.marketQuotes, brazil: 120 };
ledgerRoom.game.marketLedger = [
  { playerId: marketPlayer.id, instrumentId: 'brazil', side: 'sell', quantity: 1, quote: 120, fee: 3 },
  { playerId: marketPlayer.id, instrumentId: 'brazil', side: 'buy', quantity: 2, quote: 100, fee: 4 }
];
const markedWorth = playerNetWorth(ledgerRoom.game, marketPlayer);
assert.equal(markedWorth, 220, 'market holdings contribute their current shared quote to match worth');
const ledgerResult = buildMatchResult(ledgerRoom, {
  seed: 1001,
  policyBySeat: [createBotPolicy('market-a'), createBotPolicy('market-b')],
  steps: 1,
  stepLimit: 1
});
assert.equal(ledgerResult.marketPnlByPolicy['market-a'], 33, 'market P&L includes realized sales, fees, and remaining holdings');

// Buildings count toward tournament net worth. A developed Brown set
// (4 houses, then a hotel stored as houseCount 5) must outrank an equal-cash
// bare Light Blue pair; the old tileAssetValue counted buildings as $0.
const developedGame = createSimulationRoom({ settings: { seatCount: 2 } }).game;
const [developedOwner, bareOwner] = developedGame.players;
for (const player of [developedOwner, bareOwner]) {
  player.cash = 1000;
  player.bankLoan = null;
  player.marketPositions = {};
}
developedOwner.properties = [1, 3];
bareOwner.properties = [6, 8];
for (const index of developedOwner.properties) developedGame.getTile(index).ownerId = developedOwner.id;
for (const index of bareOwner.properties) developedGame.getTile(index).ownerId = bareOwner.id;
developedGame.getTile(1).houseCount = 4;
developedGame.getTile(3).houseCount = 5;
const brownHouseCost = developedGame.getPropertyHouseCost(developedGame.getTile(1));
assert.equal(playerNetWorth(developedGame, developedOwner), 1000 + 60 + 60 + Math.floor(4 * brownHouseCost / 2) + Math.floor(5 * brownHouseCost / 2),
  'houses and the hotel count at half their build cost');
assert.ok(playerNetWorth(developedGame, developedOwner) > playerNetWorth(developedGame, bareOwner),
  'a developed Brown set outranks an equal-cash bare Light Blue pair');

const reportingSummary = buildTournamentSummary([{
  ended: true,
  completed: false,
  censored: false,
  winnerPolicyId: null,
  policyBySeat: ['reporting'],
  placementsByPolicy: { reporting: 1 },
  netWorthByPolicy: { reporting: 1000 },
  bankruptciesByPolicy: { reporting: 0 },
  legalityByPolicy: { reporting: { actionAttempts: 2, legalActions: 2, illegalActions: 0, unclassifiedActions: 0 } },
  strategyMetricsByPolicy: { reporting: { providerCalls: 2, auctionBidCount: 1, auctionBidPremiumTotal: 0, maxAuctionBidPremium: 0, auctionBidFacePremiumTotal: 40, maxAuctionBidFacePremium: 40, completedTrades: 1, completedGroupsLost: 1, opponentGroupsBroken: 0, marketPnl: 15 } },
  marketPnlByPolicy: { reporting: 15 },
  liveAiCalls: 2,
  liveAiCapExhaustions: 0,
  liveAiFallbacks: 0,
  liveAiCallCapReached: false,
  liveAiStatus: 'within-call-cap'
}], ['reporting']);
assert.equal(reportingSummary.completedCount, 0, 'an ended match without a winner is not a completed result');
assert.equal(reportingSummary.incompleteCount, 1);
assert.equal(reportingSummary.policyOutcomes.reporting.completed, 0);
assert.equal(reportingSummary.strategyMetricsByPolicy.reporting.providerCalls, 2);
assert.equal(reportingSummary.strategyMetricsByPolicy.reporting.auctionBidFacePremiumTotal, 40);
assert.equal(reportingSummary.strategyMetricsByPolicy.reporting.completedGroupsLost, 1);
assert.equal(reportingSummary.strategyMetricsByPolicy.reporting.marketPnl, 15);

// The documented COUNT knob must run seeds 1..COUNT, and an empty or
// blank SEEDS must not be read as seed 0.
const cliRuns = [];
const runCli = env => runTournamentCli({
  runBotTournament: async options => {
    cliRuns.push(options);
    return { matches: [] };
  },
  createCappedFetch: tournamentApi.createCappedFetch,
  env,
  write: () => {},
});
await runCli({ POORUP_BOT_EVAL_COUNT: '2' });
assert.deepEqual(cliRuns.at(-1).seeds, [1, 2], 'POORUP_BOT_EVAL_COUNT alone runs seeds 1 through COUNT');
await runCli({ POORUP_BOT_EVAL_COUNT: '3', POORUP_BOT_EVAL_SEEDS: '   ' });
assert.deepEqual(cliRuns.at(-1).seeds, [1, 2, 3], 'a blank POORUP_BOT_EVAL_SEEDS is treated as unset');
await runCli({ POORUP_BOT_EVAL_COUNT: '5', POORUP_BOT_EVAL_SEEDS: '0, 42,' });
assert.deepEqual(cliRuns.at(-1).seeds, [0, 42], 'an explicit seed list is used as given, ignoring empty entries');
await assert.rejects(runCli({ POORUP_BOT_EVAL_COUNT: '2', POORUP_BOT_EVAL_SEEDS: '7,seven' }), /POORUP_BOT_EVAL_SEEDS/,
  'a malformed explicit seed list fails loudly instead of silently dropping entries');
await assert.rejects(runCli({ POORUP_BOT_EVAL_SEEDS: '4294967296' }), /POORUP_BOT_EVAL_SEEDS/,
  'a seed outside the unsigned 32-bit range is rejected instead of being truncated');

// The CLI validates an injected environment, so the default advisor has to
// read the same one instead of the ambient process environment.
const cliEnvRuns = [];
const runCliWithEnv = env => runTournamentCli({
  runBotTournament: async options => { cliEnvRuns.push(options); return { matches: [] }; },
  createCappedFetch: tournamentApi.createCappedFetch,
  env,
  write: () => {},
});
await runCliWithEnv({ POORUP_AI_MODEL: 'policy-cli-model' });
const cliStubPolicy = cliEnvRuns.at(-1).policySets.flat().find(policy => policy.policyId === 'ai-stub');
assert.equal(cliStubPolicy.createAdvisor().model, 'policy-cli-model',
  'the CLI environment reaches the default advisor');

// Exercise the explicit provider opt-in with fake collaborators only: no
// actual callback is made to an advisor endpoint and the key is not real.
const cliCapInputs = [];
const offlineTracker = { maxCalls: 2, calls: 1, fetchImpl: () => { throw new Error('test must not fetch'); } };
const cliWrites = [];
const cliProviderFixture = env => runTournamentCli({
  env,
  createCappedFetch: options => { cliCapInputs.push(options); return offlineTracker; },
  runBotTournament: async ({ callCapTracker }) => {
    assert.equal(callCapTracker, env.POORUP_BOT_LIVE_AI === '1' ? offlineTracker : null);
    return { matches: [{ stepLimit: 37 }], strategyMetricsByPolicy: { 'ai-stub': { providerCalls: 6 } } };
  },
  write: value => cliWrites.push(JSON.parse(value)),
});
await cliProviderFixture({ POORUP_BOT_LIVE_AI: 'true' });
assert.equal(cliCapInputs.length, 0, 'only 1 opts the CLI into live tracking');
assert.deepEqual([cliWrites.at(-1).liveAi, cliWrites.at(-1).actualCalls, cliWrites.at(-1).stepLimit], [false, 6, 37]);
await assert.rejects(cliProviderFixture({ POORUP_BOT_LIVE_AI: '1' }),
  /Live AI requires POORUP_BOT_LIVE_AI_MAX_CALLS to be a positive integer/);
await assert.rejects(cliProviderFixture({ POORUP_BOT_LIVE_AI: '1', POORUP_BOT_LIVE_AI_MAX_CALLS: '2' }),
  /Live AI requires POORUP_AI_API_KEY or DEEPSEEK_API_KEY/);
assert.equal(cliCapInputs.length, 0, 'invalid opt-ins never create a transport');
await cliProviderFixture({
  POORUP_BOT_LIVE_AI: '1', POORUP_BOT_LIVE_AI_MAX_CALLS: '2', DEEPSEEK_API_KEY: 'synthetic-only'
});
assert.equal(cliCapInputs.length, 1);
assert.deepEqual(cliCapInputs[0], { maxCalls: 2, fetchImpl: globalThis.fetch });
assert.deepEqual([cliWrites.at(-1).liveAi, cliWrites.at(-1).liveCallCap, cliWrites.at(-1).actualCalls], [true, 2, 1]);

// The tournament reports and orders seats on the canonical net worth
// (netWorth.js): short-default debt counts against a seat's worth.
const canonicalRoom = createSimulationRoom({ settings: { seatCount: 2 } });
const [debtSeat] = canonicalRoom.game.players;
for (const player of canonicalRoom.game.players) {
  player.cash = 1000;
  player.bankLoan = null;
  player.marketPositions = {};
  player.properties = [];
}
debtSeat.shortDefaultDebt = 400;
const canonicalResult = buildMatchResult(canonicalRoom, {
  seed: 1,
  policyBySeat: [createBotPolicy('debt-seat'), createBotPolicy('solvent-seat')],
  steps: 1,
  stepLimit: 1
});
assert.equal(canonicalResult.netWorthByPolicy['debt-seat'], 600,
  'short default debt counts against the canonical net worth');
assert.equal(canonicalResult.placementsByPolicy['solvent-seat'], 1,
  'the solvent seat is placed first');
assert.equal(canonicalResult.placementsByPolicy['debt-seat'], 2,
  'the seat in debt is placed below the solvent seat');

console.log('bot policy tournament: determinism, rotation, censoring, seeded restoration passed');

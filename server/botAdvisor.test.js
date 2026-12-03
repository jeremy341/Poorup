// Provider seam tests: AI is preferred when available, but every failure mode
// must return a deterministic decision without delaying the room.
import assert from 'node:assert/strict';
import { createBotAdvisor, AiAdvisor, DeepSeekAdvisor, DeterministicAdvisor, shortlistAdvisorCandidates } from './botAdvisor.js';
import { BOT_CONTEXT_VERSION } from './botStrategicContext.js';

const candidates = [
  { id: 'roll', kind: 'roll', score: 0, risk: 0 },
  { id: 'build:1', kind: 'build', score: 30, risk: 0.2, cost: 100 }
];

function providerAction(options, kind = null) {
  const body = JSON.parse(options.body);
  const userPrompt = body.messages?.[1]?.content || body.input?.[1]?.content?.[0]?.text;
  const sent = JSON.parse(userPrompt).candidates;
  return (kind ? sent.find(candidate => candidate.kind === kind) : sent[0]).actionId;
}

const deterministic = new DeterministicAdvisor();
const localDecision = await deterministic.chooseAction({ candidates, personality: 'builder', botDifficulty: 'table' });
assert.equal(localDecision.provider, 'deterministic');
assert.equal(localDecision.fallback, true);
assert.equal(localDecision.actionId, 'build:1');
const unsupportedCannotWin = await deterministic.chooseAction({
  contextVersion: BOT_CONTEXT_VERSION,
  botBrain: 'no-ai',
  botDifficulty: 'table',
  gameId: 'unsupported-candidate',
  decisionSequence: 1,
  board: [{ index: 0, type: 'other', ownerSeat: 'bank', price: 0, rent: 0, houseCount: 0, mortgaged: false }],
  botState: { position: 0, cash: 500, properties: [], marketPositions: {}, contracts: [], casino: { net: 0 } },
  rulesDigest: { cards: {}, globalEvents: { activeEffects: {} }, purchaseReserve: 120 },
  candidates: [
    { id: 'unsupported-high-static-score', kind: 'unknown-action', score: 10_000 },
    { id: 'roll', kind: 'roll', score: 0 }
  ]
});
assert.equal(unsupportedCannotWin.actionId, 'roll', 'an unsupported action cannot beat a projected legal pass on a static score');

const intentAdvisor = new AiAdvisor({ apiKey: 'test-key', fetchImpl: async () => ({ ok: false, status: 500 }) });
const bidIntent = [{
  actionId: 'act-01',
  kind: 'auction-bid',
  parameterRanges: { amount: { type: 'integer', minimum: 120, maximum: 950 } }
}];
const advisorPayload = value => ({ choices: [{ message: { content: JSON.stringify(value) } }] });
assert.deepEqual(intentAdvisor.parseAdvisorPayload(advisorPayload({
  actionId: 'act-01', parameters: { amount: 740 }, confidence: 0.8
}), bidIntent, 'chat'), {
  actionId: 'act-01', parameters: { amount: 740 }, confidence: 0.8, reasonCode: 'advisor', fallback: false
});
assert.equal(intentAdvisor.parseAdvisorPayload(advisorPayload({ actionId: 'act-01', confidence: 0.8 }), bidIntent, 'chat'), null,
  'an intent with a required amount cannot be accepted without its parameter');
for (const parameters of [{ amount: 740.5 }, { amount: 951 }, { amount: 119 }, { amount: 740, cash: 1 }]) {
  assert.equal(intentAdvisor.parseAdvisorPayload(advisorPayload({ actionId: 'act-01', parameters, confidence: 0.8 }), bidIntent, 'chat'), null,
    `invalid advisor parameters are rejected: ${JSON.stringify(parameters)}`);
}
assert.equal(intentAdvisor.parseAdvisorPayload(advisorPayload({ actionId: 'act-99', confidence: 0.8 }), bidIntent, 'chat'), null,
  'unknown action tokens are rejected');

let calls = 0;
let requestBody = null;
const ai = new DeepSeekAdvisor({
  apiKey: 'test-key',
  fetchImpl: async (_url, options) => {
    calls += 1;
    requestBody = JSON.parse(options.body);
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: JSON.stringify({ actionId: providerAction(options, 'roll'), confidence: 0.9, reasonCode: 'preserve-cash' }) } }] }) };
  }
});
const aiDecision = await ai.chooseAction({
  candidates,
  personality: 'survivor',
  botBrain: 'auto',
  gameId: 'g-ai',
  botId: 'private-seat-id',
  phase: 'pre-roll',
  roundNumber: 4,
  contextVersion: BOT_CONTEXT_VERSION,
  botState: { cash: 1000, propertyCount: 2, bankLoanStatus: null },
  opponentSummaries: [{ seat: 'player', cashBand: 'steady', propertyCount: 1 }],
  turn: { currentSeat: 'self', hasRolled: false },
  board: [{ index: 0, type: 'start', ownerSeat: 'bank' }],
  obligations: { payment: null },
  rulesDigest: { version: 'bot-policy-v2', boardSize: 40 },
  activeEvent: null,
  marketQuotes: { brazil: 120 },
  marketQuoteHistory: [{ round: 4, eventId: null, quotes: { brazil: 100 } }, { round: 5, eventId: 'market-rally', quotes: { brazil: 120 } }],
  decisionSequence: 1,
  ruleVersion: 'bot-policy-v1'
});
assert.equal(aiDecision.provider, 'ai');
assert.equal(aiDecision.fallback, false);
assert.equal(aiDecision.actionId, 'roll');
assert.equal(aiDecision.model, 'deepseek-v4-flash');
assert.equal(calls, 1);
const promptContext = JSON.parse(requestBody.messages[1].content);
assert.equal(promptContext.phase, 'pre-roll');
assert.equal(promptContext.roundNumber, 4);
assert.equal(promptContext.botState.cash, 1000);
assert.equal(promptContext.contextVersion, BOT_CONTEXT_VERSION);
assert.equal(promptContext.rulesDigest.boardSize, 40);
assert.equal(promptContext.marketQuotes.brazil, 120);
assert.equal(promptContext.marketQuoteHistory.length, 2);
assert.equal(promptContext.marketQuoteHistory[1].event, 'market-rally');
assert.equal(promptContext.turn.currentSeat, 'self');
assert.equal(promptContext.planningHorizon, 1);
assert.equal('personality' in promptContext, false, 'the advisor receives no behavioral personality field');
const intentPrompt = JSON.parse(intentAdvisor.advisorUserPrompt({
  phase: 'auction',
  botDifficulty: 'expert',
  candidates: [{ id: 'auction:bid', kind: 'auction-bid', amount: 120, parameterRanges: { amount: { type: 'integer', minimum: 120, maximum: 950 } } }]
}));
assert.deepEqual(intentPrompt.candidates[0].parameterRanges.amount, { type: 'integer', minimum: 120, maximum: 950 });
assert.match(promptContext.candidates[0].actionId, /^act-\d{2}$/);
assert.equal(promptContext.candidateCoverage.totalCount, 2);
assert.equal(promptContext.candidateCoverage.omittedCount, 0);
assert.equal(typeof promptContext.strategicSummary.rentExposure, 'number');
assert.deepEqual(promptContext.recentDecisions, []);
assert.deepEqual(promptContext.decisionMemory, { decisions: 0, successes: 0, failures: 0, actionRates: [], phaseRates: [] });
// Scores are marginal to standing still, so the projected roll (0) does not rank
// above the unsupported build's curated score; find the projected entry.
const projectedPrompt = promptContext.candidates.find(candidate => candidate.projectionStatus === 'projected');
assert.ok(projectedPrompt, 'the shortlist carries a projected planner evaluation');
assert.equal(projectedPrompt.planningHorizon, 1);
assert.equal(Number.isFinite(projectedPrompt.futureScore), true);
assert.equal(Number.isFinite(projectedPrompt.projectedLiquidity), true);
assert.equal(Number.isFinite(projectedPrompt.expectedCashFlow), true);
assert.equal(Object.prototype.hasOwnProperty.call(promptContext, 'botId'), false);
assert.equal(Object.prototype.hasOwnProperty.call(promptContext, 'gameId'), false);

const privateActionId = 'trade:player-stable-9f4b:tile-1';
const privateOfferId = 'offer-stable-a72c';
const privatePlayerId = 'player-stable-9f4b';
const privateTableTalk = 'private-table-talk-8d3c';
let privateRequestBody = null;
const privateAdvisor = new AiAdvisor({
  apiKey: 'provider-secret-4a2f',
  fetchImpl: async (_url, options) => {
    privateRequestBody = JSON.parse(options.body);
    const sentContext = JSON.parse(privateRequestBody.messages[1].content);
    return {
      ok: true,
      status: 200,
      json: async () => ({ choices: [{ message: { content: JSON.stringify({
        actionId: sentContext.candidates[0].actionId,
        confidence: 0.8,
        reasonCode: 'best-value'
      }) } }] })
    };
  }
});
const privateDecision = await privateAdvisor.chooseAction({
  candidates: [
    {
      id: privateActionId,
      kind: 'trade',
      toPlayerId: privatePlayerId,
      score: 20,
      risk: 0.2,
      offer: { id: privateOfferId, toPlayerId: privatePlayerId, requestCash: 100 }
    },
    { id: 'chat:private-player-stable-9f4b', kind: 'chat', text: privateTableTalk, score: 1, risk: 0 }
  ],
  botBrain: 'ai',
  gameId: 'private-game-13d7',
  botId: 'private-seat-82bd',
  phase: 'pre-roll',
  recentDecisions: [{ phase: 'trade', actionId: 'contract:player-stable-9f4b' }],
  decisionMemory: {
    decisions: 1,
    successes: 1,
    failures: 0,
    actionRates: [{ actionId: 'sell:player-stable-9f4b', attempts: 1, successes: 1 }],
    phaseRates: []
  },
  credentials: 'provider-secret-4a2f',
  hiddenDeckOrder: ['hidden-card-order-135a']
});
const serializedPrivateRequest = JSON.stringify(privateRequestBody);
for (const privateValue of [privateActionId, privateOfferId, privatePlayerId, privateTableTalk,
  'private-game-13d7', 'private-seat-82bd', 'provider-secret-4a2f', 'hidden-card-order-135a']) {
  assert.equal(serializedPrivateRequest.includes(privateValue), false, `provider payload must omit ${privateValue}`);
}
assert.equal(privateDecision.provider, 'ai');
assert.equal(privateDecision.actionId, privateActionId, 'the opaque response token maps back to the internal live candidate');
const privatePromptContext = JSON.parse(privateRequestBody.messages[1].content);
assert.equal(privatePromptContext.candidates[0].actionId === privateActionId, false);
assert.equal(Object.hasOwn(privatePromptContext.candidates[0], 'offer'), false);
assert.equal(Object.hasOwn(privatePromptContext.candidates[0], 'toPlayerId'), false);
assert.equal(Object.hasOwn(privatePromptContext.candidates[1], 'text'), false);

const manyCandidates = Array.from({ length: 64 }, (_, index) => ({
  id: `candidate-${index}`,
  kind: index === 63 ? 'sell' : index === 62 ? 'unmortgage' : index === 61 ? 'contract-propose' : 'build',
  score: index === 63 ? 10_000 : index === 62 ? 9_000 : index === 61 ? -500 : 100 - index,
  risk: 0.1
}));
const shortlisted = shortlistAdvisorCandidates(manyCandidates, new Map(), { phase: 'payment', maxCandidates: 32 });
assert.deepEqual(Object.keys(shortlisted).sort(), ['candidates', 'omittedByKind', 'omittedCount', 'totalCount']);
assert.equal(shortlisted.totalCount, 64);
assert.equal(shortlisted.candidates.length, 32);
assert.ok(shortlisted.candidates.some(candidate => candidate.id === 'candidate-63'));
assert.ok(shortlisted.candidates.some(candidate => candidate.id === 'candidate-62'));
assert.ok(shortlisted.candidates.some(candidate => candidate.id === 'candidate-61'), 'a lower-ranked contract family survives family coverage');
assert.equal(shortlisted.omittedCount, 32);
assert.deepEqual(shortlisted.omittedByKind, { build: 32 });
const rescueShortlist = shortlistAdvisorCandidates([
  ...Array.from({ length: 40 }, (_, index) => ({ id: `build-${index}`, kind: 'build', score: 100 - index })),
  { id: 'bankruptcy-terminal', kind: 'bankruptcy', score: -10_000 }
], new Map(), { phase: 'payment', maxCandidates: 32 });
assert.ok(rescueShortlist.candidates.some(candidate => candidate.id === 'bankruptcy-terminal'));
const phaseRescues = shortlistAdvisorCandidates([
  ...Array.from({ length: 40 }, (_, index) => ({ id: `debt:sell:${index}`, kind: 'choice', choiceId: `sell:${index}`, score: 100 - index })),
  { id: 'debt:loan', kind: 'choice', choiceId: 'loan', score: -100 },
  { id: 'debt:bankruptcy', kind: 'choice', choiceId: 'bankruptcy', score: -1_000 }
], new Map(), { phase: 'payment', maxCandidates: 32 });
assert.ok(phaseRescues.candidates.some(candidate => candidate.id === 'debt:loan'));
assert.ok(phaseRescues.candidates.some(candidate => candidate.id === 'debt:bankruptcy'));
assert.equal(phaseRescues.candidates.length, 32);
const evaluatedOrder = shortlistAdvisorCandidates([
  { id: 'raw-high', kind: 'build', score: 1_000 },
  { id: 'shared-eval-high', kind: 'trade', score: 1 }
], new Map([['raw-high', { score: 1 }], ['shared-eval-high', { score: 2 }]]), { phase: 'trade' });
assert.equal(evaluatedOrder.candidates[0].id, 'shared-eval-high');
assert.equal(shortlistAdvisorCandidates(manyCandidates, new Map(), { maxCandidates: 0 }).candidates.length, 0);
for (const count of [0, 32, 33, 60]) {
  const result = shortlistAdvisorCandidates(manyCandidates.slice(0, count), new Map(), { phase: 'pre-roll', maxCandidates: 32 });
  assert.equal(result.totalCount, count);
  assert.equal(result.omittedCount, Math.max(0, count - 32));
}

const omittedLegalId = 'legal-but-not-shortlisted';
const omittedCandidates = Array.from({ length: 33 }, (_, index) => ({
  id: index === 32 ? omittedLegalId : `legal-${index}`,
  kind: 'build',
  score: 100 - index
}));
let omittedPrompt = null;
const omittedProvider = new AiAdvisor({
  apiKey: 'test-key',
  fetchImpl: async (_url, options) => {
    const body = JSON.parse(options.body);
    omittedPrompt = JSON.parse(body.messages[1].content);
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: JSON.stringify({ actionId: omittedLegalId, confidence: 0.8 }) } }] }) };
  }
});
const omittedDecision = await omittedProvider.chooseAction({ candidates: omittedCandidates, botBrain: 'ai', gameId: 'omitted-id-case' });
assert.equal(omittedPrompt.candidates.length, 32);
assert.equal(omittedPrompt.candidates.some(candidate => candidate.actionId === omittedLegalId), false);
assert.equal(omittedDecision.fallbackReason, 'invalid-response');

let releaseReconfiguredResponse;
const reconfigured = new AiAdvisor({
  apiKey: 'test-key',
  fetchImpl: async () => new Promise(resolve => { releaseReconfiguredResponse = resolve; })
});
const pendingReconfiguration = reconfigured.chooseAction({ candidates, botBrain: 'ai', gameId: 'provider-reconfigured' });
while (!releaseReconfiguredResponse) await Promise.resolve();
reconfigured.configureProvider({ apiKey: 'replacement-key', model: 'replacement-model' });
releaseReconfiguredResponse({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: '{"actionId":"act-01","confidence":0.8}' } }] }) });
assert.equal((await pendingReconfiguration).fallbackReason, 'provider-reconfigured');

// A provider that was reconfigured while the answer was in flight is not a
// failure of the new connection: the answer is dropped, the health of the new
// provider is untouched, and the decision is not billed.
let releaseMidFlight;
let midFlightCalls = 0;
const midFlight = new AiAdvisor({
  apiKey: 'test-key',
  maxDecisionsPerGame: 1,
  fetchImpl: async (_url, options) => {
    midFlightCalls += 1;
    if (midFlightCalls === 1) return new Promise(resolve => { releaseMidFlight = resolve; });
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: JSON.stringify({ actionId: providerAction(options), confidence: 0.8 }) } }] }) };
  }
});
const pendingMidFlight = midFlight.chooseAction({ candidates, botBrain: 'ai', gameId: 'g-midflight' });
while (!releaseMidFlight) await Promise.resolve();
midFlight.configureProvider({ apiKey: 'replacement-key', endpoint: 'https://provider.test/v1', model: 'replacement-model' });
releaseMidFlight({ ok: false, status: 500, json: async () => ({}) });
const midFlightDecision = await pendingMidFlight;
assert.equal(midFlightDecision.fallbackReason, 'provider-reconfigured');
assert.equal(midFlight.getHealth().failureStreak, 0, 'a reconfigured provider is not counted as a failure');
assert.equal(midFlight.getPublicStatus().state, 'healthy', 'the health of the new provider is not degraded by the old answer');
const midFlightRetry = await midFlight.chooseAction({ candidates, botBrain: 'ai', gameId: 'g-midflight' });
assert.equal(midFlightRetry.provider, 'ai', 'the reconfigured decision is refunded and can be retried');

const timedOut = new AiAdvisor({
  apiKey: 'test-key',
  timeoutMs: 5,
  fetchImpl: async (_url, options) => new Promise((_resolve, reject) => {
    options.signal.addEventListener('abort', () => {
      const error = new Error('stub timeout');
      error.name = 'AbortError';
      reject(error);
    }, { once: true });
  })
});
assert.equal((await timedOut.chooseAction({ candidates, botBrain: 'ai', gameId: 'timeout-stub' })).fallbackReason, 'timeout');

let quotaCalls = 0;
const quota = new DeepSeekAdvisor({
  apiKey: 'test-key',
  fetchImpl: async (_url, options) => {
    quotaCalls += 1;
    return { ok: false, status: 402, json: async () => ({}) };
  }
});
const quotaDecision = await quota.chooseAction({ candidates, botBrain: 'ai', gameId: 'g-quota', decisionSequence: 1 });
assert.equal(quotaDecision.provider, 'deterministic');
assert.equal(quotaDecision.fallbackReason, 'quota');
const quotaSecond = await quota.chooseAction({ candidates, botBrain: 'ai', gameId: 'g-quota', decisionSequence: 2 });
assert.equal(quotaSecond.fallbackReason, 'quota-exhausted');
assert.equal(quotaCalls, 1);
assert.equal(quotaSecond.effectiveBrain, 'no-ai');
assert.equal(quota.getPublicStatus().state, 'quota-exhausted');

let recoveringCalls = 0;
const recovering = new DeepSeekAdvisor({
  apiKey: 'test-key',
  circuitCooldownMs: 1000,
  fetchImpl: async (_url, options) => {
    recoveringCalls += 1;
    if (recoveringCalls === 1) return { ok: false, status: 402, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: JSON.stringify({ actionId: providerAction(options), confidence: 0.7 }) } }] }) };
  }
});
await recovering.chooseAction({ candidates, botBrain: 'ai', gameId: 'g-recover', decisionSequence: 1 });
recovering.circuitOpenUntil = Date.now() - 1;
const stillFallback = await recovering.chooseAction({ candidates, botBrain: 'ai', gameId: 'g-recover', decisionSequence: 2 });
assert.equal(stillFallback.provider, 'deterministic');
assert.equal(stillFallback.fallbackReason, 'quota-exhausted');
assert.equal(recoveringCalls, 1);
recovering.resetProviderHealth();
const recovered = await recovering.chooseAction({ candidates, botBrain: 'ai', gameId: 'g-recover', decisionSequence: 3 });
assert.equal(recovered.provider, 'ai');
assert.equal(recoveringCalls, 2);

const statusEvents = [];
const statusAdvisor = new DeepSeekAdvisor({ apiKey: 'test-key', fetchImpl: async () => ({ ok: false, status: 402, json: async () => ({}) }) });
const unsubscribe = statusAdvisor.subscribeProviderStatus(status => statusEvents.push(status));
await statusAdvisor.chooseAction({ candidates, botBrain: 'ai', gameId: 'g-status', decisionSequence: 1 });
assert.equal(statusEvents.at(-1).state, 'quota-exhausted');
assert.equal(statusEvents.at(-1).reason, 'credits-exhausted');
assert.equal(Object.prototype.hasOwnProperty.call(statusEvents.at(-1), 'apiKey'), false);
unsubscribe();

// HTTP 429 is throttling, not an empty account: a bounded cooldown that honours
// Retry-After, never the sticky credits-exhausted state, and no decision is lost.
{
  let calls = 0;
  const throttled = new DeepSeekAdvisor({
    apiKey: 'test-key',
    circuitCooldownMs: 1000,
    fetchImpl: async (_url, options) => {
      calls += 1;
      if (calls === 1) return { ok: false, status: 429, headers: { get: name => (name === 'retry-after' ? '90' : null) }, json: async () => ({}) };
      return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: JSON.stringify({ actionId: providerAction(options), confidence: 0.7 }) } }] }) };
    }
  });
  const first = await throttled.chooseAction({ candidates, botBrain: 'ai', gameId: 'g-throttle', decisionSequence: 1 });
  assert.equal(first.fallbackReason, 'rate-limit');
  assert.equal(throttled.getPublicStatus().state, 'cooldown');
  assert.equal(throttled.quotaExhausted, false);
  assert.ok(throttled.circuitOpenUntil - Date.now() > 80_000, 'Retry-After is honoured');
  const during = await throttled.chooseAction({ candidates, botBrain: 'ai', gameId: 'g-throttle', decisionSequence: 2 });
  assert.equal(during.fallbackReason, 'circuit-open');
  throttled.circuitOpenUntil = Date.now() - 1;
  const after = await throttled.chooseAction({ candidates, botBrain: 'ai', gameId: 'g-throttle', decisionSequence: 3 });
  assert.equal(after.provider, 'ai', 'the advisor recovers on its own once the cooldown ends');
  assert.equal(calls, 2);
}

// An exhausted account is probed again after the re-probe window, once.
{
  let calls = 0;
  const empty = new DeepSeekAdvisor({
    apiKey: 'test-key',
    fetchImpl: async (_url, options) => {
      calls += 1;
      if (calls === 1) return { ok: false, status: 402, json: async () => ({}) };
      return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: JSON.stringify({ actionId: providerAction(options), confidence: 0.7 }) } }] }) };
    }
  });
  await empty.chooseAction({ candidates, botBrain: 'ai', gameId: 'g-topup', decisionSequence: 1 });
  assert.equal(empty.getPublicStatus().state, 'quota-exhausted');
  empty.quotaProbeAt = Date.now() - 1;
  const probe = await empty.chooseAction({ candidates, botBrain: 'ai', gameId: 'g-topup', decisionSequence: 2 });
  assert.equal(probe.provider, 'ai', 'a topped-up account recovers without an admin re-saving the provider');
  assert.equal(empty.getPublicStatus().state, 'healthy');
}

let noAiCalls = 0;
const noAi = new DeepSeekAdvisor({ apiKey: 'test-key', fetchImpl: async () => { noAiCalls += 1; return null; } });
const noAiDecision = await noAi.chooseAction({ candidates, botBrain: 'no-ai', gameId: 'g-no-ai' });
assert.equal(noAiDecision.fallbackReason, 'no-ai-mode');
assert.equal(noAiCalls, 0);

const malformed = new DeepSeekAdvisor({ apiKey: 'test-key', fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: '{not-json' } }] }) }) });
const malformedDecision = await malformed.chooseAction({ candidates, botBrain: 'ai', gameId: 'g-malformed' });
assert.equal(malformedDecision.fallbackReason, 'invalid-response');

const noProvider = new DeepSeekAdvisor({ apiKey: 'test-key', fetchImpl: null });
const noProviderDecision = await noProvider.chooseAction({ candidates, botBrain: 'auto', gameId: 'g-provider' });
assert.equal(noProviderDecision.fallbackReason, 'provider');

const shadow = new DeepSeekAdvisor({
  apiKey: 'test-key',
  shadow: true,
  fetchImpl: async (_url, options) => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: JSON.stringify({ actionId: providerAction(options, 'roll'), confidence: 0.8 }) } }] }) })
});
const shadowDecision = await shadow.chooseAction({ candidates, botBrain: 'auto', gameId: 'g-shadow' });
assert.equal(shadowDecision.provider, 'deterministic');
assert.equal(shadowDecision.fallbackReason, 'shadow-mode');
assert.deepEqual(shadowDecision.shadowEvaluation, {
  actionKind: 'roll',
  deterministicActionKind: 'build',
  agreement: false,
  phase: 'pre-roll',
  candidateCoverage: { totalCount: 2, sentCount: 2, omittedCount: 0, omittedByKind: {} },
  provider: 'ai',
  model: 'deepseek-v4-flash',
  promptVersion: 'poorup-advisor-2026-09-25',
  fallback: true,
  modelFallback: false,
  latencyMs: shadowDecision.shadowEvaluation.latencyMs,
  fallbackReason: 'shadow-mode'
});
assert.equal(Object.hasOwn(shadowDecision, 'shadowActionId'), false);
const privateShadow = new AiAdvisor({
  apiKey: 'test-key',
  shadow: true,
  fetchImpl: async (_url, options) => ({ ok: true, status: 200, json: async () => ({
    choices: [{ message: { content: JSON.stringify({ actionId: providerAction(options, 'trade'), confidence: 0.7 }) } }]
  }) })
});
// A lone candidate is no decision and never reaches the provider, so the trade
// sits next to a second option.
const privateShadowDecision = await privateShadow.chooseAction({
  botBrain: 'ai',
  candidates: [{ id: 'trade:player-stable-shadow-381a', kind: 'trade', score: 10 }, { id: 'build:9', kind: 'build', score: 5 }]
});
assert.equal(JSON.stringify(privateShadowDecision.shadowEvaluation).includes('player-stable-shadow-381a'), false);
assert.equal(privateShadowDecision.shadowEvaluation.actionKind, 'trade');
assert.equal(shadow.getHealth().shadow, true);

let transientCalls = 0;
const transient = new DeepSeekAdvisor({
  apiKey: 'test-key',
  circuitCooldownMs: 1000,
  fetchImpl: async () => {
    transientCalls += 1;
    throw new Error('network down');
  }
});
assert.equal((await transient.chooseAction({ candidates, botBrain: 'auto', gameId: 'g-network', decisionSequence: 1 })).fallbackReason, 'network');
assert.equal((await transient.chooseAction({ candidates, botBrain: 'auto', gameId: 'g-network', decisionSequence: 2 })).fallbackReason, 'network');
assert.equal((await transient.chooseAction({ candidates, botBrain: 'auto', gameId: 'g-network', decisionSequence: 3 })).fallbackReason, 'circuit-open');
assert.equal(transientCalls, 2);

const budget = new DeepSeekAdvisor({ apiKey: 'test-key', maxDecisionsPerGame: 1, fetchImpl: async (_url, options) => ({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ actionId: providerAction(options), confidence: 0.8 }) } }] }) }) });
await budget.chooseAction({ candidates, botBrain: 'ai', gameId: 'g-budget', decisionSequence: 1 });
assert.equal((await budget.chooseAction({ candidates, botBrain: 'ai', gameId: 'g-budget', decisionSequence: 2 })).fallbackReason, 'game-budget');

let separateBotCalls = 0;
const separateBotBudgets = new DeepSeekAdvisor({
  apiKey: 'test-key',
  maxDecisionsPerGame: 1,
  fetchImpl: async (_url, options) => {
    separateBotCalls += 1;
    return { ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ actionId: providerAction(options), confidence: 0.8 }) } }] }) };
  }
});
const chooseForBot = (botId, decisionSequence) => separateBotBudgets.chooseAction({
  candidates,
  botBrain: 'ai',
  botId,
  gameId: 'g-per-bot-budget',
  decisionSequence
});
assert.equal((await chooseForBot('bot-alpha', 1)).fallback, false);
assert.equal((await chooseForBot('bot-beta', 1)).fallback, false, 'one bot cannot consume another bot’s per-game allowance');
assert.equal((await chooseForBot('bot-alpha', 2)).fallbackReason, 'game-budget');
assert.equal(separateBotCalls, 2);

const flaky = new DeepSeekAdvisor({ apiKey: 'test-key', maxDecisionsPerGame: 1, fetchImpl: async () => { throw new Error('down'); } });
assert.equal((await flaky.chooseAction({ candidates, botBrain: 'ai', gameId: 'g-refund', decisionSequence: 1 })).fallbackReason, 'network');
// Infra failure refunds the budget: the retry reaches the provider again
// instead of hitting game-budget.
assert.equal((await flaky.chooseAction({ candidates, botBrain: 'ai', gameId: 'g-refund', decisionSequence: 2 })).fallbackReason, 'network');

// A usable JSON answer that names no legal candidate gave no decision to bill
// for: the fallback is free and the budget is refunded.
let unboundCalls = 0;
const unbound = new DeepSeekAdvisor({
  apiKey: 'test-key',
  maxDecisionsPerGame: 1,
  fetchImpl: async (_url, options) => {
    unboundCalls += 1;
    if (unboundCalls === 1) return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: '{"actionId":"act-99","confidence":0.8}' } }] }) };
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: JSON.stringify({ actionId: providerAction(options), confidence: 0.8 }) } }] }) };
  }
});
const unboundFirst = await unbound.chooseAction({ candidates, botBrain: 'ai', gameId: 'g-unbound', decisionSequence: 1 });
assert.equal(unboundFirst.fallbackReason, 'invalid-response');
const unboundSecond = await unbound.chooseAction({ candidates, botBrain: 'ai', gameId: 'g-unbound', decisionSequence: 2 });
assert.equal(unboundSecond.provider, 'ai', 'an answer that names no legal candidate is not billed');
assert.equal(unboundCalls, 2);

// Skipping a decision never spends a provider call. An unusable response
// refunds the seat's decision but still counts against the process call cap.
let admissionCalls = 0;
const admissionAdvisor = new AiAdvisor({
  apiKey: 'fixture-key',
  maxDecisionsPerGame: 1,
  maxCallsPerHour: 1,
  fetchImpl: async () => {
    admissionCalls += 1;
    return { ok: true, json: async () => ({ choices: [{ message: { content: '{bad-json' } }] }) };
  }
});
const admissionContext = { candidates, botBrain: 'ai', gameId: 'fixture-admission', botId: 'fixture-seat' };
const skippedAdmission = await admissionAdvisor.chooseAction({ ...admissionContext, candidates: candidates.slice(0, 1) });
assert.equal(skippedAdmission.fallbackReason, 'phase-resolution');
assert.equal(admissionCalls, 0);
assert.equal((await admissionAdvisor.chooseAction(admissionContext)).fallbackReason, 'invalid-response');
assert.equal((await admissionAdvisor.chooseAction(admissionContext)).fallbackReason, 'process-budget');
assert.equal(admissionCalls, 1);
assert.deepEqual(admissionAdvisor.getPublicStatus(), { state: 'healthy', revision: 1, reason: null });

// An edit that does not touch the connection (a renamed profile) leaves the
// health and the quota of the running provider alone; a rotated key is a new
// connection and does clear it.
const renamed = new AiAdvisor({ apiKey: 'test-key', fetchImpl: async () => ({}) });
renamed.configureProvider({ apiKey: 'test-key', endpoint: 'https://provider.test/v1', model: 'model-a', protocol: 'chat' });
renamed.registerFailure('quota');
assert.equal(renamed.getPublicStatus().state, 'quota-exhausted');
renamed.configureProvider({ apiKey: 'test-key', endpoint: 'https://provider.test/v1', model: 'model-a', protocol: 'chat', providerName: 'Renamed provider' });
assert.equal(renamed.getPublicStatus().state, 'quota-exhausted', 'a rename does not clear an exhausted quota');
assert.equal(renamed.getHealth().provider, 'Renamed provider', 'the new label still reaches the advisor');
renamed.configureProvider({ apiKey: 'rotated-key', endpoint: 'https://provider.test/v1', model: 'model-a', protocol: 'chat' });
assert.equal(renamed.getPublicStatus().state, 'healthy', 'a rotated key is a new connection and clears the old state');

const metroPrompt = JSON.parse(ai.advisorUserPrompt({
  contextVersion: 'bot-context-v2',
  board: Array.from({ length: 52 }, (_, index) => ({ index, type: 'property' })),
  candidates,
  botDifficulty: 'table',
  gameId: 'metro-prompt'
}));
assert.equal(metroPrompt.board.length, 52);

// The payment phase names the tile in the choice id (mortgage:5, sell:9), so
// the board the model sees is the board of those tiles.
const paymentPrompt = JSON.parse(ai.advisorUserPrompt({
  phase: 'payment',
  botDifficulty: 'table',
  botState: { cash: 500, position: 0, properties: [], marketPositions: {}, marketExpansion: {}, bankLoan: null, contracts: [], casino: { net: 0 } },
  rulesDigest: { purchaseReserve: 120, doubleRent: false, globalEvents: { activeEffects: {} } },
  candidates: [
    { id: 'debt:mortgage:5', kind: 'choice', choiceId: 'mortgage:5', score: 26, risk: 0.1 },
    { id: 'debt:sell:9', kind: 'choice', choiceId: 'sell:9', score: 12, risk: 0.1 },
    { id: 'debt:bankruptcy', kind: 'choice', choiceId: 'bankruptcy', score: -20, risk: 0.2 }
  ],
  board: Array.from({ length: 12 }, (_, index) => ({ index, type: 'property', ownerSeat: 'bank', price: 100, rent: 10, houseCount: 0, mortgaged: false }))
}));
assert.deepEqual(paymentPrompt.board.map(tile => tile.index).sort((a, b) => a - b), [5, 9],
  'the payment board shows the tiles the choices refer to');

assert.equal(DeepSeekAdvisor, AiAdvisor);
assert.equal(createBotAdvisor({ DEEPSEEK_API_KEY: 'test-key' }) instanceof AiAdvisor, true);
assert.equal(createBotAdvisor({ POORUP_AI_API_KEY: 'test-key' }) instanceof AiAdvisor, true);
assert.equal(createBotAdvisor({ DEEPSEEK_API_KEY: 'test-key' }) instanceof DeepSeekAdvisor, true);
assert.equal(createBotAdvisor({ POORUP_BOT_ADVISOR: 'no-ai', DEEPSEEK_API_KEY: 'test-key' }) instanceof DeterministicAdvisor, true);
const genericProvider = createBotAdvisor({
  POORUP_AI_API_KEY: 'generic-key',
  POORUP_AI_BASE_URL: 'https://api.openai.com/v1',
  POORUP_AI_MODEL: 'gpt-test',
  POORUP_AI_PROTOCOL: 'responses'
});
assert.equal(genericProvider.getHealth().model, 'gpt-test');
assert.equal(genericProvider.getHealth().protocol, 'responses');
let responsesBody = null;
const responsesProvider = new DeepSeekAdvisor({
  apiKey: 'response-key',
  endpoint: 'https://provider.test/v1/responses',
  protocol: 'responses',
  model: 'response-model',
  fetchImpl: async (_url, options) => {
    responsesBody = JSON.parse(options.body);
    return { ok: true, status: 200, json: async () => ({ output_text: JSON.stringify({ actionId: providerAction(options, 'roll'), confidence: 0.8 }) }) };
  }
});
const responsesDecision = await responsesProvider.chooseAction({ candidates, botBrain: 'ai', gameId: 'g-responses' });
assert.equal(responsesDecision.provider, 'ai');
assert.equal(responsesDecision.actionId, 'roll');
assert.ok(Array.isArray(responsesBody.input));
assert.equal(responsesBody.text.format.type, 'json_object');
const chatSystemPrompt = ai.advisorRequestPayload({ candidates }).messages[0].content;
const responsesSystemPrompt = responsesProvider.responsesRequestPayload({ candidates }).input[0].content[0].text;
for (const [protocol, systemPrompt] of [['chat', chatSystemPrompt], ['responses', responsesSystemPrompt]]) {
  assert.ok(systemPrompt.includes('actionId') && systemPrompt.includes('confidence') && systemPrompt.includes('reasonCode'), `${protocol} protocol requests the structured decision fields`);
  assert.ok(systemPrompt.includes('parameterRanges'), `${protocol} protocol restricts optional parameters to declared bounds`);
  assert.equal(/reasoning/i.test(systemPrompt), false, `${protocol} protocol does not request free-form reasoning`);
}
// The provider must see the current bid (a key ending in "id" is not an identifier)
// while the real identifiers stay private.
{
  const auctionPrompt = JSON.stringify(ai.advisorRequestPayload({
    candidates,
    phase: 'auction',
    obligations: { auction: { tileIndex: 5, highestBid: 140, highestBidderSeat: 1, participantCount: 3, bidderId: 'secret-player-id' } }
  }).messages);
  assert.ok(auctionPrompt.includes('highestBid'), 'the current auction bid reaches the model');
  assert.ok(auctionPrompt.includes('140'));
  assert.equal(auctionPrompt.includes('secret-player-id'), false, 'identifier fields stay private');
}
// Chat and Responses get the same bounded auction snapshot, even after the
// shortlist and shuffle. The only model-visible bid identifier is its token.
{
  const fixture = {
    gameId: 'fixture-auction', decisionSequence: 4, phase: 'auction',
    board: [{ index: 4, type: 'property' }, { index: 5, type: 'railroad', ownerId: 'private-fixture' }],
    obligations: { auction: { tileIndex: 5, highestBid: 140, bidderId: 'private-fixture', text: 'private-fixture' } },
    candidates: [
      ...Array.from({ length: 34 }, (_, index) => ({
        id: `bid-private-${index}`, kind: 'auction-bid', score: 40 - index,
        amountOptions: [150, 155.5, 170],
        parameterRanges: { amount: { type: 'integer', minimum: 150, maximum: 170 } }
      })),
      { id: 'wait-private', kind: 'auction-wait', score: 50 }
    ]
  };
  const prompts = [];
  for (const protocol of ['chat', 'responses']) {
    const advisor = new AiAdvisor({
      apiKey: 'fixture-key', endpoint: 'https://provider.test/v1', protocol,
      fetchImpl: async (_url, options) => {
        const body = JSON.parse(options.body);
        const prompt = body.messages?.[1]?.content || body.input[1].content[0].text;
        prompts.push(prompt);
        const snapshot = JSON.parse(prompt);
        const wait = snapshot.candidates.find(candidate => candidate.kind === 'auction-wait');
        const reply = { actionId: wait.actionId, confidence: 0.8 };
        return { ok: true, json: async () => protocol === 'chat' ? advisorPayload(reply) : { output_text: JSON.stringify(reply) } };
      }
    });
    const reply = await advisor.requestAdvisorAction(fixture);
    const prompt = prompts.at(-1);
    const snapshot = JSON.parse(prompt);
    assert.equal(snapshot.candidates.length, 32);
    assert.deepEqual(snapshot.candidateCoverage, {
      totalCount: 35, sentCount: 32, omittedCount: 3, omittedByKind: { 'auction-bid': 3 }, phase: 'auction'
    });
    assert.deepEqual(snapshot.board, [{ index: 5, type: 'railroad' }]);
    assert.equal(snapshot.obligations.auction.highestBid, 140);
    assert.doesNotMatch(prompt, /private-fixture|bid-private|wait-private/);
    const bid = snapshot.candidates.find(candidate => candidate.kind === 'auction-bid');
    assert.deepEqual(bid.amountOptions, [150, 170]);
    assert.deepEqual(bid.parameterRanges, { amount: { type: 'integer', minimum: 150, maximum: 170 } });
    assert.match(snapshot.candidates.find(candidate => candidate.kind === 'auction-wait')?.actionId || '', /^act-\d{2}$/);
    assert.equal(reply.decision?.actionId, 'wait-private');
  }
  assert.equal(prompts[0], prompts[1], 'both protocol envelopes contain byte-identical user snapshots');
}
const noAiCapabilities = new DeterministicAdvisor();
for (const [phase, supported] of [
  ['trade', true],
  ['contract', true],
  ['payment', true],
  ['vote', false],
  ['sponsorship', false],
  ['auction', false]
]) {
  assert.equal(typeof noAiCapabilities.supportsChoicePhase, 'function', 'NO-AI exposes phase-specific choice capability');
  assert.equal(noAiCapabilities.supportsChoicePhase(phase), supported, `NO-AI ${phase} capability`);
}
assert.equal(noAiCapabilities.supportsChoicePhases, false, 'legacy aggregate flag stays false for NO-AI');

const aiCapabilities = new AiAdvisor({ apiKey: 'test-key', fetchImpl: async () => null });
for (const phase of ['vote', 'trade', 'contract', 'sponsorship', 'payment', 'auction']) {
  assert.equal(typeof aiCapabilities.supportsChoicePhase, 'function', 'AI exposes phase-specific choice capability');
  assert.equal(aiCapabilities.supportsChoicePhase(phase), true, `AI ${phase} capability`);
}
assert.equal(aiCapabilities.supportsChoicePhases, true, 'legacy aggregate flag stays true for AI');

const noiseProbe = new DeterministicAdvisor();
const closeChoices = [
  { id: 'exposed', kind: 'market', score: 10, risk: 0, projectedCashDelta: 400 },
  { id: 'quiet', kind: 'market', score: 10, risk: 0, projectedCashDelta: 0 }
];
const seedAChoice = await noiseProbe.chooseAction({ candidates: closeChoices, personality: 'survivor', botDifficulty: 'expert', botBrain: 'no-ai', gameId: 'seed-a', decisionSequence: 1 });
const seedBChoice = await noiseProbe.chooseAction({ candidates: closeChoices, personality: 'survivor', botDifficulty: 'expert', botBrain: 'no-ai', gameId: 'seed-b', decisionSequence: 1 });
assert.equal(seedAChoice.actionId, 'exposed');
assert.equal(seedBChoice.actionId, seedAChoice.actionId, 'changing only the seed cannot inject a score-noise choice flip');

const unsupportedPrompt = JSON.parse(aiCapabilities.advisorUserPrompt({
  contextVersion: 'bot-context-v2',
  candidates: [{ id: 'unknown-choice', kind: 'unknown-choice', score: 7 }],
  botDifficulty: 'table',
  board: [{ index: 0, type: 'start', ownerSeat: 'bank' }],
  botState: { cash: 1000 },
  rulesDigest: { globalEvents: { activeEffects: {} } }
}));
const unsupportedPromptCandidate = unsupportedPrompt.candidates[0];
assert.equal(unsupportedPromptCandidate.projectionStatus, 'unsupported');
assert.equal(Object.hasOwn(unsupportedPromptCandidate, 'futureScore'), false);
assert.equal(Object.hasOwn(unsupportedPromptCandidate, 'projectedLiquidity'), false);

const samePhaseFallback = new AiAdvisor({
  apiKey: 'test-key',
  fetchImpl: async () => ({ ok: false, status: 500, json: async () => ({}) })
});
const tradeFallback = await samePhaseFallback.chooseAction({
  botBrain: 'ai',
  phase: 'trade',
  gameId: 'same-phase-trade-fallback',
  candidates: [
    { id: 'trade:accept', kind: 'choice', choiceId: 'accept', score: 2 },
    { id: 'trade:decline', kind: 'choice', choiceId: 'decline', score: 8 }
  ]
});
assert.equal(tradeFallback.actionId, 'trade:decline');
assert.equal(tradeFallback.provider, 'deterministic');
assert.equal(tradeFallback.fallbackReason, 'provider');

const expertContext = {
  contextVersion: 'bot-context-v2',
  botDifficulty: 'expert',
  gameId: 'bounded-scenario-context',
  candidates: [{ id: 'buy:6', kind: 'purchase', tileIndex: 6, price: 100, score: 20 }],
  board: [{ index: 6, type: 'property', group: null, ownerSeat: 'bank', price: 100, rent: 10, houseCount: 0, mortgaged: false }],
  botState: { cash: 500, position: 0, properties: [], marketPositions: {}, marketExpansion: {}, bankLoan: null, contracts: [], casino: { net: 0 } },
  rulesDigest: { purchaseReserve: 120, doubleRent: false, globalEvents: { activeEffects: {} } }
};
const expertPrompt = JSON.parse(aiCapabilities.advisorUserPrompt(expertContext));
assert.equal(expertPrompt.candidates[0].rolloutBudget, 0);
assert.equal(expertPrompt.candidates[0].projectionStatus, 'projected');
assert.equal(expertPrompt.candidates[0].policyVersion, 'no-ai-outcome-v2');
assert.equal(expertPrompt.candidates[0].estimatedNetWorthDelta, 0);
const expertDecision = await noiseProbe.chooseAction({
  candidates: [{ id: 'one', kind: 'roll', score: 1 }],
  personality: 'survivor',
  botDifficulty: 'expert',
  botBrain: 'no-ai',
  gameId: 'bounded-scenario-context',
  decisionSequence: 1
});
assert.equal(expertDecision.rolloutBudget, 0);
// A synthetic clock proves the request deadline lasts through the response
// body read. No provider is configured and the injected sender never leaves this process.
{
  const originalSetTimeout = globalThis.setTimeout;
  const originalClearTimeout = globalThis.clearTimeout;
  const timers = new Map();
  globalThis.setTimeout = (callback, delay) => {
    const handle = {};
    timers.set(handle, { callback, delay });
    return handle;
  };
  globalThis.clearTimeout = handle => timers.delete(handle);
  try {
    for (const protocol of ['chat', 'responses']) {
      let bodyEntered;
      const bodyReading = new Promise(resolve => { bodyEntered = resolve; });
      const advisor = new AiAdvisor({
        endpoint: 'https://provider.test/v1', protocol, timeoutMs: '750',
        fetchImpl: (_url, options) => ({
          ok: true, json: () => new Promise((_resolve, reject) => {
            options.signal.addEventListener('abort', () => reject(Object.assign(new Error('synthetic timeout'), { name: 'AbortError' })), { once: true });
            bodyEntered(options.signal);
          })
        })
      });
      const request = advisor.requestAdvisorAction({ candidates, phase: 'pre-roll' });
      const signal = await bodyReading;
      assert.equal(signal.aborted, false);
      assert.equal(timers.size, 1, 'a successful header still has one deadline during the JSON body');
      const [deadline] = timers.values();
      assert.equal(deadline.delay, '750', 'keep the timer’s existing coercion of string settings');
      deadline.callback();
      assert.equal(signal.aborted, true);
      assert.deepEqual(await request, { decision: null, reason: 'timeout', refund: false });
      assert.equal(timers.size, 0, 'retire the deadline after the response settles');
    }
  } finally {
    globalThis.setTimeout = originalSetTimeout;
    globalThis.clearTimeout = originalClearTimeout;
  }
}
console.log('bot advisor modes and fallback: phase capability and projection tests passed');

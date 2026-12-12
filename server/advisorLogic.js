// Runtime composition for the strict bot advisor choices and requests.
import { vetoTrade } from './botTradeValuation.js';
import { DeterministicAdvisor } from './botAdvisor.js';
import { lenderAcceptsCounter } from './botContractPolicy.js';
import { addGratitude } from './botTableMind.js';
import {
  sponsorshipShortfall,
  sponsorshipContributionAmount,
  sponsorshipChoiceIdentity,
  isSponsorshipActor,
  runSponsorshipChoice,
  runSponsorshipPhase
} from './sponsorshipLogic.js';
import {
  contractResponderId,
  counterContractOffer,
  counterTradeOfferOutcome,
  tradeCounterBlocked,
  debtMortgageCandidates,
  debtSellCandidates
} from './botCandidates.js';
import {
  attachBotDecision,
  splitEvaluationTrace,
  selectGlobalEventPolicy,
  globalEventPolicyUtility,
  shouldAcceptTrade,
  shouldAcceptPlayerContract,
  nearMissTrade,
  candidateAction,
  classifyBotTurnPhase,
  resolvePurchaseOffer,
  CANDIDATE_RUNNERS
} from './botLogic.js';
import { createAdvisorChoices } from './typed/advisorChoices.js';
import { createAdvisorRequests } from './typed/advisorRequests.js';

const choices = createAdvisorChoices({
  vetoTrade, counterTradeOfferOutcome, tradeCounterBlocked, lenderAcceptsCounter, counterContractOffer,
  sponsorshipShortfall, sponsorshipContributionAmount, runSponsorshipChoice, runSponsorshipPhase,
  debtMortgageCandidates, debtSellCandidates, addGratitude,
  // Read botLogic bindings at decision time to preserve ESM initialization in either import order.
  nearMissTrade: (trade, getTile) => nearMissTrade(trade, getTile),
  shouldAcceptTrade: (trade, getTile, game) => shouldAcceptTrade(trade, getTile, game),
  globalEventPolicyUtility: (event, choice, game, bot) => globalEventPolicyUtility(event, choice, game, bot),
  selectGlobalEventPolicy: (event, game, bot) => selectGlobalEventPolicy(event, game, bot),
  shouldAcceptPlayerContract: (offer, bot, lender, game) => shouldAcceptPlayerContract(offer, bot, lender, game),
  attachBotDecision: (result, trace) => attachBotDecision(result, trace),
  resolvePurchaseOffer: (room, bot, result) => resolvePurchaseOffer(room, bot, result),
});

export const { PHASE_EXECUTORS } = choices;

const requests = createAdvisorRequests({
  contractResponderId, sponsorshipChoiceIdentity, isSponsorshipActor, getBotChoiceCandidates,
  // botLogic also imports this module. Read its bindings only when a request runs.
  classifyBotTurnPhase: (game, bot) => classifyBotTurnPhase(game, bot),
  candidateAction: (candidate, bot) => candidateAction(candidate, bot),
  runCandidate: (kind, room, bot, candidate) => CANDIDATE_RUNNERS[kind](room, bot, candidate),
  runPhase: (phase, room, bot, game) => PHASE_EXECUTORS[phase](room, bot, game),
  getChoiceRunner: phase => choices.getChoiceRunner(phase),
  deterministicChoice: context => new DeterministicAdvisor().chooseAction(context),
  splitEvaluationTrace: decision => splitEvaluationTrace(decision),
  attachBotDecision: (result, trace, evaluationTrace) => attachBotDecision(result, trace, evaluationTrace),
});

// Keep the public functions hoisted across the botLogic cycle.
export function clearingTradeCounter(game, bot) {
  return choices.clearingTradeCounter(game, bot);
}

export function getBotChoiceCandidates(game, bot, phase) {
  return choices.getBotChoiceCandidates(game, bot, phase);
}

export function runPaymentChoice(room, bot, game, candidate) {
  return choices.runPaymentChoice(room, bot, game, candidate);
}

// Return the adapter's own promise without adding another async hop.
export function chooseActionSafely(advisor, context) {
  return requests.chooseActionSafely(advisor, context);
}

export function runAdvisorChoicePhase(step) {
  return requests.runAdvisorChoicePhase(step);
}

export function runAdvisorTurn(step) {
  return requests.runAdvisorTurn(step);
}

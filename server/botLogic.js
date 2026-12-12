// Stable runtime entry for strict preference and dispatch implementations.
// Existing strategy, advisor and room collaborators are wired here unchanged.
import { playerFinanceEnabled } from './financeRules.js';
import { buildBotStrategicContext, BOT_RULE_VERSION } from './botStrategicContext.js';
import { evaluateCandidate, planningHorizon } from './botFuturePlanner.js';
import { groupBuildPlan } from './botDevelopmentForecast.js';
import {
  vetoTrade, portfolioValue, tradeSetChanges, TRADE_MIN_NET_GAIN, TRADE_DECLINE_COOLDOWN_ROUNDS
} from './botTradeValuation.js';
import { CONTRACT_REPAY_RATIO, borrowerAcceptsContract } from './botContractPolicy.js';
import { tickLedger, coalitionAgainst, addGrudge, coolOffTradePair, tradePairKey } from './botTableMind.js';
import {
  SPONSORSHIP_RESERVE_CASH,
  sponsorshipContributionAmount,
  sponsorCanFundBuyer,
  isSponsorshipActor
} from './sponsorshipLogic.js';
import {
  findPendingCounterpart,
  contractResponderId,
  declineForCheapAuction,
  auctionWillingness
} from './botCandidates.js';
import { auctionLiquidityReserve, completesColourSet, auctionRaiseOptions, defaultAuctionRaise, isAuctionRaise, AUCTION_BID_STEP, AUCTION_BID_INCREMENTS } from './botAuctionPolicy.js';
import { chooseActionSafely, runAdvisorChoicePhase, runAdvisorTurn, PHASE_EXECUTORS } from './advisorLogic.js';
import { createBotTurnDispatch } from './typed/botTurnDispatch.js';
import { createBotPreferences } from './typed/botPreferences.js';

export { attachBotDecision, splitEvaluationTrace } from './typed/botTurnDispatch.js';

export { sponsorshipContributionAmount };
export { debtMortgageCandidates } from './botCandidates.js';
export { getBotChoiceCandidates, runPaymentChoice } from './advisorLogic.js';

export { CONTRACT_REPAY_RATIO };
export { AUCTION_BID_STEP, AUCTION_BID_INCREMENTS };
export { PURCHASE_RESERVE_CASH } from './typed/botPreferences.js';

const preferences = createBotPreferences({
  playerFinanceEnabled, planningHorizon, groupBuildPlan, vetoTrade, coalitionAgainst,
  portfolioValue, tradeSetChanges, TRADE_MIN_NET_GAIN, TRADE_DECLINE_COOLDOWN_ROUNDS,
  borrowerAcceptsContract, completesColourSet, sponsorCanFundBuyer, SPONSORSHIP_RESERVE_CASH,
  buildBotStrategicContext, evaluateCandidate, declineForCheapAuction, addGrudge, coolOffTradePair,
  // The purchase policy looks up the established auction valuation only at
  // decision time; neither factory runs the other's decisions while wiring.
  auctionBidDecision: (...args) => auctionBidDecision(...args),
});
export const {
  globalEventPolicyUtility, selectGlobalEventPolicy, tradeLegValue, shouldAcceptTrade,
  shouldAcceptPlayerContract, shouldBuyProperty, shouldBuyWithPlan,
  nearMissTrade, pruneStaleOwnDeal, recordDeclinedProposal,
} = preferences;

// Supply the same room and advisor collaborators to the strict dispatcher.
export const {
  selectBotTurnTarget, botMayStillAct, classifyBotTurnPhase, candidateAction,
  auctionBidDecision, decideBotAuction, isAuctionBotParticipant,
  runBotTurn, CANDIDATE_RUNNERS, resolvePurchaseOffer,
} = createBotTurnDispatch({
  BOT_RULE_VERSION, AUCTION_BID_INCREMENTS, buildBotStrategicContext, tickLedger, tradePairKey,
  isSponsorshipActor, findPendingCounterpart, contractResponderId, auctionWillingness,
  auctionLiquidityReserve, auctionRaiseOptions, defaultAuctionRaise, isAuctionRaise,
  shouldBuyWithPlan, shouldSeekSponsorship: preferences.shouldSeekSponsorship, recordDeclinedProposal, pruneStaleOwnDeal,
  // Advisor code also imports botLogic. Resolve its table at call time, not
  // during cyclic module initialization.
  executePhase: (phase, room, bot, game) => PHASE_EXECUTORS[phase](room, bot, game),
  chooseActionSafely, runAdvisorChoicePhase, runAdvisorTurn,
});

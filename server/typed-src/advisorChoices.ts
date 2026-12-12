// Build phase candidates and run the original room actions for bot choice phases.
// This layer does not consult the advisor or own the room's game rules.
import type { ActingBot, ActionResult, Phase } from './botTurnDispatchTypes.js';
import type {
  AdviceCandidate, AdviceGame, AdviceRoom, AdvisorChoiceDependencies, BankLoanOffer,
  ChoiceRunner, PhaseExecutor, TradeCounter, TradeOffer,
} from './advisorRequestTypes.js';

export function createAdvisorChoices({
  vetoTrade, nearMissTrade, shouldAcceptTrade, counterTradeOfferOutcome, tradeCounterBlocked,
  globalEventPolicyUtility, selectGlobalEventPolicy, shouldAcceptPlayerContract, lenderAcceptsCounter,
  counterContractOffer, sponsorshipShortfall, sponsorshipContributionAmount, runSponsorshipChoice,
  runSponsorshipPhase, debtMortgageCandidates, debtSellCandidates, attachBotDecision, addGratitude,
  resolvePurchaseOffer,
}: AdvisorChoiceDependencies) {
  function choiceCandidate(id: string, choiceId: string | undefined, score: number, label: string | undefined): AdviceCandidate {
    return { id, kind: 'choice', choiceId, score, risk: score > 0 ? 0.1 : 0.2, label };
  }

  function voteChoiceCandidates(game: AdviceGame, bot: ActingBot) {
    return (game.globalEvent?.choices || []).map(choice => choiceCandidate(
      `vote:${choice.id}`,
      choice.id,
      globalEventPolicyUtility(game.globalEvent, choice, game, bot),
      choice.label
    ));
  }

  // A rejected offer that nearly clears the bar is worth a premium counter, so
  // it outranks a flat decline. Hopeless or vetoed offers still decline, and a
  // table with another pending obligation cannot take a replacement offer.
  function counterScore(game: AdviceGame, bot: ActingBot, trade: TradeOffer, accept: boolean) {
    if (accept) return 2;
    const getTile = (index: number | undefined) => game.getTile(index);
    const nearMiss = !vetoTrade(game, trade, bot.id).vetoed && nearMissTrade(trade, getTile);
    return nearMiss ? 9 : 7;
  }

  // Cash added on top of the original ask, smallest first. A counter is a proposal,
  // so it must clear the same bar the bot applies to an offer made to it; a flat
  // +10% on a set-completing deed would give a counter the bot itself would refuse.
  const COUNTER_EXTRA_CASH = [10, 20, 40, 80, 160, 320, 640];

  function counterClearsOwnBar(game: AdviceGame, bot: ActingBot, counter: TradeCounter) {
    const mirrored = {
      id: 'counter-check',
      fromPlayerId: counter.toPlayerId,
      toPlayerId: bot.id,
      givePropertyIndexes: counter.requestPropertyIndexes,
      giveCash: counter.requestCash,
      requestPropertyIndexes: counter.givePropertyIndexes,
      requestCash: counter.giveCash,
      counterDepth: counter.counterDepth
    };
    return shouldAcceptTrade(mirrored, index => game.getTile(index), game);
  }

  function clearingTradeCounter(game: AdviceGame, bot: ActingBot) {
    for (const extraCash of COUNTER_EXTRA_CASH) {
      const outcome = counterTradeOfferOutcome(game, bot, extraCash);
      if (!outcome.offer) {
        // Nothing to counter: stop. Otherwise keep walking the premium ladder:
        // a set-premium refusal at +10 is cleared by the +20 or +40 counter, and
        // an unaffordable counter stays unaffordable.
        if (outcome.reason === 'no-trade') return null;
        continue;
      }
      if (counterClearsOwnBar(game, bot, outcome.offer)) return outcome.offer;
    }
    return null;
  }

  function tradeChoiceCandidates(game: AdviceGame, bot: ActingBot) {
    if (!game.pendingTrade) return [];
    const trade = game.pendingTrade;
    // A vetoed trade would finish an opponent's buildable set. That is a safety rule,
    // not a preference, so the advisor is never offered 'accept' (or a counter) for it.
    const vetoed = vetoTrade(game, trade, bot.id).vetoed;
    const accept = !vetoed && shouldAcceptTrade(trade, index => game.getTile(index), game);
    const candidates = vetoed
      ? [choiceCandidate('trade:decline', 'decline', 8, 'DECLINE')]
      : [choiceCandidate('trade:accept', 'accept', accept ? 12 : 2, 'ACCEPT'), choiceCandidate('trade:decline', 'decline', accept ? 1 : 8, 'DECLINE')];
    const counter = vetoed || tradeCounterBlocked(game) ? null : clearingTradeCounter(game, bot);
    if (counter) candidates.splice(1, 0, { ...choiceCandidate('trade:counter', 'counter', counterScore(game, bot, trade, accept), 'COUNTER'), offer: counter });
    return candidates;
  }

  function contractChoiceCandidates(game: AdviceGame, bot: ActingBot) {
    if (!game.pendingPlayerContract) return [];
    const offer = game.pendingPlayerContract;
    // The terms gate (botContractPolicy.js) is a safety rule: terms it refuses are
    // not offered to the advisor as an option, so a model cannot sign them.
    const accept = shouldAcceptContractResponse(game, bot, offer);
    const candidates = accept
      ? [choiceCandidate('contract:accept', 'accept', 12, 'ACCEPT'), choiceCandidate('contract:decline', 'decline', 1, 'DECLINE')]
      : [choiceCandidate('contract:decline', 'decline', 8, 'DECLINE')];
    const counter = counterContractOffer(game, bot);
    if (counter) candidates.splice(accept ? 1 : 0, 0, { ...choiceCandidate('contract:counter', 'counter', accept ? 2 : 7, 'COUNTER'), offer: counter });
    return candidates;
  }

  function sponsorshipChoiceCandidates(game: AdviceGame, bot: ActingBot) {
    const sponsorship = game.pendingSponsoredPurchase;
    if (!sponsorship) return [];
    if (sponsorship.buyerId === bot.id) {
      const funded = sponsorship.contributions?.length && sponsorshipShortfall(game, sponsorship, bot.cash) <= 0;
      return funded ? [choiceCandidate('sponsorship:accept', 'accept', 18, 'ACCEPT SPONSORSHIP')] : [choiceCandidate('sponsorship:wait', 'wait', 1, 'WAIT FOR SPONSORS')];
    }
    const amount = sponsorshipContributionAmount(game, bot);
    return amount > 0 ? [choiceCandidate('sponsorship:contribute', 'contribute', 8, `RESERVE $${amount}`)] : [];
  }

  // Below the lowest sale score (1): a loan dearer than selling a house gives away is
  // the last rescue before bankruptcy, whatever its size.
  const LAST_RESORT_LOAN_SCORE = 0.5;

  // Selling a built house returns only buildingSaleMultiplier of its cost, so a sale
  // costs (1 - multiplier) per dollar raised. A loan whose premium rate reaches that
  // is no cheaper than the sale it would postpone, and it adds a repayment deadline.
  function loanDearerThanSale(game: AdviceGame, offer: BankLoanOffer) {
    const multiplier = typeof game.buildingSaleMultiplier === 'function' ? Number(game.buildingSaleMultiplier()) : 0.5;
    const principal = Number(offer.principal) || 0;
    const premiumRate = principal > 0 ? Number(offer.premium || 0) / principal : 0;
    return premiumRate >= 1 - (Number.isFinite(multiplier) ? multiplier : 0.5);
  }

  function bankLoanChoice(game: AdviceGame, bot: ActingBot) {
    const offer = typeof game.getBankLoanOffer === 'function' ? game.getBankLoanOffer(bot) : null;
    if (!offer?.available) return null;
    if (bot.id !== game.currentPlayerId) return null;
    const score = 10 - Math.min(8, Number(offer.totalDue || 0) / 100);
    return choiceCandidate('debt:loan', 'loan', loanDearerThanSale(game, offer) ? Math.min(score, LAST_RESORT_LOAN_SCORE) : score, 'TAKE BANK LOAN');
  }

  function paymentChoiceCandidates(game: AdviceGame, bot: ActingBot) {
    if (game.pendingPayment?.playerId !== bot.id) return [];
    // Mortgage ladder first: 10% interest beats 50% house-sale loss, so
    // mortgages outscore sales and the loan/bankruptcy fallbacks.
    const mortgageCandidates = debtMortgageCandidates(game, bot).slice(0, 3).map(entry => choiceCandidate(`debt:mortgage:${entry.tile.index}`, `mortgage:${entry.tile.index}`, 26, `MORTGAGE ${entry.tile.name}`));
    const sellCandidates = debtSellCandidates(game, bot).slice(0, 12).map(entry => choiceCandidate(`debt:sell:${entry.tile.index}`, `sell:${entry.tile.index}`, Math.max(1, Math.min(24, entry.score / 10)), `SELL ${entry.tile.name}`));
    const loanCandidate = bankLoanChoice(game, bot);
    return [...itemPaymentCandidates(game, bot), ...mortgageCandidates, ...sellCandidates, ...(loanCandidate ? [loanCandidate] : []), choiceCandidate('debt:bankruptcy', 'bankruptcy', -20, 'DECLARE BANKRUPTCY')];
  }

  function itemPaymentCandidates(game: AdviceGame, bot: ActingBot): AdviceCandidate[] {
    return (game.summaryItems?.(bot, bot.id) || []).flatMap(item => {
      const redeem = item.catalogId === 'parlor-bond' && item.canUse;
      if (!redeem && !item.canSell) return [];
      const action = redeem ? 'use' : 'sell';
      return [{ ...choiceCandidate(`debt:item:${action}:${item.itemId}`, `item:${action}:${item.itemId}`, 40, `${redeem ? 'REDEEM' : 'SELL'} ${item.name}`), itemId: item.itemId, itemAction: action }];
    });
  }

  function runItemPaymentChoice(room: AdviceRoom, bot: ActingBot, candidate: AdviceCandidate) {
    const method = candidate.itemAction === 'use' ? 'useItem' : 'sellItem';
    return room.runBotAction(bot.id, actor => room[method](actor, { itemId: candidate.itemId, requestId: `bot-${candidate.itemAction}:${candidate.itemId}` }));
  }

  const PHASE_CANDIDATE_BUILDERS: Partial<Record<Phase, (game: AdviceGame, bot: ActingBot) => AdviceCandidate[]>> = {
    vote: voteChoiceCandidates,
    trade: tradeChoiceCandidates,
    contract: contractChoiceCandidates,
    sponsorship: sponsorshipChoiceCandidates,
    payment: paymentChoiceCandidates
  };

  function getBotChoiceCandidates(game: AdviceGame, bot: ActingBot, phase: Phase) {
    return PHASE_CANDIDATE_BUILDERS[phase]?.(game, bot) || [];
  }

  function shouldAcceptContractResponse(game: AdviceGame, bot: ActingBot, offer: AdviceGame['pendingPlayerContract']) {
    if (!offer) return false;
    if (offer.toPlayerId === bot.id) {
      const lender = game.getPlayerById(offer.fromPlayerId);
      return shouldAcceptPlayerContract(offer, bot, lender, game);
    }
    // A lender reviewing a counter takes it only while it is still a loan the bot
    // would have offered (priced, short, bounded, lending reserve kept).
    if (offer.fromPlayerId === bot.id) return lenderAcceptsCounter(game, bot, offer);
    return false;
  }

  function runTradeChoice(room: AdviceRoom, bot: ActingBot, game: AdviceGame, candidate: AdviceCandidate) {
    if (!game.pendingTrade) return { success: false, error: 'No matching trade offer was found.' };
    const tradeId = game.pendingTrade.id;
    if (candidate.tradeId && candidate.tradeId !== tradeId) return { success: false, error: 'The offer changed while the bot was thinking.' };
    if (candidate.choiceId === 'counter') {
      // A failed counter restores the identical offer: decline instead of
      // looping on it.
      const countered = room.runBotAction(bot.id, actor => room.counterTrade(actor, candidate.offer));
      if (countered?.success !== false) return countered;
    }
    return room.runBotAction(bot.id, actor => room.respondToTrade(actor, { tradeId, accept: candidate.choiceId === 'accept' }));
  }

  function runContractChoice(room: AdviceRoom, bot: ActingBot, game: AdviceGame, candidate: AdviceCandidate) {
    if (!game.pendingPlayerContract) return { success: false, error: 'No matching player contract was found.' };
    const contractId = game.pendingPlayerContract.id;
    if (candidate.contractId && candidate.contractId !== contractId) return { success: false, error: 'The contract changed while the bot was thinking.' };
    if (candidate.choiceId === 'counter') {
      // A failed counter leaves the identical offer pending: decline instead.
      const countered = room.runBotAction(bot.id, actor => room.counterPlayerContract(actor, candidate.offer));
      if (countered?.success !== false) return countered;
    }
    return room.runBotAction(bot.id, actor => room.respondPlayerContract(actor, candidate.choiceId === 'accept', null, contractId));
  }

  function runMortgageChoice(room: AdviceRoom, bot: ActingBot, game: AdviceGame, candidate: AdviceCandidate) {
    const tileIndex = Number(candidate.id.slice('debt:mortgage:'.length));
    const result = room.runBotAction(bot.id, actor => room.manageProperty(actor, { tileIndex, action: 'mortgage' }));
    if (result?.success && typeof game.trySettlePendingPayment === 'function') game.trySettlePendingPayment();
    return result;
  }

  function runSellChoice(room: AdviceRoom, bot: ActingBot, candidate: AdviceCandidate) {
    const tileIndex = Number(candidate.id.slice('debt:sell:'.length));
    return room.runBotAction(bot.id, actor => room.manageProperty(actor, { tileIndex, action: 'sell-house' }));
  }

  function runLoanChoice(room: AdviceRoom, bot: ActingBot, game: AdviceGame) {
    const result = room.runBotAction(bot.id, actor => room.takeBankLoan(actor));
    if (result?.success && typeof game.trySettlePendingPayment === 'function') game.trySettlePendingPayment();
    return result;
  }

  function runPaymentChoice(room: AdviceRoom, bot: ActingBot, game: AdviceGame, candidate: AdviceCandidate) {
    if (candidate.id.startsWith('debt:item:')) return runItemPaymentChoice(room, bot, candidate);
    if (candidate.id.startsWith('debt:mortgage:')) return runMortgageChoice(room, bot, game, candidate);
    if (candidate.id.startsWith('debt:sell:')) return runSellChoice(room, bot, candidate);
    if (candidate.id === 'debt:loan') return runLoanChoice(room, bot, game);
    return room.runBotAction(bot.id, actor => room.declareBankruptcy(actor));
  }

  const PHASE_CHOICE_RUNNERS: Partial<Record<Phase, ChoiceRunner>> = {
    vote: (room, bot, _game, candidate) => room.runBotAction(bot.id, actor => room.voteGlobalEvent(actor, candidate.choiceId)),
    trade: runTradeChoice,
    contract: runContractChoice,
    sponsorship: runSponsorshipChoice,
    payment: runPaymentChoice
  };

  function paymentTrace(result: ActionResult, fallbackReason: string, actionId: string, candidateIds: string[]) {
    return attachBotDecision(result, { phase: 'payment', provider: 'deterministic', fallback: true, fallbackReason, actionId, candidateIds });
  }

  function tryDebtMortgage(room: AdviceRoom, bot: ActingBot, game: AdviceGame) {
    const target = debtMortgageCandidates(game, bot)[0];
    if (!target) return null;
    const result = room.runBotAction(bot.id, actor => room.manageProperty(actor, { tileIndex: target.tile.index, action: 'mortgage' }));
    if (result?.success === false) return null;
    if (typeof game.trySettlePendingPayment === 'function') game.trySettlePendingPayment();
    return paymentTrace(result, 'debt-mortgage', `mortgage:${target.tile.index}`, debtMortgageCandidates(game, bot).map(entry => `mortgage:${entry.tile.index}`).slice(0, 24));
  }

  function tryDebtSale(room: AdviceRoom, bot: ActingBot, game: AdviceGame) {
    const sell = debtSellCandidates(game, bot)[0];
    if (!sell) return null;
    const result = room.runBotAction(bot.id, actor => room.manageProperty(actor, { tileIndex: sell.tile.index, action: 'sell-house' }));
    if (result?.success === false) return null;
    return paymentTrace(result, 'debt-liquidation', `sell:${sell.tile.index}`, debtSellCandidates(game, bot).map(entry => `sell:${entry.tile.index}`).slice(0, 24));
  }

  function tryEmergencyLoan(room: AdviceRoom, bot: ActingBot, game: AdviceGame) {
    const offer = typeof game.getBankLoanOffer === 'function' ? game.getBankLoanOffer(bot) : null;
    if (!offer?.available || bot.id !== game.currentPlayerId) return null;
    const result = room.runBotAction(bot.id, actor => room.takeBankLoan(actor));
    if (!result?.success) return null;
    if (typeof game.trySettlePendingPayment === 'function') game.trySettlePendingPayment();
    return paymentTrace(result, 'debt-loan-rescue', 'loan:emergency', ['loan:emergency', 'bankruptcy']);
  }

  function botPaymentAction(room: AdviceRoom, bot: ActingBot, game: AdviceGame) {
    const item = itemPaymentCandidates(game, bot)[0];
    if (item) return paymentTrace(runItemPaymentChoice(room, bot, item), 'item-rescue', item.id, [item.id]);
    return tryDebtMortgage(room, bot, game)
      || tryDebtSale(room, bot, game)
      || tryEmergencyLoan(room, bot, game)
      || paymentTrace(room.runBotAction(bot.id, actor => room.declareBankruptcy(actor)), 'no-legal-rescue', 'bankruptcy', ['bankruptcy']);
  }

  function tryNearMissCounter(room: AdviceRoom, bot: ActingBot, game: AdviceGame, trade: AdviceGame['pendingTrade']) {
    if (trade?.toPlayerId !== bot.id) return null;
    if (vetoTrade(game, trade, bot.id).vetoed) return null;
    if (tradeCounterBlocked(game)) return null;
    if (!nearMissTrade(trade, index => game.getTile(index))) return null;
    const counter = clearingTradeCounter(game, bot);
    if (!counter) return null;
    const countered = room.runBotAction(bot.id, actor => room.counterTrade(actor, counter));
    if (countered?.success === false) return null;
    return countered;
  }

  function executeTradePhase(room: AdviceRoom, bot: ActingBot, game: AdviceGame) {
    // Dispatch serves this phase only while a trade is pending.
    const trade = game.pendingTrade!;
    const accept = shouldAcceptTrade(trade, index => game.getTile(index), game);
    // Near-miss rejections become premium counters instead of declines; hopeless and vetoed offers
    // still decline. A failed counter falls back to decline, since counterTrade restores the offer
    // on failure and returning that failure would loop on an identical table forever.
    if (!accept) {
      const countered = tryNearMissCounter(room, bot, game, trade);
      if (countered) return countered;
    }
    const result = room.runBotAction(bot.id, actor => room.respondToTrade(actor, { tradeId: trade.id, accept }));
    if (accept && result?.success !== false) addGratitude(bot, trade.fromPlayerId);
    return result;
  }

  function runPostRollPhase(room: AdviceRoom, bot: ActingBot, game: AdviceGame) {
    if (game.pendingPurchaseOffer?.playerId === bot.id) {
      return resolvePurchaseOffer(room, bot, { success: true, purchaseOffer: game.pendingPurchaseOffer });
    }
    if (!(Number(bot.cash) > 0) && !bot.bankrupt) return room.runBotAction(bot.id, actor => room.declareBankruptcy(actor));
    if (game.awaitingEndTurn) return room.runBotAction(bot.id, actor => room.endTurn(actor));
    return { success: true, noEmit: true, botDecision: { reasonCode: 'post-roll-no-op' } };
  }

  // One small executor per phase, keyed by the state machine in botLogic. Each
  // returns the room action result.
  const PHASE_EXECUTORS: Record<Exclude<Phase, 'pre-roll'>, PhaseExecutor> = {
    vote: (room, bot, game) => {
      const policy = selectGlobalEventPolicy(game.globalEvent, game, bot);
      return policy ? room.runBotAction(bot.id, actor => room.voteGlobalEvent(actor, policy.id)) : { success: false };
    },
    trade: executeTradePhase,
    contract: (room, bot, game) => {
      const offer = game.pendingPlayerContract;
      const acceptable = shouldAcceptContractResponse(game, bot, offer);
      return room.runBotAction(bot.id, actor => room.respondPlayerContract(actor, acceptable));
    },
    sponsorship: runSponsorshipPhase,
    payment: botPaymentAction,
    auction: () => ({ success: true, noEmit: true, botDecision: { actionId: 'auction:wait', reasonCode: 'awaiting-bids' } }),
    'end-turn': (room, bot) => room.runBotAction(bot.id, actor => room.endTurn(actor)),
    'post-roll': runPostRollPhase
  };

  function getChoiceRunner(phase: Phase) {
    return PHASE_CHOICE_RUNNERS[phase];
  }

  return { clearingTradeCounter, getBotChoiceCandidates, runPaymentChoice, PHASE_EXECUTORS, getChoiceRunner };
}

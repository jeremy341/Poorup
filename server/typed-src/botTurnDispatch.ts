import type { BotTile } from './botApiTypes.js';
import type {
  ActingBot, ActionResult, Advisor, AdvisorDecision, Auction, AuctionCandidate, AuctionDecision,
  BoardGame, Candidate, CandidateRunner, DecisionContext, DispatchDependencies, DispatchGame,
  DispatchRoom, Phase, PhaseArguments, RunnerKind,
} from './botTurnDispatchTypes.js';

export function attachBotDecision<Result>(result: Result, decision: DecisionContext, evaluationTrace: unknown = null) {
  if (!result || typeof result !== 'object') return result;
  return {
    ...result,
    botDecision: { ...decision, success: (result as { success?: boolean }).success !== false },
    ...(evaluationTrace ? { evaluationTrace } : {})
  };
}

export function splitEvaluationTrace(decision: AdvisorDecision | null | undefined = {}) {
  const { shadowEvaluation, ...botDecision } = decision || {};
  return { botDecision, evaluationTrace: shadowEvaluation || null };
}

// A seat that is out of the game cannot answer anything it is holding.
export function isLiveSeat(player: ActingBot | null | undefined): player is ActingBot {
  if (!player) return false;
  return !player.bankrupt && !player.disconnected;
}


export function createBotTurnDispatch({
  BOT_RULE_VERSION, AUCTION_BID_INCREMENTS, buildBotStrategicContext, tickLedger, tradePairKey,
  isSponsorshipActor, findPendingCounterpart, contractResponderId, auctionWillingness,
  auctionLiquidityReserve, auctionRaiseOptions, defaultAuctionRaise, isAuctionRaise,
  shouldBuyWithPlan, shouldSeekSponsorship, recordDeclinedProposal, pruneStaleOwnDeal,
  executePhase, chooseActionSafely, runAdvisorChoicePhase, runAdvisorTurn,
}: DispatchDependencies) {
  const ADVISOR_CHOICE_PHASES = new Set<Phase>(['vote', 'trade', 'contract', 'sponsorship', 'payment', 'auction']);

  // Who should the bot timer serve right now: an unvoted bot in a vote beats
  // the counterparty of a pending offer, which beats the current player.
  function selectBotTurnTarget(game: DispatchGame) {
    const voting = findVotingBot(game);
    if (voting) return voting;
    const pending = findPendingCounterpart(game);
    if (pending?.isBot) {
      // A seat that is bankrupt or disconnected can never answer the offer it
      // holds, and the scheduler would stall on it. Wake nobody instead, and
      // drop the obligation so the table keeps moving.
      if (isLiveSeat(pending)) return pending;
      pruneDeadObligation(game, pending);
    }
    // A sponsorship can remain open for human contributors. Do not repeatedly
    // wake the buyer's turn while it is waiting for the table.
    if (game.pendingSponsoredPurchase) return null;
    return game.getCurrentPlayer();
  }

  // The obligation a dead seat can never discharge is dropped, so the table is
  // not held hostage by an offer nobody can accept, decline, or counter.
  function pruneDeadObligation(game: DispatchGame, dead: ActingBot) {
    const trade = game.pendingTrade;
    if (trade && trade.toPlayerId === dead.id) game.pendingTrade = null;
    const contract = game.pendingPlayerContract;
    if (contract && contractResponderId(contract) === dead.id) game.pendingPlayerContract = null;
    if (game.pendingSponsoredPurchase?.buyerId === dead.id) {
      game.clearSponsoredPurchaseForPlayer?.(dead.id);
    }
  }

  function eligibleUnvotedBot(game: DispatchGame, player: ActingBot) {
    if (!player.isBot) return false;
    if (!isLiveSeat(player)) return false;
    return !game.globalEvent!.votes?.[player.id];
  }

  // The engine refuses every vote while a payment or auction is open, so serving an
  // unvoted bot first would starve the debtor that has to clear it.
  function votingBlocked(game: DispatchGame) {
    return Boolean(game.pendingPayment || game.auction?.active);
  }

  function findVotingBot(game: DispatchGame) {
    if (game.globalEvent?.phase !== 'voting') return null;
    if (votingBlocked(game)) return null;
    return game.players.find(player => eligibleUnvotedBot(game, player)) || null;
  }

  function botMayStillAct(game: DispatchGame, bot: ActingBot | null | undefined) {
    if (!bot) return false;
    return liveTableObligation(game, bot) || isSeatedActor(game, bot);
  }

  function pendingSeatObligation(game: DispatchGame, bot: ActingBot) {
    return isPendingFor(game, bot)
      || isSponsorshipActor(game, bot) || game.pendingPayment?.playerId === bot.id;
  }

  function liveTableObligation(game: DispatchGame, bot: ActingBot) {
    return isVotingTurn(game) || pendingSeatObligation(game, bot);
  }

  function isSeatedActor(game: DispatchGame, bot: ActingBot) {
    const current = game.getCurrentPlayer();
    return Boolean(current?.isBot && current.id === bot.id && !current.bankrupt && !current.disconnected);
  }

  function isVotingTurn(game: DispatchGame) {
    return game.globalEvent?.phase === 'voting';
  }

  function isPendingFor(game: DispatchGame, bot: ActingBot) {
    return game.pendingTrade?.toPlayerId === bot.id || contractResponderId(game.pendingPlayerContract) === bot.id;
  }

  // Ordered phase state machine - the array order IS the priority: the first guard that matches wins.
  const PHASES: readonly { id: Phase; guard(game: DispatchGame, bot: ActingBot): boolean | undefined }[] = [
    { id: 'vote', guard: (game, bot) => isVotingTurn(game) && !votingBlocked(game) && !game.globalEvent!.votes?.[bot.id] },
    { id: 'trade', guard: (game, bot) => game.pendingTrade?.toPlayerId === bot.id },
    { id: 'contract', guard: (game, bot) => contractResponderId(game.pendingPlayerContract) === bot.id },
    { id: 'sponsorship', guard: (game, bot) => isSponsorshipActor(game, bot) },
    { id: 'payment', guard: (game, bot) => game.pendingPayment?.playerId === bot.id },
    { id: 'auction', guard: (game, bot) => Boolean(game.auction?.active)
      && (!Array.isArray(game.auction!.participants) || !game.auction!.participants.length
        || isAuctionBotParticipant(game.auction!, bot)) },
    // End-turn outranks the post-roll guard below for jail and other resolved flows;
    // the post-roll guard runs first only when finance actions are actually available.
    { id: 'end-turn', guard: game => Boolean(game.awaitingEndTurn) && !game.hasRolled },
    { id: 'pre-roll', guard: game => !game.hasRolled },
    // A resolved landing still leaves the finance rail open. Give bots the
    // same post-roll action window as humans, but only when a legal action is
    // available; otherwise the normal end-turn gate wins.
    { id: 'post-roll', guard: (game, bot) => game.hasRolled && hasPostRollBotAction(game, bot) },
    { id: 'end-turn', guard: game => Boolean(game.awaitingEndTurn) },
    { id: 'post-roll', guard: () => true }
  ];

  function advancesTheTurn(candidate: Candidate | null | undefined) {
    if (candidate?.kind === 'end-turn') return false;
    if (candidate?.kind === 'roll') return false;
    return true;
  }

  function hasPostRollBotAction(game: DispatchGame, bot: ActingBot) {
    if (typeof game?.getBotCandidates !== 'function') return false;
    const candidates = game.getBotCandidates(bot, { expanded: true, parity: true, postRoll: true });
    return candidates.some(candidate => advancesTheTurn(candidate));
  }

  function classifyBotTurnPhase(game: DispatchGame, bot: ActingBot): Phase {
    return (PHASES.find(phase => phase.guard(game, bot)) || PHASES[PHASES.length - 1]).id;
  }

  type MappedCandidate = { type: Exclude<RunnerKind, 'roll'>; candidate: Candidate }
    | { type: 'roll'; candidate?: never };

  // Maps the advisor's chosen candidate to the concrete action it implies.
  // The strategy layer chooses; this seam only maps legal action kinds.
  const CANDIDATE_MAPPERS: readonly {
    kind: string; type: Exclude<RunnerKind, 'roll'>;
    takes(candidate: Candidate | null | undefined, bot: ActingBot | null | undefined): boolean;
  }[] = [
    { kind: 'item-use', takes: () => true, type: 'item-use' },
    { kind: 'item-sell', takes: () => true, type: 'item-sell' },
    { kind: 'jail-fine', takes: () => true, type: 'jail-fine' },
    { kind: 'jail-free', takes: () => true, type: 'jail-free' },
    { kind: 'chat', takes: () => true, type: 'chat' },
    { kind: 'purchase', takes: () => true, type: 'purchase' },
    { kind: 'bankruptcy', takes: () => true, type: 'bankruptcy' },
    { kind: 'end-turn', takes: () => true, type: 'end-turn' },
    { kind: 'trade', takes: () => true, type: 'trade' },
    { kind: 'cancel-trade', takes: () => true, type: 'cancel-trade' },
    { kind: 'contract-propose', takes: () => true, type: 'contract-propose' },
    { kind: 'market', takes: () => true, type: 'market' },
    { kind: 'open-margin', takes: () => true, type: 'open-margin' },
    { kind: 'reduce-margin', takes: () => true, type: 'reduce-margin' },
    { kind: 'open-short', takes: () => true, type: 'open-short' },
    { kind: 'cover-short', takes: () => true, type: 'cover-short' },
    { kind: 'settle-short-default', takes: () => true, type: 'settle-short-default' },
    { kind: 'open-option', takes: () => true, type: 'open-option' },
    { kind: 'exercise-option', takes: () => true, type: 'exercise-option' },
    { kind: 'close-position', takes: () => true, type: 'close-position' },
    { kind: 'end-finance-window', takes: () => true, type: 'end-turn' },
    { kind: 'casino', takes: () => true, type: 'casino' },
    { kind: 'repay', takes: () => true, type: 'repay' },
    { kind: 'bank-repay', takes: () => true, type: 'bank-repay' },
    { kind: 'build', takes: () => true, type: 'build' },
    { kind: 'sell', takes: () => true, type: 'sell' },
    { kind: 'mortgage', takes: () => true, type: 'mortgage' },
    { kind: 'unmortgage', takes: () => true, type: 'unmortgage' },
    { kind: 'loan', takes: () => true, type: 'loan' }
  ];

  function candidateAction(candidate: Candidate | null | undefined, bot?: ActingBot | null): MappedCandidate {
    const mapper = CANDIDATE_MAPPERS.find(entry => entry.kind === candidate?.kind && entry.takes(candidate, bot));
    return mapper ? { type: mapper.type, candidate: candidate! } : { type: 'roll' };
  }

  function auctionBidDecision(auction: Auction, bot: ActingBot, startingCash: unknown, game: BoardGame | null = null): AuctionDecision {
    const minimum = Number(auction.highestBid || 0) + AUCTION_BID_INCREMENTS[0];
    void startingCash;
    // Cash above the liquidity reserve only: a bid never spends the bot's next rent.
    const cashCeiling = Math.max(0, Math.floor(Number(bot.cash || 0)) - auctionLiquidityReserve(game, bot));
    // A real auction always carries its deed; if the deed cannot be priced,
    // the strategy may use its cash ceiling but never a fabricated property value.
    const ceiling = auctionWillingness(auction, bot, game);
    const maximum = Math.min(cashCeiling, Number.isFinite(ceiling) ? Math.floor(ceiling) : cashCeiling);
    return { shouldBid: minimum <= maximum, minimum, maximum };
  }

  function auctionChoiceCandidates(baseline: AuctionDecision, bot: ActingBot, highestBid: number) {
    const candidates: AuctionCandidate[] = [];
    if (baseline.shouldBid) candidates.push({
      id: 'auction:bid',
      kind: 'auction-bid',
      amount: defaultAuctionRaise(highestBid, baseline.maximum),
      amountOptions: auctionRaiseOptions(highestBid, baseline.maximum),
      minimumAmount: baseline.minimum,
      maximumAmount: baseline.maximum,
      parameterRanges: { amount: { type: 'integer', minimum: baseline.minimum, maximum: baseline.maximum } },
      risk: baseline.minimum / Math.max(1, bot.cash!),
      score: 12
    });
    candidates.push({ id: 'auction:wait', kind: 'auction-wait', risk: 0, score: baseline.shouldBid ? 1 : 10 });
    return candidates;
  }

  async function decideBotAuction({ auction, bot, startingCash, game = null, advisor, context = {} }: {
    auction: Auction; bot: ActingBot; startingCash?: unknown; game?: BoardGame | null; advisor?: Advisor | null; context?: DecisionContext;
  }) {
    const baseline = auctionBidDecision(auction, bot, startingCash, game);
    const highestBid = Number(auction.highestBid || 0);
    const candidates = auctionChoiceCandidates(baseline, bot, highestBid);
    const supportsAuctionChoice = advisorSupportsChoicePhase(advisor, 'auction');
    const decision = supportsAuctionChoice
      ? await chooseActionSafely(advisor, { ...context, candidates })
      : null;
    const { botDecision: safeDecision, evaluationTrace } = splitEvaluationTrace(decision);
    const chosen = candidates.find(candidate => candidate.id === safeDecision?.actionId);
    const bidCandidate = candidates.find(candidate => candidate.id === 'auction:bid');
    const requestedAmount = Number(safeDecision?.parameters?.amount);
    const amount = bidCandidate && Number.isInteger(requestedAmount)
      && requestedAmount <= bidCandidate.maximumAmount && isAuctionRaise(highestBid, requestedAmount)
      ? requestedAmount
      : bidCandidate?.amount ?? baseline.minimum;
    return {
      candidates,
      minimum: baseline.minimum,
      maximum: baseline.maximum,
      amount,
      actionId: chosen?.id || (baseline.shouldBid ? 'auction:bid' : 'auction:wait'),
      decision: safeDecision,
      ...(evaluationTrace ? { evaluationTrace } : {})
    };
  }

  function legacyChoicePhasesSupported(advisor: Advisor | null | undefined, phase: Phase) {
    return advisor?.supportsChoicePhases === true && ADVISOR_CHOICE_PHASES.has(phase);
  }

  function advisorSupportsChoicePhase(advisor: Advisor | null | undefined, phase: Phase) {
    if (typeof advisor?.supportsChoicePhase === 'function') return advisor.supportsChoicePhase(phase) === true;
    return legacyChoicePhasesSupported(advisor, phase);
  }

  function auctionSeatActive(auction: Auction, player: ActingBot) {
    return auction.participants!.includes(player.id) && auction.highestBidderId !== player.id;
  }

  function isAuctionBotParticipant(auction: Auction, player: ActingBot) {
    if (!player.isBot) return false;
    if (!auctionSeatActive(auction, player)) return false;
    return !player.bankrupt && !player.disconnected;
  }

  function turnDecisionContext(parts: { room: DispatchRoom; bot: ActingBot; game: DispatchGame; phase: Phase; decisionSequence: number }) {
    const { room, bot, game, phase, decisionSequence } = parts;
    return {
      botId: bot.id,
      botBrain: game.settings?.botBrain || 'ai',
      botDifficulty: game.settings?.botDifficulty || 'table',
      gameId: `${room.roomCode}:${game.startedAt || 'pending'}`,
      decisionSequence,
      ruleVersion: BOT_RULE_VERSION,
      ...buildBotStrategicContext(game, bot, phase, decisionSequence)
    };
  }

  function beginBotTurn(room: DispatchRoom, bot: ActingBot, game: DispatchGame) {
    // Per-tick relationship maintenance (decay) plus stale-offer pruning.
    tickLedger(bot, game?.roundNumber);
    // Remember an offer the partner let lapse before this turn can resend it.
    recordDeclinedProposal(bot, game);
    // Free a stale own offer first (dead recipient or exhausted depth) so the
    // table obligation never strands the bot's own turn. Classification below
    // re-reads the mutated game.
    pruneStaleOwnDeal(room, bot, game);
    const phase = classifyBotTurnPhase(game, bot);
    const decisionSequence = (game.botDecisionSequence || 0) + 1;
    game.botDecisionSequence = decisionSequence;
    const decisionContext = turnDecisionContext({ room, bot, game, phase, decisionSequence });
    return { phase, decisionContext };
  }

  function traceDefaults(phaseDecision: NonNullable<NonNullable<ActionResult>['botDecision']>) {
    return {
      provider: phaseDecision.provider || 'deterministic',
      fallback: phaseDecision.fallback !== false,
      fallbackReason: phaseDecision.fallbackReason || 'phase-resolution',
      candidateIds: phaseDecision.candidateIds || []
    };
  }

  function attachPhaseTrace(result: ActionResult, decisionContext: DecisionContext, phase: Phase) {
    const phaseDecision = result?.botDecision || {};
    return { ...decisionContext, ...phaseDecision, phase, ...traceDefaults(phaseDecision) };
  }

  function deterministicPhaseDecision({ room, bot, game, phase, decisionContext }: Omit<PhaseArguments, 'phase'> & { game: DispatchGame; phase: Exclude<Phase, 'pre-roll' | 'post-roll'> }) {
    const result = executePhase(phase, room, bot, game);
    return attachBotDecision(result, attachPhaseTrace(result, decisionContext, phase));
  }

  // Executes the classified phase against the room (injected as a collaborator, never imported) and returns the action result.
  // Purchase offers carry over to the caller's tail resolution for a second pass.
  async function runBotTurn(room: DispatchRoom, bot: ActingBot, advisor?: Advisor | null) {
    const game = room.game;
    const { phase, decisionContext } = beginBotTurn(room, bot, game);
    if (phase === 'pre-roll' || phase === 'post-roll') {
      const item = game.botItemCandidates?.(bot)?.[0];
      if (item) return attachBotDecision(CANDIDATE_RUNNERS['item-use'](room, bot, item), {
        ...decisionContext, phase, provider: 'deterministic', fallback: true,
        fallbackReason: 'mature-item', actionId: item.id, candidateIds: [item.id]
      });
    }
    if (phase === 'pre-roll' || phase === 'post-roll') {
      return runAdvisorTurn({ room, bot, advisor, decisionContext, phase });
    }
    if (advisorSupportsChoicePhase(advisor, phase)) {
      return runAdvisorChoicePhase({ room, bot, advisor, decisionContext, phase });
    }
    return deterministicPhaseDecision({ room, bot, game, phase, decisionContext });
  }

  // Candidate kind: the room call it implies. Roll is the fallback for an unmatched kind.
  const CANDIDATE_RUNNERS = {
    'item-use': (room, bot, candidate) => room.runBotAction(bot.id, actor => room.useItem(actor, { itemId: candidate.itemId, requestId: `bot-use:${candidate.itemId}` })),
    'item-sell': (room, bot, candidate) => room.runBotAction(bot.id, actor => room.sellItem(actor, { itemId: candidate.itemId, requestId: `bot-sell:${candidate.itemId}` })),
    'jail-fine': (room, bot) => room.runBotAction(bot.id, actor => room.payJailFine(actor)),
    'jail-free': (room, bot) => room.runBotAction(bot.id, actor => room.useJailFree(actor)),
    chat: (room, bot, candidate) => {
      const botChat = String(candidate.text || '').slice(0, 180);
      // Table-talk is feedback, not a turn-consuming game action. Follow it
      // immediately with the phase's legal progress action so a bot cannot
      // repeatedly select chat while leaving the authoritative state unchanged.
      const actionResult = room.game?.hasRolled
        ? room.runBotAction(bot.id, actor => room.endTurn(actor))
        : room.runBotAction(bot.id, actor => room.rollDice(actor));
      return { ...(actionResult || { success: false, error: 'Bot could not advance after table-talk.' }), botChat };
    },
    purchase: (room, bot, candidate) => resolvePurchaseOffer(room, bot, {
      success: true,
      purchaseOffer: { playerId: bot.id, tileIndex: candidate.tileIndex }
    }),
    bankruptcy: (room, bot) => room.runBotAction(bot.id, actor => room.declareBankruptcy(actor)),
    'end-turn': (room, bot) => room.runBotAction(bot.id, actor => room.endTurn(actor)),
    'cancel-trade': (room, bot, candidate) => {
      const result = room.runBotAction(bot.id, actor => {
        if (room.game?.pendingTrade?.id !== candidate.tradeId) return { success: false, error: 'That trade offer is no longer current.' };
        return room.cancelTrade(actor, { tradeId: candidate.tradeId });
      });
      if (result?.success === true) bot.lastTradeProposal = null;
      return result;
    },
    trade: (room, bot, candidate) => {
      const proposal = room.runBotAction(bot.id, actor => room.proposeTrade(actor, candidate));
      if (!proposal?.success) return proposal;
      // Remember what was offered, so a partner's decline can be recorded later.
      bot.lastTradeProposal = {
        id: proposal.trade?.id,
        toPlayerId: proposal.trade?.toPlayerId,
        pairKey: tradePairKey(proposal.trade?.toPlayerId, candidate.givePropertyIndexes, candidate.requestPropertyIndexes),
        completedBefore: Number(bot.tradesCompleted) || 0
      };
      // Player-to-player trades may be proposed after movement. Only the
      // pre-roll path should immediately roll; rolling again would reject a
      // valid post-roll trade and strand the bot.
      if (room.game?.hasRolled) return proposal;
      const rolled = room.runBotAction(bot.id, actor => room.rollDice(actor));
      return rolled?.success ? rolled : proposal;
    },
    market: (room, bot, candidate) => room.runBotAction(bot.id, actor => room.tradeMarket(actor, candidate.instrumentId, candidate.side, candidate.quantity, 'bot-market-' + room.roomCode + '-' + room.game.roundNumber)),
    'open-margin': (room, bot, candidate) => room.runBotAction(bot.id, actor => room.openMargin(actor, candidate.instrumentId, candidate.quantity, 'bot-margin-' + room.roomCode + '-' + room.game.roundNumber)),
    'reduce-margin': (room, bot, candidate) => room.runBotAction(bot.id, actor => room.reduceMargin(actor, candidate.amount, 'bot-margin-reduce-' + room.roomCode + '-' + room.game.roundNumber)),
    'open-short': (room, bot, candidate) => room.runBotAction(bot.id, actor => room.openShort(actor, candidate.instrumentId, candidate.quantity, 'bot-short-' + room.roomCode + '-' + room.game.roundNumber)),
    'cover-short': (room, bot, candidate) => room.runBotAction(bot.id, actor => room.coverShort(actor, candidate.instrumentId, candidate.quantity, 'bot-cover-' + room.roomCode + '-' + room.game.roundNumber)),
    'settle-short-default': (room, bot, candidate) => room.runBotAction(bot.id, actor => room.settleShortDefault(actor, candidate.amount, 'bot-short-settle-' + room.roomCode + '-' + room.game.roundNumber + '-' + candidate.amount + '-' + (Number(bot.shortDefaultDebt) || 0))),
    'open-option': (room, bot, candidate) => room.runBotAction(bot.id, actor => room.openOption(actor, candidate)),
    'exercise-option': (room, bot, candidate) => room.runBotAction(bot.id, actor => room.exerciseOption(actor, candidate.optionId)),
    'close-position': (room, bot, candidate) => room.runBotAction(bot.id, actor => room.closePosition(actor, candidate.optionId)),
    casino: (room, bot, candidate) => room.runBotAction(bot.id, actor => room.placeCasinoBet(actor, candidate.color, candidate.stake, 'bot-casino-' + room.roomCode + '-' + room.game.roundNumber)),
    'contract-propose': (room, bot, candidate) => room.runBotAction(bot.id, actor => room.proposePlayerContract(actor, candidate.offer)),
    build: (room, bot, candidate) => room.runBotAction(bot.id, actor => room.manageProperty(actor, { tileIndex: candidate.tileIndex, action: 'build-house' })),
    sell: (room, bot, candidate) => room.runBotAction(bot.id, actor => room.manageProperty(actor, { tileIndex: candidate.tileIndex, action: 'sell-house' })),
    mortgage: (room, bot, candidate) => room.runBotAction(bot.id, actor => room.manageProperty(actor, { tileIndex: candidate.tileIndex, action: 'mortgage' })),
    unmortgage: (room, bot, candidate) => room.runBotAction(bot.id, actor => room.manageProperty(actor, { tileIndex: candidate.tileIndex, action: 'unmortgage' })),
    'bank-repay': (room, bot, candidate) => room.runBotAction(bot.id, actor => room.repayBankLoan(actor, { amount: candidate.amount, requestId: `bot-bank-repay-${room.roomCode}-${candidate.loanCount || candidate.issuedRound || 0}-${candidate.dueRound || 0}-${candidate.remaining || 0}` })),
    loan: (room, bot) => room.runBotAction(bot.id, actor => room.takeBankLoan(actor)),
    repay: (room, bot, candidate) => room.runBotAction(bot.id, actor => room.repayPlayerContract(actor, {
      contractId: candidate.contractId,
      amount: candidate.amount,
      requestId: `bot-repay-${room.roomCode}-${room.game.roundNumber}-${candidate.contractId}-${candidate.remaining || 0}`
    })),
    roll: (room, bot) => room.runBotAction(bot.id, actor => room.rollDice(actor))
  } satisfies Record<RunnerKind, CandidateRunner>;

  function applyPurchasePlan(room: DispatchRoom, bot: ActingBot, tile: BotTile | null | undefined, canBuy: boolean) {
    if (!canBuy && shouldSeekSponsorship(room.game, bot, tile)) {
      return room.runBotAction(bot.id, actor => room.game.requestPurchaseSponsorship(actor));
    }
    return room.runBotAction(bot.id, actor => canBuy
      ? room.purchaseProperty(actor, tile!.index)
      : room.declineProperty(actor, tile!.index));
  }

  // Applies one pending purchase offer for the bot, if the result carries it.
  function resolvePurchaseOffer(room: DispatchRoom, bot: ActingBot, result: ActionResult) {
    if (!result?.purchaseOffer) return result;
    const tile = room.game.getTile(result.purchaseOffer.tileIndex);
    const canBuy = shouldBuyWithPlan(room.game, bot, tile);
    return applyPurchasePlan(room, bot, tile, canBuy);
  }
  return {
    selectBotTurnTarget, botMayStillAct, classifyBotTurnPhase, candidateAction,
    auctionBidDecision, decideBotAuction, isAuctionBotParticipant,
    runBotTurn, CANDIDATE_RUNNERS, resolvePurchaseOffer,
  };
}

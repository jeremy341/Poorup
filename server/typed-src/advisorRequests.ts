// Guarded advice requests, not provider transport. The injected room and
// strategy collaborators decide what is legal; reject stale answers before acting.
import type { ActingBot, DecisionContext, Phase } from './botTurnDispatchTypes.js';
import type {
  Advice, AdviceCandidate, AdviceGame, AdviceResponse, AdviceRoom, AdvisorRequestDependencies, AdviceTurn,
  ChoiceCheck, ChoiceSelection, ChoiceSnapshot, ChoiceTurn, RequestTrace, RunChoiceCandidate, TableSnapshot,
  TraceData, TryNextCandidate,
} from './advisorRequestTypes.js';

export function createAdvisorRequests({
  contractResponderId, sponsorshipChoiceIdentity, isSponsorshipActor, classifyBotTurnPhase,
  getBotChoiceCandidates, runPhase, getChoiceRunner, candidateAction, runCandidate,
  deterministicChoice, splitEvaluationTrace, attachBotDecision,
}: AdvisorRequestDependencies) {
  const OFFER_CHOICE_PHASES = new Set<Phase>(['trade', 'contract']);

  function choiceResponderId(game: AdviceGame, phase: Phase) {
    if (phase === 'trade') return game.pendingTrade?.toPlayerId || null;
    if (phase === 'contract') return contractResponderId(game.pendingPlayerContract);
    return null;
  }

  function choicePaymentIdentity(game: AdviceGame) {
    const payment = game.pendingPayment;
    if (!payment) return null;
    return JSON.stringify({
      payment,
      requestId: game.pendingPaymentRequestId ?? payment.requestId ?? null,
      queueId: game.pendingPaymentQueueId ?? payment.queueId ?? null
    });
  }

  function voteEventIdentity(game: AdviceGame) {
    const event = game?.globalEvent;
    return event ? JSON.stringify({ id: event.id ?? null, phase: event.phase ?? null, choices: event.choices || [] }) : null;
  }

  function choiceOfferIdentity(game: AdviceGame, phase: Phase) {
    if (phase === 'trade') {
      const offer = game.pendingTrade;
      return offer ? JSON.stringify({
        id: offer.id,
        fromPlayerId: offer.fromPlayerId,
        toPlayerId: offer.toPlayerId,
        giveCash: offer.giveCash,
        requestCash: offer.requestCash,
        givePropertyIndexes: offer.givePropertyIndexes || [],
        requestPropertyIndexes: offer.requestPropertyIndexes || [],
        counterDepth: offer.counterDepth
      }) : null;
    }
    if (phase === 'contract') {
      const offer = game.pendingPlayerContract;
      return offer ? JSON.stringify({
        id: offer.id,
        fromPlayerId: offer.fromPlayerId,
        toPlayerId: offer.toPlayerId,
        kind: offer.kind,
        amount: offer.amount,
        premiumRate: offer.premiumRate,
        durationRounds: offer.durationRounds,
        propertyIndex: offer.propertyIndex,
        collateralTileIndex: offer.collateralTileIndex,
        equityShare: offer.equityShare,
        equityControl: offer.equityControl,
        conversionShare: offer.conversionShare,
        counterDepth: offer.counterDepth
      }) : null;
    }
    return null;
  }

  function choiceSnapshot(game: AdviceGame, bot: ActingBot, phase: Phase): ChoiceSnapshot {
    return {
      actingBotId: bot.id,
      // The game generation: a rematch (a new game in the same room) restarts
      // the table with the same seats, so an answer produced for the previous
      // game must never be applied to the new one.
      gameStartedAt: game.startedAt ?? null,
      offerIdentity: choiceOfferIdentity(game, phase),
      paymentIdentity: phase === 'payment' ? choicePaymentIdentity(game) : null,
      voteEvent: phase === 'vote' ? game.globalEvent : null,
      voteIdentity: phase === 'vote' ? voteEventIdentity(game) : null,
      sponsorshipRequest: phase === 'sponsorship' ? game.pendingSponsoredPurchase : null,
      sponsorshipIdentity: phase === 'sponsorship' ? sponsorshipChoiceIdentity(game, bot) : null
    };
  }

  function voteChoiceStale(game: AdviceGame, bot: ActingBot, snapshot: ChoiceSnapshot) {
    return game.globalEvent !== snapshot.voteEvent
      || voteEventIdentity(game) !== snapshot.voteIdentity
      || Boolean(game.globalEvent?.votes?.[snapshot.actingBotId])
      || classifyBotTurnPhase(game, bot) !== 'vote';
  }

  function offerChoiceStale(game: AdviceGame, bot: ActingBot, phase: Phase, snapshot: ChoiceSnapshot) {
    return choiceOfferIdentity(game, phase) !== snapshot.offerIdentity
      || choiceResponderId(game, phase) !== snapshot.actingBotId
      || classifyBotTurnPhase(game, bot) !== phase;
  }

  function paymentChoiceStale(game: AdviceGame, bot: ActingBot, snapshot: ChoiceSnapshot) {
    return choicePaymentIdentity(game) !== snapshot.paymentIdentity
      || game.pendingPayment?.playerId !== snapshot.actingBotId
      || classifyBotTurnPhase(game, bot) !== 'payment';
  }

  function sponsorshipChoiceStale(game: AdviceGame, bot: ActingBot, snapshot: ChoiceSnapshot) {
    return game.pendingSponsoredPurchase !== snapshot.sponsorshipRequest
      || sponsorshipChoiceIdentity(game, bot) !== snapshot.sponsorshipIdentity
      || classifyBotTurnPhase(game, bot) !== 'sponsorship'
      || !isSponsorshipActor(game, bot);
  }

  function postOfferChoiceStaleness(game: AdviceGame, bot: ActingBot, phase: Phase, snapshot: ChoiceSnapshot) {
    if (phase === 'payment' && paymentChoiceStale(game, bot, snapshot)) return 'payment-changed';
    if (phase === 'sponsorship' && sponsorshipChoiceStale(game, bot, snapshot)) return 'sponsorship-changed';
    return null;
  }

  // The seat change, the vote, and the offer identities are re-read after the
  // async provider call; a stale answer must never be bound to newer state.
  function choiceStaleness(game: AdviceGame, bot: ActingBot, phase: Phase, snapshot: ChoiceSnapshot) {
    if (!botSeatStillLive(game, bot) || bot.id !== snapshot.actingBotId) return 'seat-changed';
    if ((game.startedAt ?? null) !== snapshot.gameStartedAt) return 'game-changed';
    if (phase === 'vote' && voteChoiceStale(game, bot, snapshot)) return 'vote-event-changed';
    if (OFFER_CHOICE_PHASES.has(phase) && offerChoiceStale(game, bot, phase, snapshot)) return 'offer-changed';
    return postOfferChoiceStaleness(game, bot, phase, snapshot);
  }

  function noChoiceEmit(parts: TraceData & { evaluationTrace: unknown; reasonCode: string; candidateIds: string[] }) {
    const { decisionContext, safeDecision, evaluationTrace, phase, reasonCode, candidateIds } = parts;
    return {
      noEmit: true,
      botDecision: { ...decisionContext, ...safeDecision, phase, reasonCode, actionId: null, candidateIds },
      ...(evaluationTrace ? { evaluationTrace } : {})
    };
  }

  // The choice list is not sorted: for a trade it starts with 'accept'. A missing,
  // unknown or stale answer must therefore fall to the best-scored option, never to
  // whatever happens to be listed first.
  function topScoredCandidate(candidates: readonly AdviceCandidate[]) {
    return candidates.reduce<AdviceCandidate | null>((best, candidate) => (!best || Number(candidate.score) > Number(best.score) ? candidate : best), null);
  }

  function resolveChoiceSelection(parts: ChoiceCheck): ChoiceSelection {
    const { game, bot, phase, decision, candidates } = parts;
    const requested = candidates.find(candidate => candidate.id === decision?.actionId);
    const currentCandidates = getBotChoiceCandidates(game, bot, phase);
    const currentSelection = requested && currentCandidates.find(candidate => candidate.id === requested.id && sameCandidateTerms(candidate, requested));
    return { currentCandidates, selected: currentSelection || topScoredCandidate(currentCandidates), usedFallback: !currentSelection };
  }

  function choicePhaseTrace(parts: TraceData & { decision: AdviceResponse; selection: ChoiceSelection }) {
    const { decisionContext, safeDecision, decision, phase, selection } = parts;
    return {
      ...decisionContext,
      ...safeDecision,
      phase,
      provider: decision?.provider || 'deterministic',
      fallback: decision?.fallback !== false,
      fallbackReason: decision?.fallbackReason || 'choice-phase-fallback',
      actionId: selection.selected!.id,
      candidateIds: selection.currentCandidates.map(candidate => candidate.id),
      ...(selection.usedFallback ? { reasonCode: 'stale-candidate', fallbackReason: 'stale-candidate', fallback: true } : {})
    };
  }

  function advisorRequestContext(input: { decisionContext: DecisionContext; candidates: readonly AdviceCandidate[]; game: AdviceGame }): DecisionContext {
    return { ...input.decisionContext, candidates: input.candidates, event: input.game.globalEvent };
  }

  function bindChoiceOfferIdentity(input: { selected: AdviceCandidate; game: AdviceGame; phase: Phase }) {
    const { selected, game, phase } = input;
    if (phase === 'trade') selected.tradeId = game.pendingTrade!.id;
    if (phase === 'contract') selected.contractId = game.pendingPlayerContract!.id;
  }

  function choiceActionResult(input: {
    room: AdviceRoom; bot: ActingBot; game: AdviceGame; phase: Phase; selected: AdviceCandidate;
    trace: RequestTrace; evaluationTrace: unknown;
  }) {
    const { room, bot, game, phase, selected, trace, evaluationTrace } = input;
    const runner = getChoiceRunner(phase);
    const result = runner ? runner(room, bot, game, selected) : { success: false, error: 'No bot choice is available.' };
    // A rescue the server refuses must not leave the debt unresolved: the
    // deterministic ladder tries the remaining rescues and ends in bankruptcy.
    if (phase === 'payment' && result?.success === false) {
      const fallback = runPhase('payment', room, bot, game);
      return attachBotDecision(fallback, { ...trace, ...fallback?.botDecision, fallbackReason: 'candidate-rejected' }, evaluationTrace);
    }
    return attachBotDecision(result, trace, evaluationTrace);
  }

  function advisorTurnNoEmission(input: { trace: RequestTrace; reasonCode: string; evaluationTrace: unknown; includeActionId?: boolean }) {
    const botDecision = input.includeActionId
      ? { ...input.trace, reasonCode: input.reasonCode, actionId: null }
      : { ...input.trace, reasonCode: input.reasonCode };
    return { noEmit: true, botDecision, ...(input.evaluationTrace ? { evaluationTrace: input.evaluationTrace } : {}) };
  }

  function sameCandidateTerms(first: AdviceCandidate, second: AdviceCandidate) {
    return JSON.stringify(first) === JSON.stringify(second);
  }

  async function runAdvisorChoicePhase({ room, bot, advisor, decisionContext, phase }: ChoiceTurn) {
    const game = room.game;
    const candidates = getBotChoiceCandidates(game, bot, phase);
    if (!candidates.length) return runPhase(phase, room, bot, game);
    // Capture the offer version before the asynchronous provider call. A human
    // may counter, cancel, or replace the deal while the AI is thinking; the
    // old choice must never be rebound to the newer offer after the await.
    const snapshot = choiceSnapshot(game, bot, phase);
    const decision = await chooseActionSafely(advisor, advisorRequestContext({ decisionContext, candidates, game }));
    const { botDecision: safeDecision, evaluationTrace } = splitEvaluationTrace(decision);
    const reasonCode = choiceStaleness(game, bot, phase, snapshot);
    if (reasonCode) {
      return noChoiceEmit({ decisionContext, safeDecision, evaluationTrace, phase, reasonCode, candidateIds: candidates.map(candidate => candidate.id) });
    }
    const selection = resolveChoiceSelection({ game, bot, phase, decision, candidates });
    const { selected } = selection;
    if (!selected) return runPhase(phase, room, bot, game);
    bindChoiceOfferIdentity({ selected, game, phase });
    const trace = choicePhaseTrace({ decisionContext, safeDecision, decision, phase, selection });
    return choiceActionResult({ room, bot, game, phase, selected, trace, evaluationTrace });
  }

  function botSeatStillLive(game: AdviceGame, bot: ActingBot | null | undefined) {
    if (!bot) return false;
    if (bot.bankrupt || bot.disconnected) return false;
    if (!Array.isArray(game?.players)) return true;
    return game.players.some(player => player?.id === bot.id && player === bot);
  }

  function pendingPaymentKey(game: AdviceGame) {
    const payment = game.pendingPayment;
    return payment ? `${payment.playerId}:${payment.amountRemaining}` : null;
  }

  function advisorTableSnapshot(game: AdviceGame): TableSnapshot {
    return {
      // The game generation: a rematch restarts the table, so the pre-roll
      // candidates of the previous game must never be played in the new one.
      gameStartedAt: game.startedAt ?? null,
      pendingTradeId: game.pendingTrade?.id || null,
      pendingContractId: game.pendingPlayerContract?.id || null,
      pendingPaymentId: pendingPaymentKey(game),
      auctionActive: Boolean(game.auction?.active)
    };
  }

  function advisorTableChanged(game: AdviceGame, snapshot: TableSnapshot) {
    return (game.startedAt ?? null) !== snapshot.gameStartedAt
      || (game.pendingTrade?.id || null) !== snapshot.pendingTradeId
      || (game.pendingPlayerContract?.id || null) !== snapshot.pendingContractId
      || pendingPaymentKey(game) !== snapshot.pendingPaymentId
      || Boolean(game.auction?.active) !== snapshot.auctionActive;
  }

  function advisorTurnTrace(parts: TraceData & { decision: AdviceResponse; candidates: readonly AdviceCandidate[] }): RequestTrace {
    const { decisionContext, safeDecision, decision, phase, candidates } = parts;
    return {
      ...decisionContext,
      ...safeDecision,
      phase,
      provider: decision?.provider || 'deterministic',
      fallback: decision?.fallback !== false,
      fallbackReason: decision?.fallbackReason || 'deterministic-advisor',
      candidateIds: candidates.map(candidate => candidate.id).filter(Boolean).slice(0, 24)
    };
  }

  function selectAdvisorCandidate(parts: ChoiceCheck) {
    const { game, bot, phase, decision, candidates } = parts;
    const requested = candidates.find(entry => entry.id === decision?.actionId);
    const currentCandidates = game.getBotCandidates(bot, { expanded: true, parity: true, postRoll: phase === 'post-roll' });
    const currentSelection = requested && currentCandidates.find(entry => entry.id === requested.id && sameCandidateTerms(entry, requested));
    return { requested, currentCandidates, currentSelection };
  }

  function advisorFallbackCandidate(phase: Phase, bot: ActingBot) {
    if (phase !== 'post-roll') return { id: 'roll', kind: 'roll' as const };
    if (Number(bot.cash) > 0 || bot.bankrupt) return { id: 'end-turn', kind: 'end-turn' as const };
    return { id: 'bankruptcy:zero-cash', kind: 'bankruptcy' as const };
  }

  // Kinds that end or pass the turn, or only talk: a refused action hands over
  // to the next ranked action first and reaches these only through the terminal
  // fallback, never by ending the turn on a refused build.
  const NON_ADVANCING_KINDS = new Set(['chat', 'end-turn', 'end-finance-window', 'bankruptcy', 'roll']);

  // A refused deal, market order or bet is never swapped for another. The next entry in static-score
  // order was never ranked against standing still, so the walk could buy units the planner rated
  // negative or send an unrelated loan offer. Only cash-raising kinds may stand in for each other.
  const NO_RETRY_KINDS = new Set(['trade', 'contract-propose', 'market', 'open-margin', 'reduce-margin', 'open-short', 'cover-short', 'settle-short-default', 'open-option', 'exercise-option', 'close-position', 'casino']);
  const LIQUIDATION_KINDS = new Set(['sell', 'mortgage']);

  function mayStandIn(rejected: AdviceCandidate, next: AdviceCandidate) {
    if (NO_RETRY_KINDS.has(next.kind)) return false;
    return !LIQUIDATION_KINDS.has(next.kind) || LIQUIDATION_KINDS.has(rejected.kind);
  }

  // A stale or unknown answer ends the decision on the turn rail; the next tick
  // decides again from fresh state. Falling to the top static score ran proposals.
  function staleAnswerFallback(candidates: readonly AdviceCandidate[]) {
    return candidates.find(candidate => ['roll', 'end-turn', 'end-finance-window'].includes(candidate.kind)) || candidates[0];
  }

  function runNextLegalCandidate({ room, bot, candidates, rejected, trace, evaluationTrace }: TryNextCandidate) {
    if (NO_RETRY_KINDS.has(rejected.kind)) return null;
    const start = candidates.indexOf(rejected);
    for (const next of candidates.slice(start + 1)) {
      if (NON_ADVANCING_KINDS.has(next.kind)) break;
      if (!mayStandIn(rejected, next)) continue;
      const nextAction = candidateAction(next, bot);
      const attempt = runCandidate(nextAction.type, room, bot, nextAction.candidate);
      if (attempt?.success !== false) {
        return attachBotDecision(attempt, { ...trace, actionId: next.id, fallbackReason: 'candidate-rejected', fallback: true }, evaluationTrace);
      }
    }
    return null;
  }

  function runAdvisorCandidate(parts: RunChoiceCandidate) {
    const { room, bot, phase, decision, candidates, trace, evaluationTrace } = parts;
    const game = room.game;
    const selection = selectAdvisorCandidate({ game, bot, phase, decision, candidates });
    const { requested, currentCandidates, currentSelection } = selection;
    if (requested?.kind === 'cancel-trade' && !currentSelection) {
      return attachBotDecision({ success: true, noEmit: true }, {
        ...trace,
        actionId: null,
        reasonCode: 'trade-changed',
        fallback: true,
        fallbackReason: 'trade-changed'
      }, evaluationTrace);
    }
    const candidate = currentSelection || staleAnswerFallback(currentCandidates);
    if (!candidate) {
      return attachBotDecision({ success: true, noEmit: true }, { ...trace, reasonCode: 'no-legal-action' }, evaluationTrace);
    }
    if (!currentSelection) {
      trace.reasonCode = 'stale-candidate';
      trace.fallbackReason = 'stale-candidate';
      trace.fallback = true;
    }
    const action = candidateAction(candidate, bot);
    const result = runCandidate(action.type, room, bot, action.candidate);
    if (result?.success !== false || action.type === 'roll') return attachBotDecision(result, trace, evaluationTrace);
    const nextLegal = runNextLegalCandidate({ room, bot, candidates: currentCandidates, rejected: candidate, trace, evaluationTrace });
    if (nextLegal) return nextLegal;
    const fallbackCandidate = advisorFallbackCandidate(phase, bot);
    const fallback = runCandidate(fallbackCandidate.kind, room, bot, fallbackCandidate);
    return attachBotDecision(fallback, { ...trace, actionId: fallbackCandidate.id, fallbackReason: 'candidate-rejected' }, evaluationTrace);
  }

  // A debt that is due and can be cured in full is paid before anything else, with
  // no advisor call (no planner score, no paid LLM request): letting a model or a
  // net-worth-neutral score choose `roll` instead costs the whole pledged basket.
  function runMandatoryObligation({ room, bot, phase, decisionContext, candidates }: { room: AdviceRoom; bot: ActingBot; phase: Phase; decisionContext: DecisionContext; candidates: AdviceCandidate[] }) {
    const mandatory = candidates.find(candidate => candidate.mandatory === true);
    if (!mandatory) return null;
    const action = candidateAction(mandatory, bot);
    const result = runCandidate(action.type, room, bot, action.candidate);
    if (result?.success === false) return null;
    const trace = advisorTurnTrace({
      decisionContext,
      safeDecision: { actionId: mandatory.id, confidence: 1, reasonCode: 'obligation-due' },
      decision: { provider: 'deterministic', fallback: false, fallbackReason: 'obligation-due' },
      phase,
      candidates
    });
    return attachBotDecision(result, trace, null);
  }

  // An advisor that throws (an adapter bug, a bad planner state) must not freeze the table: the state does not
  // change, so the same bot would be picked again every tick and throw again. Fall back to the deterministic
  // house choice for this one decision instead.
  async function chooseActionSafely(advisor: Advice | null | undefined, context: DecisionContext): Promise<AdviceResponse> {
    try {
      return await advisor!.chooseAction!(context);
    } catch (error) {
      // A deliberate stale-decision abort is control flow, not an advisor failure.
      const detail = error as { stale?: unknown; message?: unknown } | null | undefined;
      if (detail?.stale === true) throw error;
      console.error('Bot advisor failed; using the deterministic choice for this decision.', detail?.message || error);
      return deterministicChoice({ ...context, fallbackReason: 'advisor-error' });
    }
  }

  async function runAdvisorTurn({ room, bot, advisor, decisionContext = {}, phase = 'pre-roll' }: AdviceTurn) {
    const game = room.game;
    const candidates = game.getBotCandidates(bot, { expanded: true, parity: true, postRoll: phase === 'post-roll' });
    const obligation = runMandatoryObligation({ room, bot, phase, decisionContext, candidates });
    if (obligation) return obligation;
    // Snapshot table obligations before the async advisor call: a trade,
    // contract, payment, or auction arriving mid-thought must not be acted
    // on with a stale pre-roll candidate list (mirrors the choice phases).
    const snapshot = advisorTableSnapshot(game);
    const decision = await chooseActionSafely(advisor, advisorRequestContext({ decisionContext, candidates, game }));
    const { botDecision: safeDecision, evaluationTrace } = splitEvaluationTrace(decision);
    const trace = advisorTurnTrace({ decisionContext, safeDecision, decision, phase, candidates });
    // The advisor call is async; if the seat moved on while it thought, abort
    // the tick without emitting.
    if (game.getCurrentPlayer()?.id !== bot.id || !botSeatStillLive(game, bot)) {
      return advisorTurnNoEmission({ trace, reasonCode: 'seat-changed', evaluationTrace });
    }
    if (advisorTableChanged(game, snapshot)) {
      return advisorTurnNoEmission({ trace, reasonCode: 'table-changed', evaluationTrace, includeActionId: true });
    }
    return runAdvisorCandidate({ room, bot, phase, decision, candidates, trace, evaluationTrace });
  }
  return { chooseActionSafely, runAdvisorChoicePhase, runAdvisorTurn };
}

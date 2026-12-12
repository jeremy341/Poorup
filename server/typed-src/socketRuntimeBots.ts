// Bot turns and bot auction decisions: timers, locks, watchdogs and advisor staleness guards.

import type { presentationRemainingMs as remainingPresentation } from '../../public/gamePresentationTiming.js';
import type { contractResponderId as selectContractResponder } from '../contractLogic.js';
import type { RoomPlayer } from './rooms.js';
import type { botChatPayload as buildBotChat, runRoomTimer as guardRoomTimer } from './socketRuntimeHelpers.js';

type Timer = ReturnType<typeof setTimeout>;
type Schedule = (callback: () => void, delay: number) => Timer;
type Bot = Pick<RoomPlayer, 'id' | 'nickname' | 'cash' | 'position' | 'socketId' | 'isBot' | 'bankrupt' | 'disconnected'>;
type Contract = NonNullable<Parameters<typeof selectContractResponder>[0]>;
type MaybeContract = Contract | null | undefined;
type Auction = {
  active?: boolean;
  startedAt?: number;
  propertyTile?: { index?: number } | null;
  highestBid?: number;
  highestBidderId?: string | null;
  participants?: readonly string[];
  cooldownUntil?: unknown;
};
type MaybeAuction = Auction | null | undefined;
type DecisionInput = Record<string, unknown> & {
  actionId?: string | null;
  provider?: string | null;
  fallback?: boolean;
  fallbackReason?: string | null;
  confidence?: unknown;
  reasonCode?: string | null;
};
type DecisionResult = { success?: boolean; auctionStarted?: boolean; botDecision?: DecisionInput | null; botChat?: unknown; noEmit?: boolean };
type MaybeResult = DecisionResult | null | undefined;
type AuctionChoice = {
  candidates: ReadonlyArray<{ id: string }>;
  amount: number;
  actionId: string;
  decision?: DecisionInput | null;
};
type Game = {
  started?: boolean;
  startedAt?: number;
  lastWinner?: unknown;
  auction?: MaybeAuction;
  players: Bot[];
  presentationClock?: () => number;
  pendingPlayerContract?: MaybeContract;
  botDecisionSequence?: number;
  settings: { startingCash: number };
  globalEvent?: unknown;
  getPlayerById(id: string | undefined): Bot | null | undefined;
  recordBotDecisionTrace(decision: DecisionInput): DecisionInput;
};
type Room = {
  roomCode: string;
  destroyed?: boolean;
  game: Game;
  settings: { botBrain?: string; botDifficulty?: string };
  hasHumanSeats?(): boolean;
  runBotAction(id: string, action: (actor: string) => MaybeResult): MaybeResult;
  placeAuctionBid(actor: string, amount: number): MaybeResult;
};
type MaybeRoom = Room | null | undefined;
type Status = 'thinking' | 'chosen';
type Advisor = {
  timeoutMs?: unknown;
  chooseAction?(...args: unknown[]): unknown;
};
type MaybeAdvisor = Advisor | null | undefined;
type Metrics = { incrementMetric?(key: string, labels: { scope: string }): unknown };
type EmitTarget = { emit(event: string, payload: unknown): unknown };
type BotSchedulingContext = {
  io: { in(room: string): EmitTarget; to(socket: string): EmitTarget };
  botAdvisor?: MaybeAdvisor;
  metrics?: Metrics | null;
  now(): number;
  setTimeoutFn: Schedule;
  clearTimeoutFn(handle: Timer): void;
  auctionIds: WeakMap<Auction, number>;
  nextAuctionId: number;
  auctionBotTimers: Map<string, Timer>;
  auctionDecisionLocks: Set<string>;
  auctionEvaluations: Map<string, Map<string, string | null>>;
  botTimers: Map<string, Timer>;
  botDecisionLocks: Map<string, object>;
  botDecisionWatchdogs: Map<string, Timer>;
  scheduleAuctionFinish(room: Room): void;
  scheduleBotAuction(room: Room): void;
  emitRoomState(room: Room): void;
};
type SchedulingBindings = {
  presentationRemainingMs: typeof remainingPresentation;
  selectBotTurnTarget(game: Game): Bot | null | undefined;
  botMayStillAct(game: Game, bot: Bot): boolean;
  runBotTurn(room: Room, bot: Bot, advisor: MaybeAdvisor): Promise<MaybeResult>;
  resolvePurchaseOffer(room: Room, bot: Bot, result: MaybeResult): MaybeResult;
  isAuctionBotParticipant(auction: Auction, bot: Bot): boolean;
  decideBotAuction(input: { auction: Auction; bot: Bot; startingCash: number; game: Game; advisor: MaybeAdvisor; context: DecisionInput }): Promise<AuctionChoice>;
  buildBotStrategicContext(game: Game, bot: Bot, phase: 'auction', decisionSequence: number): DecisionInput;
  BOT_RULE_VERSION: string;
  botStatusPayload(advisor: MaybeAdvisor, room: Room, bot: Bot, status: Status, details: DecisionInput): unknown;
  botMovementSettleDelayMs(previousPositions: ReadonlyMap<string, number>, game: Game, now: number): number;
  scheduleBotTimer(schedule: Schedule, callback: () => void, kind: 'turn' | 'auction', minimumDelayMs?: number): Timer;
  noteBotFallback(metrics: Metrics | null | undefined, decision: DecisionInput): boolean;
  contractResponderId: typeof selectContractResponder;
  botChatPayload: typeof buildBotChat;
  runRoomTimer: typeof guardRoomTimer;
  BOT_DECISION_WATCHDOG_MS: number;
  BOT_DECISION_WATCHDOG_MARGIN_MS: number;
};

// Thrown by the guarded advisor when its answer arrives after the decision lost its lock or its room; the turn ends quietly.
// Thrown to abandon a decision the table has moved past. advisorLogic.chooseActionSafely passes anything marked `stale` straight
// through instead of treating it as an advisor failure.
class StaleBotDecision extends Error { stale = true; }

export function createBotsDomain(ctx: BotSchedulingContext, {
  presentationRemainingMs, selectBotTurnTarget, botMayStillAct, runBotTurn, resolvePurchaseOffer,
  isAuctionBotParticipant, decideBotAuction, buildBotStrategicContext, BOT_RULE_VERSION, botStatusPayload,
  botMovementSettleDelayMs, scheduleBotTimer, noteBotFallback, contractResponderId, botChatPayload, runRoomTimer,
  BOT_DECISION_WATCHDOG_MS, BOT_DECISION_WATCHDOG_MARGIN_MS,
}: SchedulingBindings) {
  const { io, botAdvisor, metrics, now, setTimeoutFn, clearTimeoutFn } = ctx;
  const turnGenerations = new WeakMap<Room, Game['startedAt']>();

  function auctionBotKey(roomCode: string, auction: Auction, botId: string) {
    if (!ctx.auctionIds.has(auction)) ctx.auctionIds.set(auction, ++ctx.nextAuctionId);
    return `${roomCode}:${ctx.auctionIds.get(auction)}:${botId}`;
  }

  function clearBotAuctionTimersForRoom(roomCode: string) {
    for (const [botKey, timer] of ctx.auctionBotTimers) {
      if (!botKey.startsWith(`${roomCode}:`)) continue;
      clearTimeoutFn(timer);
      ctx.auctionBotTimers.delete(botKey);
    }
  }

  function turnRoomReady(room: MaybeRoom): room is Room {
    if (!room?.game.started) return false;
    if (room.destroyed) return false;
    if (humanlessTable(room)) return false;
    // Auctions have their own participant timer. Keeping the ordinary turn
    // queue out of this phase prevents the current seat from issuing a
    // rejected pass/bid while a different bot is the auction participant.
    if (room.game.auction?.active) return false;
    return !botTurnPending(room);
  }

  // A started table whose last human seat is gone is dead: bots playing on, and
  // calling the paid advisor, would only burn budget until the empty-room GC
  // collects the room. (Room-shaped test doubles without the method are left alone.)
  function humanlessTable(room: Room) {
    return typeof room.hasHumanSeats === 'function' && !room.hasHumanSeats();
  }

  function clearFinishedBotTurn(roomCode: string) {
    const turn = ctx.botTimers.get(roomCode);
    const watchdog = ctx.botDecisionWatchdogs.get(roomCode);
    ctx.botTimers.delete(roomCode);
    ctx.botDecisionLocks.delete(roomCode);
    ctx.botDecisionWatchdogs.delete(roomCode);
    if (turn) clearTimeoutFn(turn);
    if (watchdog) clearTimeoutFn(watchdog);
  }

  function syncTurnGeneration(room: Room) {
    // End-state broadcasts normally release the prior game's turn. Also
    // check the game generation at rematch start if that broadcast was skipped.
    const generation = room.game.startedAt;
    if (!room.game.started || turnGenerations.get(room) !== generation) {
      clearFinishedBotTurn(room.roomCode);
      turnGenerations.set(room, generation);
    }
  }

  function scheduledBot(room: Room) {
    if (!turnRoomReady(room)) return;
    const bot = selectBotTurnTarget(room.game);
    if (!bot?.isBot) return;
    if (bot.bankrupt) return;
    if (bot.disconnected) return;
    return bot;
  }

  function scheduleBotTurn(room: MaybeRoom, movementDelayMs = 0) {
    if (!room) return;
    syncTurnGeneration(room);
    const bot = scheduledBot(room);
    if (!bot) return;
    const timer = scheduleBotTimer(
      setTimeoutFn,
      () => {
        if (ctx.botTimers.get(room.roomCode) !== timer) return;
        return runRoomTimer('bot-turn', room.roomCode, () => beginBotTurn(room, bot));
      },
      'turn',
      Math.max(movementDelayMs, presentationRemainingMs(room.game, now()))
    );
    ctx.botTimers.set(room.roomCode, timer);
  }

  function botTurnPending(room: Room) {
    if (ctx.botTimers.has(room.roomCode)) return true;
    return ctx.botDecisionLocks.has(room.roomCode);
  }

  function beginBotTurn(room: Room, bot: Bot) {
    ctx.botTimers.delete(room.roomCode);
    // The timer was armed while a human was still seated: if the last one left since, the table is dead.
    if (humanlessTable(room)) return;
    const remaining = presentationRemainingMs(room.game, now());
    if (remaining > 0) return scheduleBotTurn(room, remaining);
    room.game.presentationClock = now;
    // The decision owns the lock through its token. The watchdog frees a lock
    // whose decision never settles (a stalled provider the advisor could not
    // abort); a stale completion then cannot free the lock a newer one holds.
    const token = {};
    ctx.botDecisionLocks.set(room.roomCode, token);
    const watchdog = setTimeoutFn(
      () => runRoomTimer('bot-decision-watchdog', room.roomCode, () => finishBotTurn(room, token)),
      botDecisionWatchdogMs()
    );
    ctx.botDecisionWatchdogs.set(room.roomCode, watchdog);
    const previousPositions = new Map(room.game.players.map(player => [player.id, player.position]));
    runBotDecision(room, bot, () => ctx.botDecisionLocks.get(room.roomCode) !== token)
      .catch(error => {
        if (error instanceof StaleBotDecision) return;
        // A failed bot decision must not escape the timer callback: an
        // uncaught error here would take the whole process down. The room
        // stays alive and the watchdog/next action retries naturally.
        console.error(`Bot turn failed in room ${room.roomCode}:`, error);
      })
      .finally(() => {
        clearTimeoutFn(watchdog);
        if (ctx.botDecisionWatchdogs.get(room.roomCode) === watchdog) ctx.botDecisionWatchdogs.delete(room.roomCode);
        finishBotTurn(room, token, botMovementSettleDelayMs(previousPositions, room.game, now()));
      });
  }

  function botDecisionWatchdogMs() {
    return Math.max(BOT_DECISION_WATCHDOG_MS, (Number(botAdvisor?.timeoutMs) || 0) + BOT_DECISION_WATCHDOG_MARGIN_MS);
  }

  function publishBotDecision(room: Room, bot: Bot, result: MaybeResult) {
    if (result?.botDecision) {
      const trace = room.game.recordBotDecisionTrace(result.botDecision);
      noteBotFallback(metrics, trace);
      emitBotStatus(room, bot, 'chosen', trace);
    }
    if (result?.botChat) {
      const chat = botChatPayload(bot, result.botChat);
      if (chat) io.in(room.roomCode).emit('chat-message', chat);
    }
  }

  function applyBotDecisionOutcome(room: Room, bot: Bot, result: MaybeResult) {
    publishBotDecision(room, bot, result);
    if (result?.noEmit) return;
    // Tail purchase resolution, second half of the post-roll double-check.
    const outcome = presentationRemainingMs(room.game, now()) === 0 ? resolvePurchaseOffer(room, bot, result) : result;
    // A bot's declined or unaffordable landing opens an auction that nothing
    // else arms a finish timer for; with no bids it would never close.
    if (outcome?.auctionStarted) ctx.scheduleAuctionFinish(room);
    ctx.emitRoomState(room);
  }

  // A contract the bot just created (or countered) is pushed to its human
  // recipient, as a human's proposal is, so the offer is not silent.
  function notifyBotContractOffer(room: Room, priorContract: MaybeContract) {
    const contract = room.game.pendingPlayerContract;
    if (!contract || contract === priorContract) return;
    const recipient = room.game.getPlayerById(contractResponderId(contract));
    if (!recipient || recipient.isBot || !recipient.socketId) return;
    io.to(recipient.socketId).emit('player-contract-offer', { contract });
  }

  // A decision that went stale must not act on its late answer: the advisor
  // call throws as it returns, which ends the turn before any action runs.
  function abortableAdvisor(isStale: () => boolean) {
    if (!botAdvisor || typeof botAdvisor.chooseAction !== 'function') return botAdvisor;
    return new Proxy(botAdvisor, {
      get(target, property) {
        if (property === 'chooseAction') {
          return async (...args: unknown[]) => {
            const decision = await target.chooseAction!(...args);
            if (isStale()) throw new StaleBotDecision();
            return decision;
          };
        }
        const value = Reflect.get(target, property, target);
        return typeof value === 'function' ? value.bind(target) : value;
      }
    });
  }

  // A decision whose lock the watchdog released, whose room is gone, or whose match has ended must not act on a late answer: the
  // advisor call throws as it returns, ending the turn before any action runs. endGame leaves the room alive, so the finished match
  // is judged by the game itself.
  function botDecisionIsStale(room: Room, lockLost: () => boolean) {
    return () => room.destroyed
      || lockLost()
      || !room.game?.started
      || Boolean(room.game?.lastWinner);
  }

  async function runBotDecision(room: Room, bot: Bot, lockLost: () => boolean = () => false) {
    // Re-read live state: seats, pendings, and votes may have changed while
    // this timer was queued. The decision policy itself lives in
    // botLogic.js and is covered by server/botLogic.test.js.
    if (!botMayStillAct(room.game, bot)) return;
    if (room.destroyed) return;
    const decisionSequence = (room.game.botDecisionSequence || 0) + 1;
    emitBotStatus(room, bot, 'thinking', { decisionSequence });
    const priorContract = room.game.pendingPlayerContract;
    const isStale = botDecisionIsStale(room, lockLost);
    const result = await runBotTurn(room, bot, abortableAdvisor(isStale));
    if (isStale()) return;
    notifyBotContractOffer(room, priorContract);
    applyBotDecisionOutcome(room, bot, result);
  }

  function emitBotStatus(room: Room, bot: Bot, state: Status, details: DecisionInput = {}) {
    io.in(room.roomCode).emit('bot-status', botStatusPayload(botAdvisor, room, bot, state, details));
  }

  function finishBotTurn(room: Room, token: object, movementDelayMs = 0) {
    // Only the decision holding the lock may release it.
    if (ctx.botDecisionLocks.get(room.roomCode) !== token) return;
    ctx.botDecisionLocks.delete(room.roomCode);
    scheduleBotTurn(room, movementDelayMs);
    ctx.scheduleBotAuction(room);
  }

  function activeAuction(room: MaybeRoom) {
    if (!room) return null;
    if (room.destroyed) return null;
    const auction = room.game.auction;
    if (!auction?.active) return null;
    return auction;
  }

  function scheduleBotAuction(room: MaybeRoom) {
    const auction = activeAuction(room);
    if (!auction || !room) return;
    if (humanlessTable(room)) return;
    const roomCode = room.roomCode;
    const evaluated = ctx.auctionEvaluations.get(roomCode) || new Map<string, string | null>();
    ctx.auctionEvaluations.set(roomCode, evaluated);

    // Start every eligible bot's thinking timer independently. In particular,
    // a slow or waiting AI bot must not prevent a funded rival from bidding.
    for (const bot of room.game.players) {
      if (!isAuctionBotParticipant(auction, bot)) continue;
      if (evaluated.get(bot.id) === auctionIdentity(auction, bot)) continue;
      const botKey = auctionBotKey(roomCode, auction, bot.id);
      if (ctx.auctionBotTimers.has(botKey) || ctx.auctionDecisionLocks.has(botKey)) continue;
      const timer = scheduleBotTimer(
        setTimeoutFn,
        () => runRoomTimer('bot-auction', roomCode, () => {
          beginBotAuctionBid(room, bot, roomCode, botKey, auction).catch(error => {
            console.error(`Bot auction decision failed in room ${roomCode}:`, error);
          });
        }),
        'auction'
      );
      ctx.auctionBotTimers.set(botKey, timer);
    }
  }

  async function beginBotAuctionBid(room: Room, bot: Bot, roomCode: string, botKey: string, expectedAuction: Auction) {
    ctx.auctionBotTimers.delete(botKey);
    if (ctx.auctionDecisionLocks.has(botKey)) return;
    ctx.auctionDecisionLocks.add(botKey);
    try {
      await beginBotAuctionBidUnlocked(room, bot, roomCode, expectedAuction);
    } finally {
      ctx.auctionDecisionLocks.delete(botKey);
      if (!room.destroyed) ctx.scheduleBotAuction(room);
    }
  }

  function announceBotAuctionDecision(room: Room, bot: Bot): DecisionInput {
    const decisionSequence = (room.game.botDecisionSequence || 0) + 1;
    room.game.botDecisionSequence = decisionSequence;
    emitBotStatus(room, bot, 'thinking', { decisionSequence, phase: 'auction' });
    return {
      botId: bot.id,
      botBrain: room.settings.botBrain || 'auto',
      botDifficulty: room.settings.botDifficulty || 'table',
      gameId: `${room.roomCode}:${room.game.startedAt || 'pending'}`,
      decisionSequence,
      ruleVersion: BOT_RULE_VERSION,
      ...buildBotStrategicContext(room.game, bot, 'auction', decisionSequence)
    };
  }

  function botAuctionDecisionIsCurrent(room: Room, expectedAuction: Auction, auctionVersion: string | null, bot: Bot) {
    if (room.destroyed) return false;
    if (room.game.auction !== expectedAuction) return false;
    // A spectator can leave without changing the auction or the bot's state.
    if (humanlessTable(room)) return false;
    return sameAuction(room.game.auction, auctionVersion, bot);
  }

  type AuctionEvaluation = { key: string; auctionVersion: string | null; context: DecisionInput };

  function auctionPolicyTrace({ actionId, decision }: AuctionChoice) {
    const invalid = actionId !== decision?.actionId;
    return {
      ...decision,
      provider: decision?.provider || 'deterministic',
      fallback: invalid || decision?.fallback !== false,
      fallbackReason: invalid ? 'invalid-auction-action' : decision?.fallbackReason || 'auction-policy',
      actionId,
      confidence: Number.isFinite(Number(decision?.confidence)) ? decision!.confidence : 0.55,
    };
  }

  function recordBotAuctionTrace(room: Room, context: DecisionInput, choice: AuctionChoice, result: MaybeResult) {
    const { candidates, decision } = choice;
    return room.game.recordBotDecisionTrace({
      ...context,
      phase: 'auction',
      ...auctionPolicyTrace(choice),
      success: result?.success !== false,
      reasonCode: result?.success === false ? 'auction-rejected' : decision?.reasonCode || 'auction-policy',
      candidateIds: candidates.map(candidate => candidate.id)
    });
  }

  function bidStillCoolingDown(room: Room, result: MaybeResult) {
    return result?.success === false && Number(room.game.auction?.cooldownUntil) > Date.now();
  }

  function applyBotAuctionChoice(room: Room, bot: Bot, evaluation: AuctionEvaluation, choice: AuctionChoice) {
    const { key, auctionVersion, context } = evaluation;
    const { amount, actionId } = choice;
    const shouldBid = actionId === 'auction:bid';
    const result = shouldBid ? room.runBotAction(bot.id, actor => room.placeAuctionBid(actor, amount)) : { success: true };
    // A bid that only collided with the bid cooldown was not a decision against
    // this state: leave the identity unevaluated so the re-arm in the caller
    // tries again once the cooldown has passed, and record nothing for it.
    if (shouldBid && bidStillCoolingDown(room, result)) return;
    ctx.auctionEvaluations.get(key)?.set(bot.id, auctionVersion);
    if (shouldBid && result?.success) ctx.scheduleAuctionFinish(room);
    const trace = recordBotAuctionTrace(room, context, choice, result);
    noteBotFallback(metrics, trace);
    emitBotStatus(room, bot, 'chosen', trace);
    ctx.emitRoomState(room);
  }

  async function beginBotAuctionBidUnlocked(room: Room, bot: Bot, key: string, expectedAuction: Auction) {
    if (room.game.auction !== expectedAuction || !expectedAuction.active) return;
    // Same guard as beginBotTurn: no paid advisor call for a table whose last human seat is gone.
    if (humanlessTable(room)) return;
    const auctionVersion = auctionIdentity(room.game.auction, bot);
    const context = announceBotAuctionDecision(room, bot);
    const choice = await decideBotAuction({
      auction: room.game.auction,
      bot,
      startingCash: room.game.settings.startingCash,
      game: room.game,
      advisor: botAdvisor,
      context: { ...context, event: room.game.globalEvent }
    });
    if (!botAuctionDecisionIsCurrent(room, expectedAuction, auctionVersion, bot)) return;
    applyBotAuctionChoice(room, bot, { key, auctionVersion, context }, choice);
  }

  function auctionIdentity(auction: MaybeAuction, bot: Bot | null | undefined) {
    if (!auction) return null;
    return JSON.stringify({
      ...auctionIdentityFields(auction),
      ...auctionBotIdentityFields(bot)
    });
  }

  function sameAuction(auction: MaybeAuction, identity: string | null, bot: Bot) {
    return Boolean(auction?.active && identity && auctionIdentity(auction, bot) === identity);
  }

  Object.assign(ctx, {
    scheduleBotTurn,
    scheduleBotAuction,
    clearBotAuctionTimersForRoom,
    activeAuction
  });
}

// Spread order is part of the serialized evaluation key: auction fields must
// stay first and in this order, followed by the bot's available state.
function auctionIdentityFields(auction: Auction) {
  return {
    startedAt: auction.startedAt || 0,
    tileIndex: auction.propertyTile?.index ?? null,
    highestBid: Number(auction.highestBid || 0),
    highestBidderId: auction.highestBidderId || null,
    participants: [...(auction.participants || [])]
  };
}

function auctionBotIdentityFields(bot: Bot | null | undefined) {
  return {
    botId: bot?.id || null,
    botCash: Number(bot?.cash || 0),
    botBankrupt: bot?.bankrupt === true,
    botDisconnected: bot?.disconnected === true
  };
}

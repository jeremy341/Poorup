// One ordered state consumer for both clients. DOM work and all commands
// continue through the existing host callbacks; this only applies snapshots.
import {
  planTableWalks, projectDeedLayers, projectJail, projectPendingPurchase, projectSeat, projectSeatOrder, projectTurnStage,
} from './tableState.js';
import { projectAuction, projectFlights, projectRoomActivity, projectRoomSettings, projectVoteKick } from './snapshotViews.js';
import { reconcileTurnLock } from './turnState.js';
import type { TurnState } from './turnState.js';
import { createTimedPresentation } from './presentation.js';
import { normalizeFinalPlacements } from './results.js';

type Fields = Readonly<Record<string, unknown>>;
type Phase = TurnState['phase'];
type Tiles = Parameters<typeof projectDeedLayers>[0];
type GameSeatPacket = Parameters<typeof projectSeatOrder>[0];
type RoomSeatPacket = Parameters<typeof projectSeatOrder>[1];
type MovementOptions = Readonly<{
  startedAt: number;
  path?: readonly number[];
  stepMs?: number;
  pacing?: 'uniform' | 'accelerated';
}>;
type MovementResult = void | { readonly motionSkipped?: boolean };
type LocalMovement = { readonly player: ClientSeat; readonly from: number; readonly to: number };

interface ClientSeat {
  readonly id: string;
  readonly clientId?: string;
  readonly serverId?: string;
  readonly name: string;
  readonly cash: number;
  readonly pos: number;
  readonly spectating?: boolean;
  readonly bankrupt?: boolean;
  readonly inDebt?: boolean;
  readonly online?: boolean;
  visualCash?: number;
  visualPos?: number;
}
interface RoomPacket extends RoomSeatPacket {
  readonly roomCode?: string | null;
  readonly visibility?: string;
  readonly hostId?: string | null;
  readonly board?: { readonly variant?: string } | null;
  readonly ruleset?: (Fields & { readonly boardVariant?: string }) | null;
  readonly settings?: Fields & { readonly boardVariant?: string };
  readonly voteKick?: unknown;
}
interface ContractOffer extends Fields {
  readonly id?: string;
  readonly counterDepth?: number;
  readonly toPlayerId?: string;
  readonly fromPlayerId?: string;
}
interface Contracts extends Fields {
  readonly pending?: ContractOffer | null;
  readonly active?: readonly unknown[];
}
interface TradeOffer extends Fields { readonly id?: string; readonly receivedAt?: number }
interface DebtDue extends Fields {
  readonly playerId?: string | null;
  readonly amountRemaining?: number;
  readonly creditorId?: string | null;
  readonly reason?: string;
}
interface GamePacket extends GameSeatPacket {
  readonly started?: boolean;
  readonly startedAt?: number | null;
  readonly boardVariant?: string;
  readonly presentation?: (Fields & { readonly gameStartedAt?: number | null }) | null;
  readonly diceRollSequence?: number;
  readonly lastDice?: readonly number[];
  readonly roundNumber?: number;
  readonly globalEvent?: unknown;
  readonly playerContracts?: Contracts | null;
  readonly pendingTrade?: TradeOffer | null;
  readonly economy?: unknown;
  readonly tiles?: Tiles;
  readonly flights?: unknown;
  readonly feed?: unknown;
  readonly auction?: unknown;
  readonly vacationPool?: number;
  readonly lastFlight?: Parameters<typeof planTableWalks>[2];
  readonly pendingSponsoredPurchase?: unknown;
  readonly pendingPayment?: DebtDue | null;
  readonly lastWinner?: { readonly id: string; readonly nickname?: string } | null;
  readonly lastEndReason?: string | null;
  readonly finalPlacements?: unknown;
}
interface Snapshot {
  readonly room: RoomPacket;
  readonly game: GamePacket;
  readonly serverTime?: number;
}
type Layers = ReturnType<typeof projectDeedLayers>;
interface CoreProjection extends NonNullable<Parameters<typeof projectSeatOrder>[3]> {
  readonly owners: Layers['owners'];
  readonly houses: Layers['houses'];
  readonly mortgaged: Layers['mortgaged'];
  readonly jail: Record<string, number>;
  readonly turnStage: TurnState['turnStage'];
  readonly pendingBuyTile: number | null;
}

interface SyncState extends TurnState {
  readonly clientId: string;
  readonly suppressRoomUpdates: boolean;
  players: readonly ClientSeat[];
  phase: Phase;
  turnIndex: number;
  turnStage: TurnState['turnStage'];
  presentationBusy: boolean;
  serverTimeOffset: number;
  serverTiles: Tiles;
  serverGameStartedAt?: number;
  hasPresentationRecord?: boolean;
  roomCode: string;
  roomVisibility: 'private' | 'public';
  hostId: string | null;
  boardVariant: string;
  ruleset: Fields | null;
  settings: Fields;
  log: string[];
  activityRoomCode: string;
  activityNotices: readonly unknown[];
  lastGameFeed: readonly unknown[];
  voteKick: ReturnType<typeof projectVoteKick>;
  roundNumber: number;
  gameStarted: boolean;
  gameOver: unknown;
  finalPlacements: Record<string, number> | null;
  dice: readonly number[];
  diceRollSequence: number;
  globalEvent: unknown;
  playerContracts: Contracts;
  pendingTrade: TradeOffer | null;
  offers: readonly (TradeOffer | null)[];
  playerContractOffer: ContractOffer | null;
  flights: ReturnType<typeof projectFlights>;
  auction: ReturnType<typeof projectAuction>;
  pendingDebt: DebtDue | null;
  debtRescueDismissed: boolean;
  pool: number;
  owners: Layers['owners'];
  houses: Layers['houses'];
  mortgaged: Layers['mortgaged'];
  jail: Record<string, number>;
  sponsorship: unknown;
}
export interface GameplayHost {
  setConnectionStatus(status: 'online'): void;
  gameViewVisible(): boolean;
  showView(view: 'game'): void;
  renderAll(): void;
  startPieceWalk(id: string, from: number, to: number, options: MovementOptions): MovementResult | Promise<MovementResult>;
  rebuildBoard?(): void;
  announceDiceRoll?(total: number): void;
  cancelPieceMovement?(): void;
  syncOfferSurface?(): void;
  placePiecesSoon(): void;
  noticeContractOffer?(offer: ContractOffer, proposerName: string): void;
  openAuctionSurface(): void;
  closeAuctionSurface(): void;
  retireButton(): HTMLButtonElement | null;
  bankruptcyHidden(): boolean;
  hideBankruptcyModal(): void;
  refreshDebtDecision?(): void;
  openBankruptcyModal(index: number, amount: number, creditorId: string | null | undefined, reason: string): void;
  showGameOver(name: string, winnerId: string, endReason: string | null): void;
}
interface SyncEnvironment {
  readonly document?: Document;
  readonly state: SyncState;
  readonly diceRollMs: number;
  readonly landingDelayMs: number;
  readonly diceRollSequenceTracker: {
    receive(snapshot: { readonly roomCode: string; readonly sequence?: number; readonly dice?: readonly number[] }): number | null;
  };
  tileCount(): number;
  setBoardVariant(next: string): unknown;
  reconcileTradeOfferDismissal(roomCode: string, offerId: string | null): void;
  resetMarketHistory(): void;
  syncEconomy(game: GamePacket): void;
}

export const AUCTION_MS = 5000;

export function createGameplayStateSync(env: SyncEnvironment) {
  const { document, state, diceRollSequenceTracker, diceRollMs, landingDelayMs } = env;
  let movementRevision = 0;
  let movementCompletion: Promise<void> = Promise.resolve();
  let debtSurfaceRevision = 0;
  let winnerSurfaceRevision = 0;
  let presentationHost: GameplayHost | null = null;
  let syncingPresentation = false;
  const presentationQueue = createTimedPresentation(diceRollMs, {
    now: () => Date.now() + (state.serverTimeOffset || 0),
    onChange: () => {
      applyPresentationProjection();
      if (!syncingPresentation) presentationHost?.renderAll();
    },
    setRolling: value => { state.rolling = value; if (!syncingPresentation) presentationHost?.renderAll(); },
    announceTotal: (total, dice) => { state.dice = dice; presentationHost?.announceDiceRoll?.(total); },
    animateSegment: (segment, record) => {
      const actor = state.players.find(player => player.serverId === record.actorId);
      if (!actor) return Promise.resolve();
      const elapsed = Math.max(0, Date.now() + (state.serverTimeOffset || 0) - record.startedAt - segment.offsetMs);
      const startedAt = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - elapsed;
      return presentationHost?.startPieceWalk(actor.id, segment.from, segment.to, { ...segment, startedAt });
    },
    cancelMovement: () => presentationHost?.cancelPieceMovement?.(),
  });

  function applyPresentationProjection() {
    state.presentationBusy = presentationQueue.busy;
    for (const player of state.players) {
      player.visualCash = player.cash - (player.serverId ? presentationQueue.pendingCashFor(player.serverId) : 0);
      player.visualPos = player.serverId ? presentationQueue.positionFor(player.serverId) : undefined;
    }
  }

  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') presentationQueue.reconcile();
    });
  }

  function num(value: unknown): number {
    return Number(value) || 0;
  }

  function orDefault<T, F>(value: T, fallbackValue: F): NonNullable<T> | F {
    return value || fallbackValue;
  }

  function arrayOr<T>(value: readonly T[] | undefined): readonly T[] {
    if (Array.isArray(value)) return value;
    return [];
  }

  function findLocalPlayerId(serverId: string): string | null {
    const player = state.players.find((candidate) => candidate.serverId === serverId);
    if (player) return player.id;
    return null;
  }

  function localServerId(): string | null {
    // Never assume sort order: spectators, placeholders, and duplicate-tab
    // clientIds can all leave someone else at index 0.
    const self = state.players.find((candidate) => candidate.clientId === state.clientId);
    return self?.serverId || null;
  }

  function syncClock(snapshot: Snapshot): void {
    const serverTime = Number(snapshot.serverTime);
    if (Number.isFinite(serverTime) && serverTime > 0) state.serverTimeOffset = serverTime - Date.now();
  }

  function previousPositionsOf() {
    return new Map(state.players.map((player) => [player.id, num(player.pos)]));
  }

  function boardVariantFor(room: RoomPacket, game: GamePacket | null): string {
    return room.board?.variant || room.ruleset?.boardVariant || room.settings?.boardVariant || game?.boardVariant || "standard-40";
  }

  function syncRoomCode(room: RoomPacket): void {
    if (!Object.hasOwn(room, "roomCode")) return;
    const roomCode = orDefault(room.roomCode, "");
    if (state.activityRoomCode !== roomCode) {
      state.offers = [];
      state.activityRoomCode = roomCode;
      state.activityNotices = [];
      state.lastGameFeed = [];
      env.resetMarketHistory();
    }
    state.roomCode = roomCode;
  }

  function syncRoom(room: RoomPacket, game: GamePacket | null = null): boolean {
    const nextVariant = boardVariantFor(room, game);
    const changed = state.boardVariant !== nextVariant;
    syncRoomCode(room);
    state.roomVisibility = orDefault(room.visibility === "public" ? "public" : null, "private");
    state.hostId = room.hostId || null;
    state.boardVariant = nextVariant;
    state.ruleset = room.ruleset || null;
    state.voteKick = projectVoteKick(room.voteKick);
    return changed;
  }

  function syncServerTiles(game: GamePacket): void {
    state.serverTiles = arrayOr(game.tiles);
  }

  function serverPlayerView(player: Parameters<typeof projectSeat>[0], core: Parameters<typeof projectSeat>[2] = null) {
    return projectSeat(player, state.clientId, core);
  }

  function orNull<T>(value: T): NonNullable<T> | null {
    return value || null;
  }

  function isStartedTransition(game: Pick<GamePacket, "started"> | null, previousState: Pick<SyncState,"gameStarted" | "phase"> = state): boolean {
    return Boolean(game?.started) && (!previousState.gameStarted || previousState.phase !== "playing");
  }

  function syncTradeOffers(game: GamePacket): void {
    state.pendingTrade = orNull(game.pendingTrade);
    const pendingTradeId = state.pendingTrade?.id || null;
    if (Object.hasOwn(game, "pendingTrade")) {
      env.reconcileTradeOfferDismissal(state.roomCode, pendingTradeId);
    }
    // Race grace: an offer that just arrived via socket may precede the
    // snapshot carrying it. Keep fresh arrivals 15s instead of wiping the
    // inbox (and the open modal) out from under them.
    const now = Date.now();
    state.offers = pendingTradeId
      ? (state.offers || []).filter(offer => offer?.id === pendingTradeId)
      : (state.offers || []).filter(offer => now - (Number(offer?.receivedAt) || 0) < 15000);
  }

  function syncRoundFlags(game: GamePacket): void {
    const nextRoundNumber = num(game.roundNumber);
    const nextGameStarted = Boolean(game.started);
    const startedTransition = isStartedTransition(game);
    if (nextRoundNumber !== state.roundNumber || startedTransition) {
      state.gameOver = null;
    }
    state.finalPlacements = normalizeFinalPlacements(game);
    state.gameStarted = nextGameStarted;
    state.dice = diceOf(game);
    state.diceRollSequence = Math.max(0, num(game.diceRollSequence));
    state.roundNumber = nextRoundNumber;
    state.globalEvent = orNull(game.globalEvent);
    state.playerContracts = orDefault(game.playerContracts, { pending: null, active: [] });
    syncTradeOffers(game);
  }

  function diceOf(game: GamePacket): readonly number[] {
    if (Array.isArray(game.lastDice)) return game.lastDice;
    return [0, 0];
  }

  let announcedContractOfferKey = "";

  function contractOfferKey(offer: ContractOffer): string {
    return `${offer?.id ?? ""}:${Math.max(0, Math.floor(Number(offer?.counterDepth) || 0))}`;
  }

  // The socket event and the snapshot can both carry the same offer; whichever
  // arrives first announces it and the other stays quiet.
  function markContractOfferAnnounced(offer: ContractOffer | null): void {
    announcedContractOfferKey = offer?.id ? contractOfferKey(offer) : "";
  }

  function syncContractOffer(host: GameplayHost): void {
    const pending = state.playerContracts.pending;
    if (!pending) {
      state.playerContractOffer = null;
      announcedContractOfferKey = "";
      return;
    }
    const contractDepth = Math.max(0, Math.floor(Number(pending.counterDepth) || 0));
    const responderId = contractDepth % 2 === 0 ? pending.toPlayerId : pending.fromPlayerId;
    if (responderId === localServerId()) {
      state.playerContractOffer = pending;
      // Bot-created offers send no socket event, so the snapshot raises the notice.
      const key = contractOfferKey(pending);
      if (key !== announcedContractOfferKey) {
        announcedContractOfferKey = key;
        const proposerId = responderId === pending.toPlayerId ? pending.fromPlayerId : pending.toPlayerId;
        const proposer = state.players.find(player => player.serverId === proposerId);
        host?.noticeContractOffer?.(pending, proposer?.name || "A player");
      }
      return;
    }
    state.playerContractOffer = null;
  }

  function syncFlights(game: GamePacket): void {
    state.flights = projectFlights(game.flights);
  }

  function phaseOf(game: GamePacket): Phase {
    if (game.started) return "playing";
    if (state.phase === "setup") return "setup";
    return "lobby";
  }

  function syncLog(game: Pick<GamePacket, "feed"> = {}): void {
    const { rawFeed, log } = projectRoomActivity(game.feed, state.activityNotices);
    state.lastGameFeed = rawFeed;
    state.log = log;
  }

  function syncRoomSettings(room: RoomPacket): void {
    const { settings, ruleset } = projectRoomSettings(room, state.settings, state.ruleset);
    state.settings = settings;
    state.ruleset = ruleset;
  }

  function syncAuction(game: GamePacket): void {
    state.auction = projectAuction(game.auction, findLocalPlayerId);
  }

  function syncView(host: GameplayHost): void {
    if (state.phase === "home") return;
    if (!host.gameViewVisible()) return;
    host.showView("game");
  }

  function afterPieceMovement(callback: () => void | Promise<void>): Promise<void> {
    const revision = movementRevision;
    const roomCode = state.roomCode;
    const gameStartedAt = state.serverGameStartedAt;
    return Promise.all([movementCompletion, presentationQueue.whenIdle()]).then(async () => {
      if (roomCode !== state.roomCode || gameStartedAt !== state.serverGameStartedAt) return;
      if (revision !== movementRevision) return afterPieceMovement(callback);
      if (!state.hasPresentationRecord) await new Promise(resolve => setTimeout(resolve, landingDelayMs));
      if (roomCode !== state.roomCode || gameStartedAt !== state.serverGameStartedAt) return;
      return callback();
    });
  }

  function scheduleWalks(movementPlans: readonly LocalMovement[], host: GameplayHost): void {
    if (!movementPlans.length) return;
    const plans = movementPlans;
    const startedAt = typeof performance !== "undefined" && typeof performance.now === "function" ? performance.now() : Date.now();
    movementRevision += 1;
    let completeBatch = () => {};
    const scheduledWalks = new Promise<void>(resolve => { completeBatch = resolve; });
    movementCompletion = Promise.all([movementCompletion, scheduledWalks]).then(() => undefined);
    const start = () => {
      const walks = plans.map(({ player, from, to }) => {
        try {
          return Promise.resolve(host.startPieceWalk(player.id, from, to, { startedAt }));
        } catch {
          return Promise.resolve();
        }
      });
      Promise.allSettled(walks).then(completeBatch);
    };
    // Claim the pawn's old position before renderAll places every piece from
    // the new authoritative snapshot. placePieces leaves an active walk alone.
    start();
  }

  let snoozedAuctionId: string | null = null;

  /** Remember that the player dismissed the auction surface. The snooze is keyed
   *  to the auction id: it holds for that auction's whole life (no timer that
   *  reopens the card mid-bidding and steals focus) and never hides the next one. */
  function snoozeAuctionSurface(auctionId = state.auction?.id): void {
    if (auctionId == null) return;
    snoozedAuctionId = auctionId;
  }

  function syncAuctionSurface(host: GameplayHost): void {
    if (state.auction) {
      if (snoozedAuctionId === state.auction.id) return;
      snoozedAuctionId = null;
      host.openAuctionSurface();
      return;
    }
    snoozedAuctionId = null;
    host.closeAuctionSurface();
  }

  function retireAllowed(): boolean {
    if (state.phase !== "playing") return false;
    const me = state.players[0];
    if (!me) return false;
    if (me.spectating) return true;
    if (me.bankrupt) return false;
    return me.online !== false;
  }

  function syncRetireButton(host: GameplayHost): void {
    const retireBtn = host.retireButton();
    if (!retireBtn) return;
    const label = retireBtn.querySelector(".t-label");
    const me = state.players[0];
    if (label) label.textContent = me?.spectating ? "LEAVE TABLE" : me?.inDebt ? "BANKRUPT" : "RETIRE";
    retireBtn.title = me?.spectating ? "Leave the table" : me?.inDebt ? "Resolve bankruptcy" : "Retire from the table";
    retireBtn.disabled = !retireAllowed();
  }

  function syncDebtModal(game: GamePacket, host: GameplayHost): void {
    const revision = ++debtSurfaceRevision;
    const debt = game.pendingPayment;
    state.pendingDebt = debt || null;
    syncRetireButton(host);
    if (!debt) {
      state.debtRescueDismissed = false;
      host.hideBankruptcyModal();
      return;
    }
    const meServerId = localServerId();
    host.refreshDebtDecision?.();
    if (debt.playerId !== meServerId) return;
    if (state.debtRescueDismissed) return;
    if (!host.bankruptcyHidden()) return;
    const meIndex = state.players.findIndex((player) => player.serverId === meServerId);
    if (meIndex < 0) return;
    afterPieceMovement(() => {
      if (revision !== debtSurfaceRevision || state.pendingDebt !== debt || !host.bankruptcyHidden()) return;
      host.openBankruptcyModal(meIndex, num(debt.amountRemaining), debt.creditorId, orDefault(debt.reason, "This payment is due."));
    });
  }

  function syncWinner(game: GamePacket, host: GameplayHost): void {
    const revision = ++winnerSurfaceRevision;
    if (!game.lastWinner) return;
    if (state.gameOver) return;
    const winnerId = game.lastWinner.id;
    afterPieceMovement(() => {
      if (revision !== winnerSurfaceRevision || state.gameOver || game.lastWinner?.id !== winnerId) return;
      host.showGameOver(orDefault(game.lastWinner.nickname, "The winner"), winnerId, game.lastEndReason || null);
    });
  }

  function snapshotIsPlayable(snapshot: Snapshot | null | undefined): snapshot is Snapshot {
    if (!snapshot) return false;
    if (!snapshot.room) return false;
    return Boolean(snapshot.game);
  }

  function syncActionLockFromSnapshot(): void {
    reconcileTurnLock(state);
  }

  function syncBoard(room: RoomPacket, game: GamePacket, host: GameplayHost): void {
    if (state.roomCode !== room.roomCode) state.debtRescueDismissed = false;
    const boardChanged = syncRoom(room, game);
    state.serverGameStartedAt = game.startedAt ?? game.presentation?.gameStartedAt ?? 0;
    const diceTotal = diceRollSequenceTracker.receive({
      roomCode: state.roomCode,
      sequence: game.diceRollSequence,
      dice: game.lastDice,
    });
    if (diceTotal !== null && !game.presentation) host.announceDiceRoll?.(diceTotal);
    if (boardChanged) {
      env.setBoardVariant(state.boardVariant);
      host.rebuildBoard?.();
    }
  }

  function syncPresentation(game: GamePacket, host: GameplayHost): void {
    presentationHost = host;
    syncingPresentation = true;
    state.hasPresentationRecord = Boolean(game.presentation);
    presentationQueue.receive(state.roomCode, game.presentation, game.startedAt ?? game.presentation?.gameStartedAt ?? 0);
    applyPresentationProjection();
    syncingPresentation = false;
  }

  function syncHoldings(remote: ReturnType<typeof projectSeatOrder>["remote"], core: CoreProjection | null): void {
    if (core) {
      state.owners = { ...core.owners };
      state.houses = { ...core.houses };
      state.mortgaged = { ...core.mortgaged };
      state.jail = { ...core.jail };
    } else {
      const deeds = projectDeedLayers(state.serverTiles, state.players);
      state.houses = deeds.houses;
      state.mortgaged = deeds.mortgaged;
      state.owners = deeds.owners;
      state.jail = projectJail(remote, state.clientId);
    }
  }

  function syncPurchaseOptions(game: GamePacket, core: CoreProjection | null): void {
    state.pendingBuyTile = core ? core.pendingBuyTile : projectPendingPurchase(game, localServerId());
    state.sponsorship = game.pendingSponsoredPurchase || null;
    syncAuction(game);
  }

  function applyServerState(snapshot: Snapshot | null | undefined, host: GameplayHost, core: CoreProjection | null = null): void {
    if (!snapshotIsPlayable(snapshot)) return;
    syncClock(snapshot);
    if (state.suppressRoomUpdates) return;
    const previousPositions = previousPositionsOf();
    host.setConnectionStatus("online");
    const { room, game } = snapshot;
    syncBoard(room, game, host);
    syncServerTiles(game);
    const { players, remote, turnIndex } = projectSeatOrder(game, room, state.clientId, core);
    state.players = players;
    state.turnIndex = turnIndex;
    syncRoundFlags(game);
    syncContractOffer(host);
    env.syncEconomy(game);
    syncFlights(game);
    state.pool = num(game.vacationPool);
    syncHoldings(remote, core);
    state.phase = phaseOf(game);
    const movementPlans = state.phase === "playing"
      ? planTableWalks(state.players, previousPositions, game.lastFlight || null, env.tileCount()) : [];
    state.turnStage = core?.turnStage ?? projectTurnStage(game);
    syncActionLockFromSnapshot();
    syncLog(game);
    syncRoomSettings(room);
    syncPurchaseOptions(game, core);
    syncPresentation(game, host);
    // Snapshots update data unconditionally but must not hijack the page:
    // only re-assert the game view while the player is mid-room-session and
    // the parlor is the surface actually on screen.
    syncView(host);
    if (!game.presentation) scheduleWalks(movementPlans, host);
    host.renderAll();
    host.syncOfferSurface?.();
    if (game.presentation && presentationQueue.busy) afterPieceMovement(() => syncAuctionSurface(host));
    else syncAuctionSurface(host);
    syncDebtModal(game, host);
    syncWinner(game, host);
    host.placePiecesSoon();
  }
  return {
    applyServerState, afterPieceMovement, markContractOfferAnnounced, isStartedTransition,
    serverPlayerView, syncRoom, syncLog, snoozeAuctionSurface, syncActionLockFromSnapshot,
  };
}

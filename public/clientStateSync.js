// SERVER STATE SYNC: the snapshot pipeline. applyServerState walks one server snapshot
// through per-section syncers in the exact order main.js runs them. Anything that renders,
// queries the DOM or owns timers lives behind `host` callbacks in main.js.
import { state } from "./clientState.js";
import { reconcileTradeOfferDismissal } from "./clientTradeOfferDismissal.js";
import { TILE_COUNT, setBoardVariant } from "./clientBoardData.js";
import { createDiceRollSequenceTracker } from "./clientDiceRollEffect.js";
import { createPresentationQueue } from './clientPresentation.js';
import { LANDING_DELAY_MS } from './gamePresentationTiming.js';
import { normalizeFinalPlacements } from './clientGameResults.js';

export const AUCTION_MS = 5000;
let movementRevision = 0;
let movementCompletion = Promise.resolve();
let debtSurfaceRevision = 0;
let winnerSurfaceRevision = 0;
const diceRollSequenceTracker = createDiceRollSequenceTracker();
let presentationHost = null;
let syncingPresentation = false;
const presentationQueue = createPresentationQueue({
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
    player.visualCash = player.cash - presentationQueue.pendingCashFor(player.serverId);
    player.visualPos = presentationQueue.positionFor(player.serverId);
  }
}

if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') presentationQueue.reconcile();
  });
}

function num(value) {
  return Number(value) || 0;
}

function orNum(value, fallbackValue) {
  const numeric = Number(value);
  if (numeric) return numeric;
  return fallbackValue;
}

function orDefault(value, fallbackValue) {
  if (value) return value;
  return fallbackValue;
}

function nullish(value, fallbackValue) {
  return value ?? fallbackValue;
}

function arrayOr(value) {
  if (Array.isArray(value)) return value;
  return [];
}

// Defense in depth: the server hex-normalizes avatar cells, but sprite
// fills interpolate raw: keep only #rrggbb-or-null cells on ingest so a
// compromised snapshot can never inject markup into SVG fills.
function sanitizeAvatarGrid(grid) {
  if (!Array.isArray(grid)) return null;
  const clean = grid.map(row => Array.isArray(row)
    ? row.map(cell => (typeof cell === "string" && /^#[0-9a-f]{6}$/i.test(cell) ? cell.toLowerCase() : null))
    : null);
  return clean.some(row => row === null) ? null : clean;
}

function clientPlayerId(player) {
  if (player.clientId === state.clientId) return "p1";
  return player.id;
}

function findLocalPlayerId(serverId) {
  const player = state.players.find((candidate) => candidate.serverId === serverId);
  if (player) return player.id;
  return null;
}

function hexColor(value, fallback) {
  return /^#[0-9a-f]{6}$/i.test(String(value)) ? String(value).toLowerCase() : fallback;
}

function localServerId() {
  // Never assume sort order: spectators, placeholders, and duplicate-tab
  // clientIds can all leave someone else at index 0.
  const self = state.players.find((candidate) => candidate.clientId === state.clientId);
  return self?.serverId || null;
}

function syncClock(snapshot) {
  const serverTime = Number(snapshot.serverTime);
  if (Number.isFinite(serverTime) && serverTime > 0) state.serverTimeOffset = serverTime - Date.now();
}

function voteKickView(vote) {
  if (!vote || typeof vote !== "object") return null;
  const status = ["open", "active", "passed", "failed", "expired", "closed"].includes(vote.status) ? vote.status : null;
  if (!status || typeof vote.voteId !== "string" || typeof vote.targetPlayerId !== "string") return null;
  const count = value => Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0;
  const timestamp = value => Number.isFinite(value) && value >= 0 ? value : null;
  return {
    voteId: vote.voteId,
    targetPlayerId: vote.targetPlayerId,
    openedAt: timestamp(vote.openedAt),
    expiresAt: timestamp(vote.expiresAt),
    eligibleCount: count(vote.eligibleCount),
    yesCount: count(vote.yesCount),
    noCount: count(vote.noCount),
    requiredYes: count(vote.requiredYes),
    status,
    summary: typeof vote.summary === "string" ? vote.summary.slice(0, 200) : "",
  };
}

function previousPositionsOf() {
  return new Map(state.players.map((player) => [player.id, num(player.pos)]));
}

export function syncRoom(room, game = null) {
  const nextVariant = room?.board?.variant || room?.ruleset?.boardVariant || room?.settings?.boardVariant || game?.boardVariant || "standard-40";
  const changed = state.boardVariant !== nextVariant;
  if (Object.prototype.hasOwnProperty.call(room, "roomCode")) {
    const roomCode = orDefault(room.roomCode, "");
    if (state.activityRoomCode !== roomCode) {
      state.offers = [];
      state.activityRoomCode = roomCode;
      state.activityNotices = [];
      state.lastGameFeed = [];
      state.economy = { ...state.economy, market: { ...state.economy?.market, personalTrades: [] } };
    }
    state.roomCode = roomCode;
  }
  state.roomVisibility = orDefault(room.visibility === "public" ? "public" : null, "private");
  state.hostId = room.hostId || null;
  state.boardVariant = nextVariant;
  state.ruleset = room.ruleset || null;
  state.voteKick = voteKickView(room.voteKick);
  return changed;
}

function syncServerTiles(game) {
  state.serverTiles = arrayOr(game.tiles);
}

function remotePlayersOf(game, room) {
  if (Array.isArray(game.players)) return game.players;
  return room.players || [];
}

function turnOrderOf(game, remotePlayers) {
  const declared = arrayOr(game.turnOrder);
  if (declared.length) return declared;
  return remotePlayers.map((player) => player.id);
}

export function serverPlayerView(player, core = null) {
  return {
    id: core?.clientViewId ?? clientPlayerId(player),
    serverId: player.id,
    clientId: player.clientId,
    accountId: orNull(player.accountId),
    accountLinked: player.accountLinked === true,
    roomPlayerId: player.roomPlayerId || player.id,
    name: String(orDefault(player.nickname, "PLAYER")).toUpperCase(),
    color: hexColor(player.color, "#cfa75f"),
    textColor: hexColor(player.textColor ?? player.color, "#e8d3ab"),
    cash: core?.cash ?? num(player.cash),
    finalNetWorth: Number.isFinite(player.finalNetWorth) ? player.finalNetWorth : null,
    pos: core?.position ?? num(player.position),
    online: !player.disconnected,
    presence: player.isBot ? null : {
      state: player.presence?.state === "inactive" ? "inactive" : "active",
      inactiveSince: Number.isFinite(player.presence?.inactiveSince) ? player.presence.inactiveSince : null,
      inactiveUntil: Number.isFinite(player.presence?.inactiveUntil) ? player.presence.inactiveUntil : null,
    },
    bankrupt: Boolean(player.bankrupt),
    spectating: Boolean(player.spectating),
    inDebt: Boolean(player.inDebt),
    bot: Boolean(player.isBot),
    jailFree: num(player.jailFreeCards),
    bankLoan: orNull(player.bankLoan),
    bankLoanOffer: orNull(player.bankLoanOffer),
    bankAccountTier: Number(player.bankAccountTier) || 1,
    bankAccount: orNull(player.bankAccount),
    bankAccountUpgrade: orNull(player.bankAccountUpgrade),
    reservedCash: num(player.reservedCash),
    items: player.items && typeof player.items === "object" ? player.items : {},
    casinoNet: num(player.casinoNet),
    marketPositions: orDefault(player.marketPositions, {}),
    isHost: Boolean(player.isHost),
    avatarGrid: sanitizeAvatarGrid(player.avatarGrid),
    botBrain: orNull(player.botBrain),
    botDifficulty: orNull(player.botDifficulty),
    personaStats: orNull(player.personaStats),
  };
}

function orNull(value) {
  return value || null;
}

function byLocalThenTurnOrder(a, b, turnOrder) {
  if (a.clientId === state.clientId) return -1;
  if (b.clientId === state.clientId) return 1;
  return turnOrder.indexOf(a.serverId) - turnOrder.indexOf(b.serverId);
}

function syncPlayers(remotePlayers, turnOrder) {
  const views = remotePlayers.map(player => serverPlayerView(player));
  views.sort((a, b) => byLocalThenTurnOrder(a, b, turnOrder));
  state.players = views;
}

function syncTurnPointer(game) {
  state.turnIndex = Math.max(0, state.players.findIndex((player) => player.serverId === game.currentPlayerId));
}

export function isStartedTransition(game, previousState = state) {
  return Boolean(game?.started) && (!previousState.gameStarted || previousState.phase !== "playing");
}

function syncRoundFlags(game) {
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
  state.pendingTrade = orNull(game.pendingTrade);
  const pendingTradeId = state.pendingTrade?.id || null;
  if (Object.hasOwn(game, "pendingTrade")) {
    reconcileTradeOfferDismissal(state.roomCode, pendingTradeId);
  }
  // Race grace: an offer that just arrived via socket may precede the
  // snapshot carrying it. Keep fresh arrivals 15s instead of wiping the
  // inbox (and the open modal) out from under them.
  const now = Date.now();
  state.offers = pendingTradeId
    ? (state.offers || []).filter(offer => offer?.id === pendingTradeId)
    : (state.offers || []).filter(offer => now - (Number(offer?.receivedAt) || 0) < 15000);
}

function diceOf(game) {
  if (Array.isArray(game.lastDice)) return game.lastDice;
  return [0, 0];
}

let announcedContractOfferKey = "";

function contractOfferKey(offer) {
  return `${offer?.id ?? ""}:${Math.max(0, Math.floor(Number(offer?.counterDepth) || 0))}`;
}

// The socket event and the snapshot can both carry the same offer; whichever
// arrives first announces it and the other stays quiet.
export function markContractOfferAnnounced(offer) {
  announcedContractOfferKey = offer?.id ? contractOfferKey(offer) : "";
}

function syncContractOffer(host) {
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

function syncFlights(game) {
  const incoming = game.flights || {};
  state.flights = {
    enabled: incoming.enabled === true,
    defaultFare: num(incoming.defaultFare) || 100,
    maxFee: num(incoming.maxFee) || 200,
    options: arrayOr(incoming.options).map(option => ({
      tileIndex: num(option.tileIndex),
      fare: Math.max(0, num(option.fare)),
      basis: ["arrival", "departure"].includes(option.basis) ? option.basis : "default",
      payeeId: orNull(option.payeeId),
      affordable: option.affordable === true,
    })),
  };
}

function syncEconomy(game) {
  const incoming = game.economy || {};
  const market = incoming.market || {};
  const personalTradeSource = Array.isArray(market.personalTrades) ? market.personalTrades : state.economy.market?.personalTrades;
  const personalTrades = Array.isArray(personalTradeSource) ? personalTradeSource.slice(0, 128).flatMap(entry => {
    if (!entry || typeof entry !== "object" || !["buy", "sell"].includes(entry.side)) return [];
    return [{
      roundNumber: num(entry.roundNumber),
      instrumentId: String(entry.instrumentId || "").slice(0, 40),
      side: entry.side,
      quantity: Math.max(0, num(entry.quantity)),
      quote: Math.max(0, num(entry.quote)),
      fee: Math.max(0, num(entry.fee)),
    }];
  }) : [];
  state.economy = {
    ...state.economy,
    ...incoming,
    casino: { ...state.economy.casino, ...(incoming.casino || {}) },
    market: { ...state.economy.market, ...market, personalTrades },
  };
}

function assignOwner(tile) {
  if (!tile.ownerId) return;
  const owner = state.players.find((player) => player.serverId === tile.ownerId);
  if (owner) state.owners[tile.index] = owner.id;
}

function syncDeedLayers() {
  state.houses = Object.fromEntries(state.serverTiles.map((tile) => [tile.index, num(tile.houseCount)]));
  state.mortgaged = Object.fromEntries(state.serverTiles.filter((tile) => tile.mortgaged).map((tile) => [tile.index, true]));
  state.owners = {};
  state.serverTiles.forEach(assignOwner);
}

function syncJail(remotePlayers) {
  const rows = remotePlayers.filter((player) => player.inJail).map((player) => [clientPlayerId(player), orNum(player.jailTurns, 1)]);
  state.jail = Object.fromEntries(rows);
}

function phaseOf(game) {
  if (game.started) return "playing";
  if (state.phase === "setup") return "setup";
  return "lobby";
}

function wrapsWithinTwelve(from, to) {
  return (to - from + TILE_COUNT) % TILE_COUNT <= 12;
}

function isFlight(plan, lastFlight) {
  return Boolean(lastFlight) && plan.player.serverId === lastFlight.playerId
    && plan.from === lastFlight.from && plan.to === lastFlight.to;
}

// A flight teleports: the token snaps to the new airport instead of walking
// (and visually crossing Start on the way round the board).
function movementPlanFor(player, previousPositions, lastFlight = null) {
  const plan = { player, from: previousPositions.get(player.id), to: num(player.pos) };
  if (plan.from == null) return null;
  if (plan.from === plan.to) return null;
  if (isFlight(plan, lastFlight)) return null;
  if (!wrapsWithinTwelve(plan.from, plan.to)) return null;
  return plan;
}

function movementPlansFrom(previousPositions, lastFlight = null) {
  if (state.phase !== "playing") return [];
  return state.players
    .map((player) => movementPlanFor(player, previousPositions, lastFlight))
    .filter((plan) => plan);
}

function turnStageOf(game) {
  if (game.awaitingEndTurn) return "end";
  if (game.hasRolled && !game.extraRollPending) return "end";
  return "roll";
}

function feedLine(entry) {
  if (typeof entry === "string") return entry;
  return entry.text;
}

export function syncLog(game = {}) {
  const rawFeed = arrayOr(game.feed);
  state.lastGameFeed = rawFeed.slice();
  const feed = rawFeed.map((entry, index) => ({
    text: feedLine(entry),
    timestamp: Number(entry && typeof entry === "object" ? entry.timestamp ?? entry.createdAt : 0) || 0,
    order: index,
  })).filter(entry => entry.text);
  const notices = arrayOr(state.activityNotices).map((notice, index) => ({
    text: notice.text,
    timestamp: Number(notice.timestamp) || 0,
    order: index,
  })).filter(entry => entry.text);
  state.log = [...feed, ...notices]
    .map((entry, sourceOrder) => ({ ...entry, sourceOrder }))
    .sort((a, b) => b.timestamp - a.timestamp || a.sourceOrder - b.sourceOrder)
    .slice(0, 40)
    .map(entry => entry.text);
}

function withoutBuildingSupplySettings(settings) {
  const active = { ...settings };
  delete active.houseLimit;
  delete active.hotelLimit;
  return active;
}

function withoutBuildingSupplyOverrides(entries) {
  const source = Array.isArray(entries) ? entries
    : entries && typeof entries === 'object' ? Object.entries(entries).map(([key, value]) => ({ key, value })) : [];
  return source.filter(entry => entry?.key !== 'houseLimit' && entry?.key !== 'hotelLimit');
}

function syncRoomSettings(room) {
  const incoming = room.settings || {};
  const effective = room.ruleset?.effectiveSettings || {};
  state.settings = {
    ...state.settings,
    ...incoming,
    ...effective,
    vacationPool: nullish(effective.vacationCash, nullish(incoming.vacationCash, state.settings.vacationPool)),
    noRentInJail: nullish(effective.noRentWhileInPrison, nullish(incoming.noRentWhileInPrison, state.settings.noRentInJail)),
    rulesetOverrides: room.ruleset?.overrides || incoming.rulesetOverrides || state.settings.rulesetOverrides,
    boardVariant: room.ruleset?.boardVariant || incoming.boardVariant || state.settings.boardVariant,
    marketComplexity: effective.marketComplexity || incoming.marketComplexity || state.settings.marketComplexity,
  };
  state.settings = withoutBuildingSupplySettings(state.settings);
  state.settings.rulesetOverrides = withoutBuildingSupplyOverrides(state.settings.rulesetOverrides);
  if (state.ruleset) {
    state.ruleset = { ...state.ruleset, effectiveSettings: withoutBuildingSupplySettings(state.ruleset.effectiveSettings) };
    for (const key of ['overrides', 'rulesetOverrides']) {
      if (state.ruleset[key] && typeof state.ruleset[key] === 'object') state.ruleset[key] = withoutBuildingSupplyOverrides(state.ruleset[key]);
    }
  }
}

function auctionView(auction) {
  const endsAt = Number(auction.endsAt);
  const tileIndex = Number(auction.tileIndex);
  return {
    // Stable per-auction identity (the server stamps startedAt once) so a
    // dismissal snoozes this auction only, never the next one on the tile.
    id: `${tileIndex}:${num(auction.startedAt)}`,
    // The server serialises a finished auction as active:false until cleared.
    active: auction.active !== false,
    tileIndex,
    bid: num(auction.highestBid),
    leaderId: findLocalPlayerId(auction.highestBidderId),
    // Never fabricate a deadline: without a server endsAt the UI shows
    // SYNCING, not a countdown of a phantom window.
    deadline: Number.isFinite(endsAt) && endsAt > 0 ? endsAt : null,
    caps: {},
  };
}

function syncAuction(game) {
  if (!game.auction) {
    state.auction = null;
    return;
  }
  state.auction = auctionView(game.auction);
}

function syncView(host) {
  if (state.phase === "home") return;
  if (!host.gameViewVisible()) return;
  host.showView("game");
}

export function afterPieceMovement(callback) {
  const revision = movementRevision;
  const roomCode = state.roomCode;
  const gameStartedAt = state.serverGameStartedAt;
  return Promise.all([movementCompletion, presentationQueue.whenIdle()]).then(async () => {
    if (roomCode !== state.roomCode || gameStartedAt !== state.serverGameStartedAt) return;
    if (revision !== movementRevision) return afterPieceMovement(callback);
    if (!state.hasPresentationRecord) await new Promise(resolve => setTimeout(resolve, LANDING_DELAY_MS));
    if (roomCode !== state.roomCode || gameStartedAt !== state.serverGameStartedAt) return;
    return callback();
  });
}

function scheduleWalks(movementPlans, host) {
  if (!movementPlans.length) return;
  const plans = movementPlans;
  const startedAt = typeof performance !== "undefined" && typeof performance.now === "function" ? performance.now() : Date.now();
  movementRevision += 1;
  let completeBatch;
  const scheduledWalks = new Promise(resolve => { completeBatch = resolve; });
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

let snoozedAuctionId = null;

/** Remember that the player dismissed the auction surface. The snooze is keyed
 *  to the auction id: it holds for that auction's whole life (no timer that
 *  reopens the card mid-bidding and steals focus) and never hides the next one. */
export function snoozeAuctionSurface(auctionId = state.auction?.id) {
  if (auctionId == null) return;
  snoozedAuctionId = auctionId;
}

function syncAuctionSurface(host) {
  if (state.auction) {
    if (snoozedAuctionId === state.auction.id) return;
    snoozedAuctionId = null;
    host.openAuctionSurface();
    return;
  }
  snoozedAuctionId = null;
  host.closeAuctionSurface();
}

function retireAllowed() {
  if (state.phase !== "playing") return false;
  const me = state.players[0];
  if (!me) return false;
  if (me.spectating) return true;
  if (me.bankrupt) return false;
  return me.online !== false;
}

function syncRetireButton(host) {
  const retireBtn = host.retireButton();
  if (!retireBtn) return;
  const label = retireBtn.querySelector(".t-label");
  const me = state.players[0];
  if (label) label.textContent = me?.spectating ? "LEAVE TABLE" : me?.inDebt ? "BANKRUPT" : "RETIRE";
  retireBtn.title = me?.spectating ? "Leave the table" : me?.inDebt ? "Resolve bankruptcy" : "Retire from the table";
  retireBtn.disabled = !retireAllowed();
}

function syncDebtModal(game, host) {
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

function syncWinner(game, host) {
  const revision = ++winnerSurfaceRevision;
  if (!game.lastWinner) return;
  if (state.gameOver) return;
  const winnerId = game.lastWinner.id;
  afterPieceMovement(() => {
    if (revision !== winnerSurfaceRevision || state.gameOver || game.lastWinner?.id !== winnerId) return;
    host.showGameOver(orDefault(game.lastWinner.nickname, "The winner"), winnerId, game.lastEndReason || null);
  });
}

function snapshotIsPlayable(snapshot) {
  if (!snapshot) return false;
  if (!snapshot.room) return false;
  return Boolean(snapshot.game);
}

export function syncActionLockFromSnapshot() {
  // Preserve the local lock while an action is awaiting its acknowledgement;
  // a snapshot can arrive before the server callback and must not re-enable a
  // roll or end-turn control prematurely.
  if (state.pendingAction) return;
  state.busy = false;
  if (!state.presentationBusy) state.rolling = false;
}

export function applyServerState(snapshot, host, core = null) {
  if (!snapshotIsPlayable(snapshot)) return;
  syncClock(snapshot);
  if (state.suppressRoomUpdates) return;
  const previousPositions = previousPositionsOf();
  host.setConnectionStatus("online");
  const { room, game } = snapshot;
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
    setBoardVariant(state.boardVariant);
    host.rebuildBoard?.();
  }
  syncServerTiles(game);
  const remotePlayers = remotePlayersOf(game, room);
  if (core) {
    // The projected core is immutable. Legacy presentation still owns its
    // mutable views (visualCash, animation state and optional game features).
    const rawById = new Map(remotePlayers.map(player => [player.id, player]));
    state.players = core.seats.map(seat => serverPlayerView(rawById.get(seat.serverId), seat));
    state.turnIndex = core.turnIndex;
  } else {
    syncPlayers(remotePlayers, turnOrderOf(game, remotePlayers));
    syncTurnPointer(game);
  }
  syncRoundFlags(game);
  syncContractOffer(host);
  syncEconomy(game);
  syncFlights(game);
  state.pool = num(game.vacationPool);
  if (core) {
    state.owners = { ...core.owners };
    state.houses = { ...core.houses };
    state.mortgaged = { ...core.mortgaged };
    state.jail = { ...core.jail };
  } else {
    syncDeedLayers();
    syncJail(remotePlayers);
  }
  state.phase = phaseOf(game);
  const movementPlans = movementPlansFrom(previousPositions, game.lastFlight || null);
  state.turnStage = core?.turnStage ?? turnStageOf(game);
  syncActionLockFromSnapshot();
  syncLog(game);
  syncRoomSettings(room);
  state.pendingBuyTile = core ? core.pendingBuyTile : (game.pendingPurchaseOffer?.playerId === localServerId()
    ? nullish(game.pendingPurchaseOffer?.tileIndex, null) : null);
  state.sponsorship = game.pendingSponsoredPurchase || null;
  syncAuction(game);
  presentationHost = host;
  syncingPresentation = true;
  state.hasPresentationRecord = Boolean(game.presentation);
  presentationQueue.receive(state.roomCode, game.presentation, game.startedAt ?? game.presentation?.gameStartedAt ?? 0);
  applyPresentationProjection();
  syncingPresentation = false;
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

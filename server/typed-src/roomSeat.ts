// A seat at the table: the Player record every human and bot occupies, and the rule that keeps a connected human as host.
// Rooms and the room registry that use these live in rooms.js and roomManager.js.
import crypto from 'node:crypto';
import { START_TILE_INDEX } from './gameData.js';
import { DEFAULT_ROOM_SETTINGS } from './roomSettings.js';
import { cleanPlayerName } from '../nicknamePolicy.js';
import { normalizeClientId } from './roomSetup.js';
import type { BankLoan } from './loanLogic.js';
import type { MarketInventoryState } from './marketExpansion.js';
import type { RoomPlayer } from './rooms.js';

type SeatIdentity = Pick<Partial<RoomPlayer>, 'socketId' | 'accountId' | 'isBot' | 'isHost'> & {
  clientId?: unknown;
  nickname?: unknown;
  color?: unknown;
  avatarGrid?: unknown;
};
type SeatMarket = Required<MarketInventoryState> & {
  marketTrades: number;
  marketActionsThisTurn: number;
  crisisMarketBuys: Record<string, number>;
  crisisMarketProfit: boolean;
};
type HostSeat = Pick<RoomPlayer, 'id'> & Partial<Pick<RoomPlayer, 'isBot' | 'disconnected' | 'bankrupt' | 'inDebt' | 'isHost'>>;
export interface HostRoom {
  hostId: string | null;
  game: { players: readonly HostSeat[] };
}

// How long a lobby seat may stay disconnected before a newcomer can take its place. Mirrors the 120 s reconnect grace in socketRuntime.js.
export const LOBBY_ABSENT_SEAT_MS = 120_000;

export function safeNickname(nickname: unknown) {
  const safe = cleanPlayerName(nickname, 24);
  return safe || 'Player';
}

function safeSeatColor(color: unknown) {
  if (typeof color !== 'string') return '#35a653';
  if (!/^#[0-9a-fA-F]{6}$/.test(color)) return '#35a653';
  return color;
}

function resetPlayerMarketState(player: SeatMarket) {
  player.marketPositions = {};
  player.marginBalance = 0;
  player.marginMaintenance = 0;
  player.marginCollateral = 0;
  player.marginPositions = {};
  player.shortPositions = {};
  player.shortDefaultDebt = 0;
  player.shortOpeningFees = {};
  player.optionPositions = [];
  player.reservedCash = 0;
  player.marketTrades = 0;
  player.marketActionsThisTurn = 0;
  player.crisisMarketBuys = {};
  player.crisisMarketProfit = false;
}

export class Player implements RoomPlayer, SeatMarket {
  [key: string]: unknown;
  declare id: string;
  declare clientId: string;
  declare socketId: RoomPlayer['socketId'];
  declare nickname: string;
  declare color: string;
  declare avatarGrid: unknown[] | null;
  declare accountId: string | null;
  declare isHost: boolean;
  declare isBot: boolean;
  declare cash: number;
  declare position: number;
  declare personaId?: string;
  declare disconnectedAt?: number;

  declare presence: NonNullable<RoomPlayer['presence']>;
  declare properties: number[];
  declare inJail: boolean;
  declare jailTurns: number;
  declare jailFreeCards: number;
  declare jailFreeOrigins: (string | null)[];
  declare items: unknown[];
  declare bankLoan: BankLoan | null;
  declare casinoNet: number;
  declare casinoLedger: unknown[];
  declare casinoMaxStake: number;
  declare casinoTotalStaked: number;
  declare casinoAllIn: boolean;
  declare casinoOneDollar: boolean;
  declare casinoBetsThisRound: number;
  declare marketPositions: SeatMarket['marketPositions'];
  declare marginBalance: SeatMarket['marginBalance'];
  declare marginMaintenance: SeatMarket['marginMaintenance'];
  declare marginCollateral: SeatMarket['marginCollateral'];
  declare marginPositions: SeatMarket['marginPositions'];
  declare shortPositions: SeatMarket['shortPositions'];
  declare shortDefaultDebt: SeatMarket['shortDefaultDebt'];
  declare shortOpeningFees: SeatMarket['shortOpeningFees'];
  declare optionPositions: SeatMarket['optionPositions'];
  declare reservedCash: SeatMarket['reservedCash'];
  declare marketTrades: SeatMarket['marketTrades'];
  declare marketActionsThisTurn: SeatMarket['marketActionsThisTurn'];
  declare crisisMarketBuys: SeatMarket['crisisMarketBuys'];
  declare crisisMarketProfit: SeatMarket['crisisMarketProfit'];
  declare playerContractIds: string[];
  declare auctionWins: number;
  declare rentCollected: number;
  declare globalEventsExperienced: number;
  declare globalEventsSurvived: number;
  declare fullGroups: Set<string>;
  declare airportVisits: Set<number>;
  declare taxTilesVisited: Set<number>;
  declare rentPayerIds: Set<string>;
  declare rentPayersThisRound: Set<string>;
  declare maxRentPayersInRound: number;
  declare auctionUnderListWins: number;
  declare loanWarningSeen: boolean;
  declare badIdeaLoan: boolean;
  declare prisonBreak: boolean;
  declare bankLoanCount: number;
  declare boughtDuringHousingBubble: boolean;
  declare soldBuildingsDuringHousingBubble: number;
  declare bubbleSurvivor: boolean;
  declare rebuiltAfterHousingBubble: boolean;
  declare foreclosureNoSecondLoan: boolean;
  declare housingBubbleEnded: boolean;
  declare airportOwnedDuringStrike: boolean;
  declare nonAirportRentDuringStrike: boolean;
  declare tradesDuringCombo: number;
  declare groupTherapyTrade: boolean;
  declare unanimousVote: boolean;
  declare publicEnemy: boolean;
  declare compromisedCouncil: boolean;
  declare coalitionTrade: boolean;
  declare lastVoteChoice: string | null;
  declare bailoutReceived: boolean;
  declare moralHazard: boolean;
  declare zeroCashReached: boolean;
  declare collateralLost: boolean;
  declare comboExperienced: boolean;
  declare buildActionsThisTurn: number;
  declare evenBuilds: number;
  declare councilWins: number;
  declare publicWorksBuilds: number;
  declare cardDraws: { surprise: number; treasure: number };
  declare treasureCardsSeen: Set<string>;
  declare underdogAtHalfway: boolean;
  declare oneMoreTurn: boolean;
  declare taxAuditCount: number;
  declare moveCount: number;
  declare hiddenMovementSequence: boolean;
  declare bankrupt: boolean;
  declare spectating: boolean;
  declare disconnected: boolean;
  declare disconnectDeadline: number;
  declare ready: boolean;

  constructor(record: Readonly<Record<string, unknown>>) {
    // Includes trusted checkpoint records; callers own validation/rehydration.
    const { clientId, socketId, nickname, color, avatarGrid = null, accountId = null, isHost = false, isBot = false } = record as SeatIdentity;
    this.id = crypto.randomUUID();
    this.clientId = normalizeClientId(clientId) || this.id;
    this.socketId = socketId;
    this.nickname = safeNickname(nickname);
    this.color = safeSeatColor(color);
    this.avatarGrid = Array.isArray(avatarGrid) ? avatarGrid : null;
    this.accountId = accountId || null;
    this.isHost = isHost;
    this.isBot = isBot;
    this.cash = DEFAULT_ROOM_SETTINGS.startingCash;
    this.position = START_TILE_INDEX;
    this.resetTableState();
  }

  // The full per-seat game baseline, written as plain field assignments so
  // constructing (and re-constructing) a seat is one straight-line pass.
  resetTableState() {
    this.presence = { state: 'active', inactiveSince: null, inactiveUntil: null };
    this.properties = [];
    this.inJail = false;
    this.jailTurns = 0;
    this.jailFreeCards = 0;
    this.jailFreeOrigins = [];
    this.items = [];
    this.bankLoan = null;
    this.casinoNet = 0;
    this.casinoLedger = [];
    this.casinoMaxStake = 0;
    this.casinoTotalStaked = 0;
    this.casinoAllIn = false;
    this.casinoOneDollar = false;
    this.casinoBetsThisRound = 0;
    resetPlayerMarketState(this);
    this.playerContractIds = [];
    this.auctionWins = 0;
    this.rentCollected = 0;
    this.globalEventsExperienced = 0;
    this.globalEventsSurvived = 0;
    this.fullGroups = new Set();
    this.airportVisits = new Set();
    this.taxTilesVisited = new Set();
    this.rentPayerIds = new Set();
    this.rentPayersThisRound = new Set();
    this.maxRentPayersInRound = 0;
    this.auctionUnderListWins = 0;
    this.loanWarningSeen = false;
    this.badIdeaLoan = false;
    this.prisonBreak = false;
    this.bankLoanCount = 0;
    this.boughtDuringHousingBubble = false;
    this.soldBuildingsDuringHousingBubble = 0;
    this.bubbleSurvivor = false;
    this.rebuiltAfterHousingBubble = false;
    this.foreclosureNoSecondLoan = false;
    this.housingBubbleEnded = false;
    this.airportOwnedDuringStrike = false;
    this.nonAirportRentDuringStrike = false;
    this.tradesDuringCombo = 0;
    this.groupTherapyTrade = false;
    this.unanimousVote = false;
    this.publicEnemy = false;
    this.compromisedCouncil = false;
    this.coalitionTrade = false;
    this.lastVoteChoice = null;
    this.bailoutReceived = false;
    this.moralHazard = false;
    this.zeroCashReached = false;
    this.collateralLost = false;
    this.comboExperienced = false;
    this.buildActionsThisTurn = 0;
    this.evenBuilds = 0;
    this.councilWins = 0;
    this.publicWorksBuilds = 0;
    this.cardDraws = { surprise: 0, treasure: 0 };
    this.treasureCardsSeen = new Set();
    this.underdogAtHalfway = false;
    this.oneMoreTurn = false;
    this.taxAuditCount = 0;
    this.moveCount = 0;
    this.hiddenMovementSequence = false;
    this.bankrupt = false;
    this.spectating = false;
    this.disconnected = false;
    this.disconnectDeadline = 0;
    this.ready = false;
  }
}

// The host seat belongs to a connected, solvent human: bots never host, and a bankrupt host keeps the seat only while no solvent human
// is connected. Every seat change that can leave the room hostless calls this, so a lobby or rematch never waits on a seat that cannot start it.
function selectRoomHost(room: HostRoom, excludedPlayerId: string | null) {
  const players = room.game.players;
  const connectedHuman = (player: HostSeat) => player.id !== excludedPlayerId && !player.isBot && !player.disconnected;
  const solvent = (player: HostSeat) => connectedHuman(player) && !player.bankrupt && !player.inDebt;
  const current = players.find(player => player.id === room.hostId);
  if (current && solvent(current)) return current;
  const successor = players.find(solvent);
  if (successor) return successor;
  return spectatorHost(players, current, connectedHuman);
}

function spectatorHost(players: readonly HostSeat[], current: HostSeat | undefined, eligible: (player: HostSeat) => boolean) {
  if (current && eligible(current) && current.bankrupt) return current;
  return players.find(player => eligible(player) && player.bankrupt);
}

export function ensureRoomHost(room: HostRoom, excludedPlayerId: string | null = null) {
  room.hostId = selectRoomHost(room, excludedPlayerId)?.id || null;
  room.game.players.forEach(player => { player.isHost = player.id === room.hostId; });
  return room.hostId;
}

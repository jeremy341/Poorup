// server/gameLogic.js re-exports RoomManager at runtime, but its checked-in
// declaration does not list it. This is the specs' view of an in-process table.
export interface TestTile {
  index: number;
  type: string;
  price: number;
  ownerId: string | null;
  purchasePricePaid: number;
  houseCount: number;
  mortgaged: boolean;
}

export interface TestPlayer {
  id: string;
  nickname: string;
  cash: number;
  properties: number[];
}

interface ActionResult {
  success: boolean;
  error?: string;
}

interface PendingDeal {
  id: string;
  requestCash: number;
  requestPropertyIndexes: number[];
}

interface PendingContract {
  id: string;
  amount: number;
  rentShareVersion: number;
  durationRounds: number;
  permanent: boolean;
  equityControl: string;
}

export interface TestGameSummary {
  players: { id: string; clientId?: string; finalNetWorth: number }[];
  finalPlacements: Record<string, number> | null;
  tiles: import('./clientState.js').FixtureServerTile[];
}

export interface TestGame {
  players: TestPlayer[];
  tiles: TestTile[];
  settings: { houseLimit?: number; hotelLimit?: number };
  started: boolean;
  roundNumber: number;
  currentPlayerId: string;
  lastEndReason: string;
  lastWinner: TestPlayer;
  pendingTrade: PendingDeal | null;
  pendingPlayerContract: PendingContract | null;
  getTile(index: number): TestTile;
  getGameSummary(viewerId: string): TestGameSummary;
  getPropertyHouseCost(tile: TestTile): number;
  calculateRent(tile: TestTile): number;
  endForRoundLimit(): boolean;
  declareBankruptcy(socketId: string): ActionResult;
  manageProperty(socketId: string, payload: object): ActionResult;
  proposeTrade(socketId: string, payload: object): ActionResult;
  respondToTrade(socketId: string, payload: { tradeId: string; accept: boolean }): ActionResult;
  proposePlayerContract(socketId: string, payload: object): ActionResult;
  respondPlayerContract(socketId: string, accept: boolean, action: string, contractId: string): ActionResult & { contract: { expiresRound: number } };
}

export interface TestRoom {
  game: TestGame;
  addOrReconnectPlayer(info: { socketId: string; clientId: string; nickname: string }): unknown;
  setRoomSetting(key: string, value: unknown): { rejected: boolean };
  startGame(): ActionResult;
  getRoomSummary(viewerId: string): unknown;
}

declare module '../../server/gameLogic.js' {
  export class RoomManager {
    createRoom(info: Record<string, unknown> & { socketId: string; clientId: string; nickname: string }): TestRoom;
  }
}

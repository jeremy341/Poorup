// The specs write partial fixtures into the served app's state object. This is
// that test-side view of /clientState.js, looser than the app's own type.
export interface FixturePlayer {
  id: string;
  serverId?: string;
  clientId?: string;
  name: string;
  cash: number;
  pos?: number;
  color?: string;
  textColor?: string;
  spectating?: boolean;
  finalNetWorth?: number | null;
  bankLoan?: Record<string, unknown> | null;
  bankLoanOffer?: Record<string, unknown> | null;
}

export interface FixtureContract extends Record<string, unknown> {
  id: string;
  lastProposerId?: string;
  counterDepth?: number;
}

export interface FixtureServerTile {
  index: number;
  type?: string;
  houseCount?: number;
  currentRent?: number;
  departureFee?: number;
  arrivalFee?: number;
  equityShares?: Record<string, unknown>[];
}

export interface FixtureState {
  [key: string]: unknown;
  phase: string;
  roomCode: string | null;
  clientId: string;
  roomPlayerId: string | null;
  appearance: number | string;
  players: FixturePlayer[];
  settings: Record<string, unknown>;
  owners: Record<number, string>;
  houses: Record<number, number>;
  mortgaged: Record<number, boolean>;
  serverTiles: FixtureServerTile[];
  highlight: number | null;
  turnIndex: number;
  turnStage: string;
  account: { sessionToken?: string; account: Record<string, unknown> & { id?: string } } | null;
  social: Record<string, unknown[]>;
  selectedPlayer: { accountId: string; displayName: string } | null;
  leaderboard: Record<string, unknown>;
  profileDraft: Record<string, unknown> | null;
  editingProfileId: string | null;
  economy: Record<string, unknown>;
  flights: { enabled: boolean; defaultFare?: number; maxFee?: number; options: Record<string, unknown>[] };
  playerContractOffer: FixtureContract | null;
  playerContracts: { active: FixtureContract[]; pending?: Record<string, unknown> | null };
  negotiationContractId: string | null;
  gameOver: unknown;
  finalPlacements: Record<string, number> | null;
}

export declare const state: FixtureState;
export declare function getAppearanceMeta(choice: number | string): { color: string; avatarGrid?: string[][] | null };
export declare function upsertProfile(profile: { id: string; designName: string; color: string; avatarGrid: string[][] }): unknown;
export declare function saveAccountSession(session: NonNullable<FixtureState['account']>): void;

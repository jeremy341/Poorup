// Pure input shaping for the room lifecycle handlers in server.js. Nothing here touches sockets, stores or timers: each function maps
// plain payload and account values into the normalized shapes the handlers pass on. Wire-visible behavior (check order, error strings,
// ack shapes) is pinned by server/rooms.test.js, and the shapes by server/roomSetup.test.js.
import { sanitizeParticipant } from '../participantFields.js';
import { cleanDisplayText, cleanPlayerName, isReservedName, sliceCodePoints } from '../nicknamePolicy.js';

import type { AvatarGrid } from './accountTypes.js';

type AvatarRow = NonNullable<AvatarGrid>[number];
type RoomVisibility = 'public' | 'private';
const CREATION_RULE_KEYS = ['boardVariant', 'marketComplexity', 'rulesProfile', 'playerFinance'] as const;
type CreationRules = Partial<Record<(typeof CREATION_RULE_KEYS)[number], unknown>>;
type RoomPayload = CreationRules & {
  nickname?: unknown; color?: unknown; avatarGrid?: unknown; roomName?: unknown;
  visibility?: unknown; roomCode?: unknown;
};
type MaybeRoomPayload = RoomPayload | null | undefined;
type RoomAppearance = { id?: string; displayName?: unknown; color?: unknown; avatarGrid?: unknown };
type AccountAppearance = RoomAppearance | null | undefined;
type RoomParticipant = { nickname: string; color: string; avatarGrid: AvatarGrid; accountId: string | null };
type CreateRequest = RoomParticipant & CreationRules & { visibility: RoomVisibility; roomName: string; requestedRoomCode: string };
type JoinPlayerInfo = Omit<RoomParticipant, 'color'> & { clientId: string; socketId: string; color?: string };
type RoomCreationOptions = JoinPlayerInfo & CreationRules & { visibility: RoomVisibility; roomName: string; roomCode?: string };

type HistoryAccount = { id?: string; privacy?: { history?: unknown } | null };
type HistoryViewer = HistoryAccount | null | undefined;
type HistoryFriendship = { status?: unknown } | null | undefined;
type HistorySources = { accountId?: unknown } | null | undefined;

type MatchEvent = { id?: string | number; title: string; comboId?: string | null };
type MatchEvents = { globalEventHistory?: readonly MatchEvent[] | null; globalEvent?: MatchEvent | null };
type PositionInput = { quantity?: unknown; averageCost?: unknown; realizedPnl?: unknown };
type PositionTotal = { quantity: number; averageCost: number; realizedPnl: number };
type MarginTotal = { balance: number; maintenance: number; positions: number };
type ShortTotal = { positions: number; quantity: number };
type OptionTotal = { open: number; total: number };
type MatchSeat = {
  id: string;
  isBot?: boolean;
  accountId?: string | null;
  casinoLedger?: readonly unknown[] | null;
  casinoNet?: unknown;
  marginBalance?: unknown;
  marginMaintenance?: unknown;
  marketPositions?: Record<string, PositionInput> | null;
  marginPositions?: Record<string, unknown> | null;
  shortPositions?: Record<string, { quantity?: unknown } | null | undefined> | null;
  optionPositions?: readonly { status?: string }[] | null;
};
type MatchContract = {
  id: string;
  kind: string;
  fromPlayerId: string;
  toPlayerId: string;
  amount: number;
  status: string;
  premiumRate?: number | null;
  equityShare?: number | null;
  collateralTileIndex?: unknown;
  collateralTileIndices?: readonly unknown[] | null;
  propertyIndex?: number | null;
  sourceContractId?: string | null;
  transferSharePct?: number | null;
  transferPrice?: number | null;
  conversionShare?: number | null;
  equityControl?: string | null;
};
type RoundWorth = { round?: unknown; worth?: Record<string, unknown> | null };
type MatchTimeline = { players?: readonly Pick<MatchSeat, 'id'>[] | null; netWorthTimeline?: readonly RoundWorth[] | null };
type MatchGame = MatchEvents & Pick<MatchTimeline, 'netWorthTimeline'> & {
  players: readonly MatchSeat[];
  playerContracts: readonly MatchContract[];
  getPlayerById(id: string): { accountId?: string | null; personaId?: string | null } | null | undefined;
  startedAt?: number | null;
  roundNumber: number;
  afkTurnCount?: number;
  humanActionCount?: number;
  rulesetDigest?: string | null;
  botDecisionTrace?: readonly unknown[];
  tradesCompleted?: number;
  auctionsCompleted?: number;
};
type MatchRules = { boardVariant?: string; rulesetRevision?: number; rulesetOverrides?: readonly unknown[] };
type MatchRoom = {
  publicId: string;
  visibility: RoomVisibility;
  game: MatchGame;
  ruleset?: (MatchRules & { digest?: string | null; balanceRevision?: number }) | null;
  settings?: MatchRules | null;
};

export function normalizeNickname(value: unknown) {
  if (typeof value !== 'string') return '';
  return cleanPlayerName(value, 24);
}

// Tab session identifiers are opaque bearer values, not arbitrary JSON. Keep
// them bounded and string-only before they reach room maps or persistence
// projections; an omitted value still lets the server mint a fresh seat id.
export function normalizeClientId(value: unknown) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, 120);
}

// Create requests carry an opaque, bounded id so a double click or a retry
// can be answered with the original room acknowledgement instead of creating
// a second public table. It is never used as an identity or room lookup key.
export function normalizeRequestId(value: unknown) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, 120);
}

export function normalizeRoomCode(value: unknown) {
  if (typeof value !== 'string') return '';
  return value.trim().replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6);
}

export function normalizeRoomId(value: unknown) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, 120);
}

export function normalizeRoomName(value: unknown) {
  if (typeof value !== 'string') return 'AFTER HOURS';
  return value.trim().replace(/[^a-zA-Z0-9 _-]/g, '').slice(0, 24) || 'AFTER HOURS';
}

export function normalizeVisibility(value: unknown): RoomVisibility {
  return value === 'private' ? 'private' : 'public';
}

export function normalizeColor(value: unknown) {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value) ? value : '';
}

function normalizeAvatarCell(cell: unknown) {
  if (cell == null || cell === '') return null;
  return typeof cell === 'string' && /^#[0-9a-fA-F]{6}$/.test(cell) ? cell.toLowerCase() : null;
}

function normalizeAvatarRow(row: unknown): AvatarRow | null {
  if (!Array.isArray(row) || row.length !== 8) return null;
  return row.map(normalizeAvatarCell);
}

export function normalizeAvatarGrid(value: unknown): AvatarGrid {
  if (!Array.isArray(value) || value.length !== 8) return null;
  const rows = value.map(normalizeAvatarRow);
  return rows.every((row): row is AvatarRow => row !== null) ? rows : null;
}

export function normalizeChatText(value: unknown) {
  if (typeof value !== 'string') return '';
  return sliceCodePoints(cleanDisplayText(value).trim(), 250);
}

function resolveNickname(account: AccountAppearance, payload: MaybeRoomPayload) {
  return normalizeNickname(account?.displayName || payload?.nickname);
}

function resolveColor(account: AccountAppearance, payload: MaybeRoomPayload) {
  return normalizeColor(account?.color || payload?.color);
}

function resolveAvatarGrid(account: AccountAppearance, payload: MaybeRoomPayload) {
  return normalizeAvatarGrid(account?.avatarGrid || payload?.avatarGrid);
}

function resolveAccountId(account: AccountAppearance) {
  return account?.id || null;
}

// Shared identity shaping for create-room and join-room: account values win
// over raw payload values, matching the handlers' inline logic.
export function buildRoomParticipant(payload: MaybeRoomPayload, account?: RoomAppearance | null): RoomParticipant {
  return {
    nickname: resolveNickname(account, payload),
    color: resolveColor(account, payload),
    avatarGrid: resolveAvatarGrid(account, payload),
    accountId: resolveAccountId(account)
  };
}

export function buildCreateRoomRequest(payload: MaybeRoomPayload, account?: RoomAppearance | null): CreateRequest {
  const participant = buildRoomParticipant(payload, account);
  const visibility = normalizeVisibility(payload?.visibility);
  const request: CreateRequest = {
    ...participant,
    visibility,
    roomName: normalizeRoomName(payload?.roomName),
    requestedRoomCode: visibility === 'private' ? normalizeRoomCode(payload?.roomCode) : ''
  };
  CREATION_RULE_KEYS.forEach(key => {
    if (Object.prototype.hasOwnProperty.call(payload || {}, key)) request[key] = payload?.[key];
  });
  return request;
}

// Returns the exact rejection message for the first failing check, or null.
// Check order must stay: nickname (required, then reserved), then private-code length.
export function validateCreateRoomRequest(request: Pick<CreateRequest, 'nickname' | 'visibility' | 'requestedRoomCode'>) {
  if (!request.nickname) {
    return 'Nickname is required.';
  }
  if (isReservedName(request.nickname)) {
    return 'That nickname is reserved.';
  }
  if (request.visibility === 'private' && request.requestedRoomCode.length !== 6) {
    return 'Private rooms need a unique 6-character invite code.';
  }
  return null;
}

// Returns the exact rejection message for the first failing check, or null.
// Check order must stay: room code, then nickname (required, then reserved).
export function validateJoinRoomRequest({ roomCode, roomId, nickname }: { roomCode?: string; roomId?: string; nickname: string }) {
  if (!roomCode && !roomId) {
    return 'Room code is required.';
  }
  if (!nickname) {
    return 'Nickname is required.';
  }
  if (isReservedName(nickname)) {
    return 'That nickname is reserved.';
  }
  return null;
}

export function toRoomCreationOptions(request: CreateRequest, clientId: string, socketId: string): RoomCreationOptions {
  const options: RoomCreationOptions = {
    clientId,
    socketId,
    nickname: request.nickname,
    color: request.color || undefined,
    avatarGrid: request.avatarGrid,
    accountId: request.accountId,
    roomName: request.roomName,
    visibility: request.visibility,
    roomCode: request.requestedRoomCode || undefined
  };
  CREATION_RULE_KEYS.forEach(key => {
    if (Object.prototype.hasOwnProperty.call(request || {}, key)) options[key] = request[key];
  });
  return options;
}

export function toJoinPlayerInfo(participant: RoomParticipant, clientId: string, socketId: string): JoinPlayerInfo {
  return {
    clientId,
    socketId,
    nickname: participant.nickname,
    color: participant.color || undefined,
    avatarGrid: participant.avatarGrid,
    accountId: participant.accountId
  };
}

// Accepted friends (and the owner) may read another player's history.
function isOwnerOrAcceptedFriend(viewer: HistoryViewer, target: HistoryAccount, friendship: HistoryFriendship) {
  return viewer?.id === target.id || friendship?.status === 'accepted';
}

function historyIsPublic(target: HistoryAccount) {
  return target.privacy?.history === 'public';
}

function historyIsPrivateToOutsiders(target: HistoryAccount) {
  return target.privacy?.history === 'private';
}

// Match-history privacy gates, evaluated in the order the handler needs:
// friend/self visibility, then the owner's explicit private setting.
export function matchHistoryPrivacyError(viewer: HistoryViewer, target: HistoryAccount, friendship: HistoryFriendship) {
  const canSeePrivateHistory = isOwnerOrAcceptedFriend(viewer, target, friendship);
  if (!canSeePrivateHistory && !historyIsPublic(target)) {
    return { canSeePrivateHistory, error: 'Match history is visible to the owner and accepted friends.' };
  }
  if (viewer?.id !== target.id && historyIsPrivateToOutsiders(target)) {
    return { canSeePrivateHistory, error: 'This player keeps match history private.' };
  }
  return { canSeePrivateHistory, error: null };
}

function projectHistoryParticipant(participant: HistorySources, targetId: string, viewerIsParticipant: boolean) {
  const source: Record<string, unknown> = participant && typeof participant === 'object' ? participant : {};
  const projected: Record<string, unknown> = {};
  const sanitized = sanitizeParticipant(source);
  ['displayNameAtMatch', 'avatarAtMatch', 'finalPlacement', 'propertyCount', 'completedGroups', 'bankrupt'].forEach(key => {
    if (!Object.prototype.hasOwnProperty.call(source, key)) return;
    projected[key] = key === 'finalPlacement'
      ? (typeof source.finalPlacement === 'number' && Number.isInteger(source.finalPlacement) && source.finalPlacement > 0 ? source.finalPlacement : null)
      : sanitized[key];
  });
  projected.isViewedPlayer = source.accountId === targetId;
  projected.sharedWithViewer = viewerIsParticipant;
  return projected;
}

// Viewer-scoped projection used for every history request that is not the
// owner reading their own records.
export function summarizeMatchHistoryRecordForViewer(record: Readonly<Record<string, unknown>>, viewerId: string | undefined, targetId: string): Record<string, unknown> {
  const sourceParticipants: readonly HistorySources[] | null = Array.isArray(record.participants) ? record.participants : null;
  const viewerIsParticipant = Boolean(viewerId && sourceParticipants?.some(entry => entry?.accountId === viewerId));
  const participants = sourceParticipants?.map(participant => projectHistoryParticipant(participant, targetId, viewerIsParticipant));
  const summary: Record<string, unknown> = {
    matchId: record.matchId,
    completedAt: record.completedAt,
    roundCount: record.roundCount,
    roomVisibility: record.roomVisibility
  };
  if (sourceParticipants) summary.participants = participants;
  [
    'playerCount', 'globalEvents', 'eventCombinations', 'tradesCompleted', 'auctionsCompleted',
    'boardVariant', 'rulesetRevision', 'balanceRevision', 'rulesetDigest',
  ].forEach(key => {
    if (Object.prototype.hasOwnProperty.call(record, key)) summary[key] = record[key];
  });
  return summary;
}

function matchRecordGlobalEvents(game: MatchEvents) {
  const history = game.globalEventHistory || [];
  const titles = history.map(event => event.title);
  const current = game.globalEvent;
  if (current && !history.some(event => event.id === current.id)) {
    titles.push(current.title);
  }
  return titles.slice(0, 20);
}

function matchRecordEventCombinations(game: MatchEvents) {
  const history = game.globalEventHistory || [];
  const combinations = history.filter((event): event is MatchEvent & { comboId: string } => Boolean(event.comboId)).map(event => event.comboId);
  const current = game.globalEvent;
  if (current?.comboId && !history.some(event => event.comboId === current.comboId)) {
    combinations.push(current.comboId);
  }
  return combinations.slice(0, 10);
}

function matchRecordCasinoRows(players: readonly MatchSeat[]) {
  return players.map(player => ({
    accountId: player.accountId,
    bets: (player.casinoLedger || []).length,
    net: Number(player.casinoNet) || 0
  }));
}

function positionTotal(position: PositionInput): PositionTotal {
  return {
    quantity: Math.max(0, Math.floor(Number(position.quantity) || 0)),
    averageCost: Math.max(0, Number(position.averageCost) || 0),
    realizedPnl: Number(position.realizedPnl) || 0,
  };
}

function marginTotal(player: MatchSeat): MarginTotal | null {
  const balance = Math.max(0, Number(player.marginBalance) || 0);
  const maintenance = Math.max(0, Number(player.marginMaintenance) || 0);
  const positions = Object.keys(player.marginPositions || {}).length;
  return balance || maintenance || positions ? { balance, maintenance, positions } : null;
}

function shortTotal(player: MatchSeat): ShortTotal | null {
  const shorts = Object.values(player.shortPositions || {});
  if (!shorts.length) return null;
  const quantity = shorts.reduce((sum, item) => sum + Math.max(0, Math.floor(Number(item?.quantity) || 0)), 0);
  return { positions: shorts.length, quantity };
}

function matchRecordMarketPositions(player: MatchSeat) {
  const positions: Record<string, PositionTotal | MarginTotal | ShortTotal | OptionTotal> = Object.fromEntries(
    Object.entries(player.marketPositions || {}).map(([instrumentId, position]) => [instrumentId, positionTotal(position)])
  );
  const margin = marginTotal(player);
  if (margin) positions.__margin = margin;
  const shorts = shortTotal(player);
  if (shorts) positions.__shorts = shorts;
  const options = player.optionPositions;
  if (options?.length) positions.__options = { open: options.filter(option => option.status === 'open').length, total: options.length };
  return positions;
}

function matchRecordMarketRows(players: readonly MatchSeat[]) {
  return players.map(player => ({
    accountId: player.accountId,
    positions: matchRecordMarketPositions(player)
  }));
}

function collateralTileIndices(contract: MatchContract) {
  const values: readonly unknown[] = Array.isArray(contract.collateralTileIndices)
    ? contract.collateralTileIndices
    : contract.collateralTileIndex == null ? [] : [contract.collateralTileIndex];
  return [...new Set(values
    .map(value => Number(value))
    .filter(value => Number.isInteger(value) && value >= 0 && value < 52))].slice(0, 52);
}

function matchRecordPlayerContracts(game: MatchGame) {
  return game.playerContracts.map(contract => {
    const collateralIndices = collateralTileIndices(contract);
    return {
      id: contract.id,
      kind: contract.kind,
      fromPlayerId: contract.fromPlayerId,
      toPlayerId: contract.toPlayerId,
      fromAccountId: game.getPlayerById(contract.fromPlayerId)?.accountId || null,
      toAccountId: game.getPlayerById(contract.toPlayerId)?.accountId || null,
      fromPersonaId: game.getPlayerById(contract.fromPlayerId)?.personaId || null,
      toPersonaId: game.getPlayerById(contract.toPlayerId)?.personaId || null,
      amount: contract.amount,
      premiumRate: contract.premiumRate,
      equityShare: contract.equityShare,
      collateralTileIndices: collateralIndices,
      collateralTileIndex: collateralIndices[0] ?? null,
      propertyIndex: contract.propertyIndex ?? null,
      sourceContractId: contract.sourceContractId ?? null,
      transferSharePct: contract.transferSharePct ?? null,
      transferPrice: contract.transferPrice ?? null,
      conversionShare: contract.conversionShare ?? 0,
      equityControl: contract.equityControl ?? null,
      status: contract.status
    };
  });
}

// Builds the exact matchMeta object emitRoomState passed to
// accountStore.recordGameResults when a finished room settles its stats.
const NET_WORTH_ROWS_STORED = 40;

function playerWorth(row: RoundWorth, player: Pick<MatchSeat, 'id'>) {
  const value = row.worth?.[player.id];
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : null;
}

// Rows hold worth keyed by player id; the stored record lines worth up with the participants
// (game.players order, which recordGameResults also uses). A seat that left reads null.
// Long games keep an even stride plus the first and last row, so the chart still spans the match.
export function matchRecordNetWorthTimeline(game: MatchTimeline | null | undefined) {
  const rows: readonly RoundWorth[] = Array.isArray(game?.netWorthTimeline) ? game.netWorthTimeline : [];
  if (!rows.length) return [];
  const stride = Math.max(1, Math.ceil(rows.length / NET_WORTH_ROWS_STORED));
  const kept = rows.filter((_, index) => index % stride === 0 || index === rows.length - 1);
  while (kept.length > NET_WORTH_ROWS_STORED) kept.splice(kept.length - 2, 1);
  return kept.map(row => ({
    round: Math.max(0, Math.floor(Number(row.round) || 0)),
    worth: (game?.players || []).map(player => playerWorth(row, player)),
  }));
}

function matchRecordTiming(publicId: string, game: Pick<MatchGame, 'startedAt'>) {
  return {
    // A private room code is a working invite. Only its stable public id can reach match history.
    gameId: `match_${publicId}_${game.startedAt || Date.now()}`,
    durationSeconds: game.startedAt ? (Date.now() - game.startedAt) / 1000 : 0,
  };
}

function matchRecordRules(room: MatchRoom) {
  const rules = room.ruleset ?? {};
  const settings = room.settings ?? {};
  return {
    rulesetOverrides: rules.rulesetOverrides || settings.rulesetOverrides || [],
    boardVariant: rules.boardVariant || settings.boardVariant || 'standard-40',
    rulesetRevision: rules.rulesetRevision || settings.rulesetRevision || 1,
    rulesetDigest: room.game.rulesetDigest || rules.digest || null,
    balanceRevision: rules.balanceRevision || 1,
  };
}

function isAfkOnlyMatch(game: MatchGame) {
  const accountPlayers = game.players.filter(player => !player.isBot && player.accountId);
  return accountPlayers.length > 0 && (game.afkTurnCount ?? 0) > 0 && game.humanActionCount === 0;
}

export function buildMatchRecordOptions(room: MatchRoom) {
  const game = room.game;
  const afkOnly = isAfkOnlyMatch(game);
  return {
    ...matchRecordTiming(room.publicId, game),
    roundCount: game.roundNumber,
    roomVisibility: room.visibility,
    ...matchRecordRules(room),
    includeMatchDetails: true,
    playerCount: game.players.length,
    botOnly: game.players.length > 0 && game.players.every(player => player.isBot),
    afkOnly,
    botDecisions: Array.isArray(game.botDecisionTrace) ? game.botDecisionTrace.slice(-200) : [],
    globalEvents: matchRecordGlobalEvents(game),
    eventCombinations: matchRecordEventCombinations(game),
    tradesCompleted: game.tradesCompleted || 0,
    auctionsCompleted: game.auctionsCompleted || 0,
    netWorthTimeline: matchRecordNetWorthTimeline(game),
    casino: matchRecordCasinoRows(game.players),
    market: matchRecordMarketRows(game.players),
    playerContracts: matchRecordPlayerContracts(game)
  };
}

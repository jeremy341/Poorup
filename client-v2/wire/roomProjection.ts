// Network objects and the UI view models are deliberately different. This
// validates the core read by the room, board, roll and active-seat UI. Keep
// other fields intact but typed unknown: this is not a game-rules validator.
type Fields = Readonly<Record<string, unknown>>;
type Visibility = 'public' | 'private';
export type Dice = readonly [number, number];
export interface ProjectedSeat extends Fields {
  readonly id: string; readonly nickname: string; readonly position: number; readonly cash: number;
  readonly disconnected: boolean; readonly accountLinked: boolean;
  readonly accountId?: string | null; readonly clientId?: string;
}
export interface ProjectedTile extends Fields {
  readonly index: number; readonly name: string; readonly type: string; readonly ownerId: string | null;
}
export interface MovementWindow extends Fields {
  readonly id: number; readonly actorId: string; readonly startedAt: number; readonly readyAt: number; readonly dice: Dice;
}
export interface RoomProjection extends Fields {
  readonly serverTime: number;
  readonly room: Fields & { readonly roomName: string; readonly visibility: Visibility; readonly roomCode: string | null;
    readonly hostId: string | null; readonly started: boolean; readonly players: readonly ProjectedSeat[] };
  readonly game: Fields & { readonly started: boolean; readonly startedAt: number | null; readonly currentPlayerId: string | null;
    readonly boardVariant: string; readonly turnOrder: readonly string[]; readonly hasRolled: boolean;
    readonly diceRollSequence: number; readonly lastDice: Dice; readonly presentation: MovementWindow | null;
    readonly players: readonly ProjectedSeat[]; readonly tiles: readonly ProjectedTile[] };
}
export interface DirectoryEntry extends Fields {
  readonly roomId: string; readonly code: string | null; readonly name: string;
  readonly visibility: Visibility; readonly seats: number; readonly cap: number;
}
type Problem = 'envelope' | 'room' | 'game' | 'seats' | 'viewer' | 'board' | 'turn' | 'presentation' | 'directory';
export type Decoded<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly reason: Problem };
const bad = (reason: Problem) => ({ ok: false, reason } as const);
const fields = (x: unknown): x is Fields => typeof x === 'object' && x !== null && !Array.isArray(x);
const id = (x: unknown): x is string => typeof x === 'string' && x.length > 0;
const nullableId = (x: unknown): x is string | null => x === null || id(x);
const finite = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const natural = (x: unknown): x is number => finite(x) && Number.isSafeInteger(x) && x >= 0;
const flag = (x: unknown): x is boolean => typeof x === 'boolean';
const dice = (x: unknown): x is Dice => Array.isArray(x) && x.length === 2 &&
  x.every(n => natural(n) && n <= 6) && ((x[0] === 0) === (x[1] === 0));
function isCode(visibility: unknown, code: unknown): boolean {
  // Public rooms are discovered by opaque directory roomId, never by roomCode.
  return visibility === 'public' ? code === null : visibility === 'private' && id(code);
}
function seat(x: unknown): x is ProjectedSeat {
  return fields(x) && id(x.id) && typeof x.nickname === 'string' && natural(x.position) && finite(x.cash) &&
    flag(x.disconnected) && flag(x.accountLinked) && (x.accountId === undefined || nullableId(x.accountId)) &&
    (x.clientId === undefined || id(x.clientId));
}
function seats(x: unknown): x is ProjectedSeat[] {
  return Array.isArray(x) && x.every(seat) && new Set(x.map(p => p.id)).size === x.length;
}
function onlyViewerOwnsFields(list: readonly ProjectedSeat[], viewer: string | null | undefined): boolean {
  const marked = list.filter(p => p.clientId !== undefined);
  if (marked.length > 1 || (viewer !== undefined && marked.some(p => p.clientId !== viewer))) return false;
  // accountLinked is *public* even for an offline rival. Its accountId,
  // inventory and market holdings are not. A no-seat observer has no owner.
  return list.every(p => p.clientId !== undefined || (p.accountId == null &&
    !['marketPositions', 'items', 'bankAccount', 'bankAccountTier'].some(key => Object.hasOwn(p, key))));
}
function tiles(x: unknown): x is ProjectedTile[] {
  return Array.isArray(x) && x.length > 0 && x.every((t, i) => fields(t) && t.index === i &&
    typeof t.name === 'string' && id(t.type) && nullableId(t.ownerId));
}
function movement(x: unknown): x is MovementWindow | null {
  return x === null || (fields(x) && natural(x.id) && id(x.actorId) && dice(x.dice) &&
    finite(x.startedAt) && finite(x.readyAt) && x.readyAt >= x.startedAt);
}

/** No mutation, stripping or sorting. A rejected packet has no value to partially apply.
 * undefined = unknown viewer, null = observer, string = expected private client identity. */
export function decodeRoomProjection(input: unknown, viewerClientId?: string | null): Decoded<RoomProjection> {
  if (!fields(input) || !finite(input.serverTime)) return bad('envelope');
  const { room, game } = input;
  if (!fields(room) || !isCode(room.visibility, room.roomCode) || typeof room.roomName !== 'string' ||
      !nullableId(room.hostId) || !flag(room.started)) return bad('room');
  if (!fields(game) || !flag(game.started) || room.started !== game.started ||
      !(game.startedAt === null || finite(game.startedAt)) || !id(game.boardVariant)) return bad('game');
  if (!seats(room.players) || !seats(game.players)) return bad('seats');
  const gameSeats = new Map(game.players.map(p => [p.id, p]));
  if (room.players.length !== gameSeats.size || room.players.some(p => !gameSeats.has(p.id))) return bad('seats');
  if (!onlyViewerOwnsFields(room.players, viewerClientId) || !onlyViewerOwnsFields(game.players, viewerClientId) ||
      room.players.some(p => p.clientId !== gameSeats.get(p.id)?.clientId)) return bad('viewer');
  if (!tiles(game.tiles)) return bad('board');
  if (!nullableId(game.currentPlayerId) || !Array.isArray(game.turnOrder) || !game.turnOrder.every(id) ||
      !flag(game.hasRolled) || !natural(game.diceRollSequence) || !dice(game.lastDice)) return bad('turn');
  if (!movement(game.presentation)) return bad('presentation');
  // Structural parts above were proven, including subsets of unknown nested records.
  // Preserve additive fields unchanged so optional systems can have separate decoders.
  return { ok: true, value: input as RoomProjection };
}

export function decodeDirectoryEntry(input: unknown): Decoded<DirectoryEntry> {
  if (!fields(input) || !id(input.roomId) || !isCode(input.visibility, input.code) ||
      typeof input.name !== 'string' || !natural(input.seats) || !natural(input.cap)) return bad('directory');
  return { ok: true, value: input as DirectoryEntry };
}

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

function validEnvelope(input: unknown): input is Fields {
  return fields(input) && finite(input.serverTime);
}
function validRoom(room: unknown): room is Fields {
  if (!fields(room)) return false;
  if (!isCode(room.visibility, room.roomCode) || typeof room.roomName !== 'string') return false;
  return nullableId(room.hostId) && flag(room.started);
}
function validGame(game: unknown, roomStarted: unknown): game is Fields {
  if (!fields(game) || !flag(game.started)) return false;
  if (roomStarted !== game.started) return false;
  return (game.startedAt === null || finite(game.startedAt)) && id(game.boardVariant);
}
function matchingSeats(roomSeats: readonly ProjectedSeat[], gameSeats: ReadonlyMap<string, ProjectedSeat>): boolean {
  return roomSeats.length === gameSeats.size && roomSeats.every(p => gameSeats.has(p.id));
}
function matchingViewer(roomSeats: readonly ProjectedSeat[], gameSeats: readonly ProjectedSeat[],
  byId: ReadonlyMap<string, ProjectedSeat>, viewer: string | null | undefined): boolean {
  if (!onlyViewerOwnsFields(roomSeats, viewer)) return false;
  if (!onlyViewerOwnsFields(gameSeats, viewer)) return false;
  return roomSeats.every(p => p.clientId === byId.get(p.id)?.clientId);
}
function validTurn(game: Fields): boolean {
  if (!nullableId(game.currentPlayerId) || !Array.isArray(game.turnOrder)) return false;
  if (!game.turnOrder.every(id) || !flag(game.hasRolled)) return false;
  return natural(game.diceRollSequence) && dice(game.lastDice);
}

interface ProjectionEnvelope {
  readonly room: Fields;
  readonly game: Fields;
}

function decodeProjectionEnvelope(input: unknown): Decoded<ProjectionEnvelope> {
  if (!validEnvelope(input)) return bad('envelope');
  const { room, game } = input;
  if (!validRoom(room)) return bad('room');
  if (!validGame(game, room.started)) return bad('game');
  return { ok: true, value: { room, game } };
}

function projectionSeatProblem(envelope: ProjectionEnvelope,
  viewerClientId: string | null | undefined): Problem | null {
  const roomSeats = envelope.room.players;
  const gameSeats = envelope.game.players;
  if (!seats(roomSeats) || !seats(gameSeats)) return 'seats';
  const gameSeatsById = new Map(gameSeats.map(player => [player.id, player]));
  if (!matchingSeats(roomSeats, gameSeatsById)) return 'seats';
  if (!matchingViewer(roomSeats, gameSeats, gameSeatsById, viewerClientId)) return 'viewer';
  return null;
}

function projectionStateProblem(game: Fields): Problem | null {
  if (!tiles(game.tiles)) return 'board';
  if (!validTurn(game)) return 'turn';
  if (!movement(game.presentation)) return 'presentation';
  return null;
}

/** No mutation, stripping or sorting. A rejected packet has no value to partially apply.
 * undefined = unknown viewer, null = observer, string = expected private client identity. */
export function decodeRoomProjection(input: unknown, viewerClientId?: string | null): Decoded<RoomProjection> {
  const envelope = decodeProjectionEnvelope(input);
  if (!envelope.ok) return envelope;
  const seatProblem = projectionSeatProblem(envelope.value, viewerClientId);
  if (seatProblem) return bad(seatProblem);
  const problem = projectionStateProblem(envelope.value.game);
  if (problem) return bad(problem);
  // Structural parts above were proven, including subsets of unknown nested records.
  // Preserve additive fields unchanged so optional systems can have separate decoders.
  return { ok: true, value: input as RoomProjection };
}

function validDirectoryFields(input: Fields): boolean {
  if (!id(input.roomId)) return false;
  if (!isCode(input.visibility, input.code)) return false;
  if (typeof input.name !== 'string') return false;
  if (!natural(input.seats)) return false;
  return natural(input.cap);
}

export function decodeDirectoryEntry(input: unknown): Decoded<DirectoryEntry> {
  if (!fields(input)) return bad('directory');
  if (!validDirectoryFields(input)) return bad('directory');
  return { ok: true, value: input as DirectoryEntry };
}

// Adapt authoritative room values to the client view. The optional checked
// React core supplies already-projected fields; the stock client still reads
// ordinary snapshots. Neither route invents ownership, dice or commands.
type Fields = Readonly<Record<string, unknown>>;
type SeatWire = Fields & { readonly id: string; readonly clientId?: string };
type TileWire = Fields & { readonly index: number; readonly ownerId?: string | null };
interface RoomWire { readonly players?: readonly SeatWire[] }
interface GameWire {
  readonly players?: readonly SeatWire[];
  readonly turnOrder?: readonly string[];
  readonly currentPlayerId?: string | null;
  readonly awaitingEndTurn?: boolean;
  readonly hasRolled?: boolean;
  readonly extraRollPending?: boolean;
  readonly pendingPurchaseOffer?: { readonly playerId: string | null; readonly tileIndex?: number | null } | null;
}

interface SeatOverride {
  readonly clientViewId: string;
  readonly cash: number;
  readonly position: number;
}
interface SeatsOverride {
  readonly seats: readonly (SeatOverride & { readonly serverId: string })[];
  readonly turnIndex: number;
}
interface DeedView {
  owners: Record<number, string>;
  houses: Record<number, number>;
  mortgaged: Record<number, true>;
}
interface FlightWire { readonly playerId: string; readonly from: number; readonly to: number }

const isFields = (value: unknown): value is Fields => value !== null && typeof value === 'object';
const asFields = (value: unknown): Fields | null => isFields(value) ? value : null;
const numberOrZero = (value: unknown): number => Number(value) || 0;
const finiteOrNull = (value: unknown): number | null => typeof value === 'number' && Number.isFinite(value) ? value : null;
const isHexColor = (value: unknown): boolean => /^#[0-9a-f]{6}$/i.test(String(value));
const hexColor = (value: unknown, fallback: string): string => isHexColor(value) ? String(value).toLowerCase() : fallback;

export function sanitizeAvatarGrid(grid: unknown): (string | null)[][] | null {
  if (!Array.isArray(grid)) return null;
  const clean: ((string | null)[] | null)[] = grid.map((row: unknown) => Array.isArray(row)
    ? row.map((cell: unknown) => typeof cell === 'string' && isHexColor(cell) ? cell.toLowerCase() : null)
    : null);
  return clean.every((row): row is (string | null)[] => row !== null) ? clean : null;
}

function seatId(seat: SeatWire, viewer: string): string {
  return seat.clientId === viewer ? 'p1' : seat.id;
}

function seatIdentity(seat: SeatWire, viewer: string, core?: SeatOverride | null) {
  return {
    id: core?.clientViewId ?? seatId(seat, viewer),
    serverId: seat.id,
    clientId: seat.clientId,
    accountId: seat.accountId || null,
    accountLinked: seat.accountLinked === true,
    roomPlayerId: seat.roomPlayerId || seat.id,
    name: String(seat.nickname || 'PLAYER').toUpperCase(),
    color: hexColor(seat.color, '#cfa75f'),
    textColor: hexColor(seat.textColor ?? seat.color, '#e8d3ab'),
  };
}

function seatPresence(seat: SeatWire) {
  const presence = asFields(seat.presence);
  return seat.isBot ? null : {
    state: presence?.state === 'inactive' ? 'inactive' as const : 'active' as const,
    inactiveSince: finiteOrNull(presence?.inactiveSince),
    inactiveUntil: finiteOrNull(presence?.inactiveUntil),
  };
}

function seatFinances(seat: SeatWire) {
  return {
    bankLoan: seat.bankLoan || null,
    bankLoanOffer: seat.bankLoanOffer || null,
    bankAccountTier: Number(seat.bankAccountTier) || 1,
    bankAccount: seat.bankAccount || null,
    bankAccountUpgrade: seat.bankAccountUpgrade || null,
    reservedCash: numberOrZero(seat.reservedCash),
    items: asFields(seat.items) || {},
    casinoNet: numberOrZero(seat.casinoNet),
    marketPositions: seat.marketPositions || {},
  };
}

export function projectSeat(seat: SeatWire, viewer: string, core?: SeatOverride | null) {
  return {
    ...seatIdentity(seat, viewer, core),
    cash: core?.cash ?? numberOrZero(seat.cash),
    finalNetWorth: finiteOrNull(seat.finalNetWorth),
    pos: core?.position ?? numberOrZero(seat.position),
    online: !seat.disconnected,
    presence: seatPresence(seat),
    bankrupt: Boolean(seat.bankrupt),
    spectating: Boolean(seat.spectating),
    inDebt: Boolean(seat.inDebt),
    bot: Boolean(seat.isBot),
    jailFree: numberOrZero(seat.jailFreeCards),
    ...seatFinances(seat),
    isHost: Boolean(seat.isHost),
    ready: seat.ready === true,
    avatarGrid: sanitizeAvatarGrid(seat.avatarGrid),
    botBrain: seat.botBrain || null,
    botDifficulty: seat.botDifficulty || null,
    personaStats: seat.personaStats || null,
  };
}

type SeatView = ReturnType<typeof projectSeat>;

function sortedSeats(remote: readonly SeatWire[], game: GameWire, viewer: string): SeatView[] {
  const order = Array.isArray(game.turnOrder) && game.turnOrder.length ? game.turnOrder : remote.map(seat => seat.id);
  return remote.map(seat => projectSeat(seat, viewer)).sort((a, b) => {
    if (a.clientId === viewer) return -1;
    if (b.clientId === viewer) return 1;
    return order.indexOf(a.serverId) - order.indexOf(b.serverId);
  });
}

export function projectSeatOrder(game: GameWire, room: RoomWire, viewer: string, core?: SeatsOverride | null) {
  const remote: readonly SeatWire[] = Array.isArray(game.players) ? game.players : room.players || [];
  if (core) {
    // Core order/IDs come from the already-validated snapshot. Add the rest
    // of the legacy presentation fields without mutating that immutable core.
    const rawById = new Map(remote.map(seat => [seat.id, seat]));
    const players = core.seats.map(seat => {
      const raw = rawById.get(seat.serverId);
      if (!raw) throw new Error('Projected seat is absent from the source snapshot.');
      return projectSeat(raw, viewer, seat);
    });
    return { players, remote, turnIndex: core.turnIndex };
  }
  const players = sortedSeats(remote, game, viewer);
  return { players, remote, turnIndex: Math.max(0, players.findIndex(player => player.serverId === game.currentPlayerId)) };
}

export function projectDeedLayers(tiles: readonly TileWire[], seats: readonly { readonly id: string; readonly serverId?: string }[]): DeedView {
  const owners = tiles.flatMap(tile => {
    const owner = tile.ownerId ? seats.find(seat => seat.serverId === tile.ownerId) : undefined;
    return owner ? [[tile.index, owner.id] as const] : [];
  });
  return {
    owners: Object.fromEntries(owners),
    houses: Object.fromEntries(tiles.map(tile => [tile.index, numberOrZero(tile.houseCount)])),
    mortgaged: Object.fromEntries(tiles.filter(tile => tile.mortgaged).map(tile => [tile.index, true] as const)),
  };
}

export function projectJail(seats: readonly SeatWire[], viewer: string): Record<string, number> {
  return Object.fromEntries(seats.filter(seat => seat.inJail)
    .map(seat => [seatId(seat, viewer), Number(seat.jailTurns) || 1]));
}

export function projectTurnStage(game: GameWire): 'roll' | 'end' {
  return game.awaitingEndTurn || (game.hasRolled && !game.extraRollPending) ? 'end' : 'roll';
}

export function projectPendingPurchase(game: GameWire, viewerId: string | null): number | null {
  const offer = game.pendingPurchaseOffer;
  return offer?.playerId === viewerId ? offer?.tileIndex ?? null : null;
}

interface MotionSeat { readonly id: string; readonly pos: number; readonly serverId?: string }
interface MovementPlan<Player> { readonly player: Player; readonly from: number; readonly to: number }

export function planTableWalks<Player extends MotionSeat>(
  players: readonly Player[],
  previous: ReadonlyMap<string, number>,
  lastFlight: FlightWire | null,
  tileCount: number,
): MovementPlan<Player>[] {
  return players.flatMap(player => {
    const from = previous.get(player.id);
    const to = numberOrZero(player.pos);
    if (from == null || from === to || !((to - from + tileCount) % tileCount <= 12)) return [];
    // Flights snap to the destination; a move need not depict a lap.
    if (lastFlight && player.serverId === lastFlight.playerId) {
      if (from === lastFlight.from && to === lastFlight.to) return [];
    }
    return [{ player, from, to }];
  });
}

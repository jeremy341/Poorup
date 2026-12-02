import type { RoomProjection, ProjectedSeat } from './roomProjection.ts';

export interface CoreSeat {
  readonly serverId: string;
  readonly clientViewId: string;
  readonly cash: number;
  readonly position: number;
}
export interface RoomAuthority {
  readonly seats: readonly CoreSeat[];
  readonly turnIndex: number;
  readonly turnStage: 'roll' | 'end';
  readonly pendingBuyTile: number | null;
  readonly owners: Readonly<Record<number, string>>;
  readonly houses: Readonly<Record<number, number>>;
  readonly mortgaged: Readonly<Record<number, true>>;
  readonly jail: Readonly<Record<string, number>>;
}

function record(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Detached, display-only fields from one accepted server snapshot. No socket,
 * predictions, timers or cache; every snapshot recomputes the complete core. */
export function projectRoomAuthority({ game }: RoomProjection, viewer: string | null | undefined): RoomAuthority {
  const local = viewer ? game.players.find(player => player.clientId === viewer)?.id : undefined;
  const order = game.turnOrder.length ? game.turnOrder : game.players.map(player => player.id);
  const localId = (player: ProjectedSeat) => player.id === local ? 'p1' : player.id;
  const sorted = [...game.players].sort((a, b) => {
    if (a.id === b.id) return 0;
    if (a.id === local) return -1;
    if (b.id === local) return 1;
    return order.indexOf(a.id) - order.indexOf(b.id);
  });
  const seats = Object.freeze(sorted.map(p => Object.freeze({
    serverId: p.id, clientViewId: localId(p), cash: p.cash, position: p.position,
  })));
  const ids = new Map(seats.map(p => [p.serverId, p.clientViewId]));
  const owners: Record<number, string> = {};
  const houses: Record<number, number> = {};
  const mortgaged: Record<number, true> = {};
  for (const tile of game.tiles) {
    const owner = tile.ownerId ? ids.get(tile.ownerId) : undefined;
    if (owner !== undefined) owners[tile.index] = owner;
    houses[tile.index] = Number(tile.houseCount) || 0;
    if (tile.mortgaged) mortgaged[tile.index] = true;
  }
  const offer = game.pendingPurchaseOffer;
  const pendingBuyTile = local && record(offer) && offer.playerId === local && typeof offer.tileIndex === 'number'
    && Number.isSafeInteger(offer.tileIndex) && offer.tileIndex >= 0 ? offer.tileIndex : null;
  return Object.freeze({
    seats, owners: Object.freeze(owners), houses: Object.freeze(houses), mortgaged: Object.freeze(mortgaged),
    jail: Object.freeze(Object.fromEntries(game.players.filter(p => p.inJail)
      .map(p => [localId(p), Number(p.jailTurns) || 1]))),
    turnIndex: Math.max(0, seats.findIndex(p => p.serverId === game.currentPlayerId)),
    turnStage: game.awaitingEndTurn || (game.hasRolled && !game.extraRollPending) ? 'end' : 'roll',
    pendingBuyTile,
  });
}

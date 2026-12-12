// Shared placement policy for persisted results and the final public snapshot.
export interface PlacementPlayer {
  id: string | number;
  cash?: unknown;
  disconnected?: unknown;
  bankrupt?: unknown;
}
export function computePlacementById(players: readonly PlacementPlayer[], winnerId: string | number | null = null): Map<string | number, number> {
  const sortCash = (player: PlacementPlayer): number => Number(player.cash) || 0;
  const tier = (player: PlacementPlayer): number => (player.disconnected ? 2 : 0) + (player.bankrupt ? 1 : 0);
  const crowned = (player: PlacementPlayer): number => (winnerId && player.id === winnerId ? -1 : 0);
  return new Map([...players]
    .sort((a, b) => tier(a) - tier(b) || crowned(a) - crowned(b) || sortCash(b) - sortCash(a))
    .map((player, index) => [player.id, index + 1]));
}

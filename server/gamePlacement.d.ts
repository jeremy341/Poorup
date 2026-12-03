export function computePlacementById(players: readonly {id: string; cash?: unknown; disconnected?: unknown; bankrupt?: unknown}[], winnerId?: string | null): Map<string, number>;

// The same terminal standings and highlights power the original and React
// result overlays. The server alone can settle a result or assign placements.
type Placements = Readonly<Record<string, number>>;
interface CompletedRound {
  readonly started?: boolean;
  readonly roundNumber?: number;
  readonly lastWinner?: { readonly id?: string } | null;
  readonly finalPlacements?: unknown;
}
interface ResultSeat {
  readonly id: string;
  readonly serverId?: string | null;
  readonly cash?: number;
  readonly finalNetWorth?: number | null;
  readonly disconnected?: boolean;
  readonly bankrupt?: boolean;
  readonly spectating?: boolean;
}
interface ResultIdentity extends ResultSeat {
  readonly name: string;
  readonly textColor: string;
}
interface Standing {
  readonly placement: number | null;
  readonly isWinner: boolean;
}
interface SortableStanding extends ResultSeat, Standing { readonly _index: number }

function playerServerId(player: ResultSeat): string {
  return player.serverId || player.id;
}

function placementsRecorded(game: CompletedRound | null | undefined): boolean {
  return !game?.started && Number(game?.roundNumber) > 0 && Boolean(game?.lastWinner?.id);
}

function isPlacementMap(source: unknown): source is Readonly<Record<string, unknown>> {
  return source !== null && typeof source === 'object' && !Array.isArray(source);
}

const validPlacement = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value > 0;

export function normalizeFinalPlacements(game: CompletedRound | null | undefined): Record<string, number> | null {
  const source = game?.finalPlacements;
  if (!placementsRecorded(game) || !isPlacementMap(source)) return null;
  const placements: Record<string, number> = {};
  for (const [id,value] of Object.entries(source)) {
    if (id && validPlacement(value)) placements[id] = value;
  }
  return Object.keys(placements).length ? placements : null;
}

function legacyPlacement(player: ResultSeat): number {
  return (player.disconnected ? 2 : 0) + (player.bankrupt ? 1 : 0);
}

function placementFor(player: ResultSeat, finalPlacements: Placements | null): number | null {
  const place = finalPlacements?.[playerServerId(player)];
  return typeof place === 'number' && Number.isFinite(place) ? place : null;
}

function compareRecordedPlaces(a: number | null, b: number | null): number | null {
  if (a === null) return b === null ? null : 1;
  if (b === null) return -1;
  return a - b;
}

function compareUnplacedRows(a: SortableStanding, b: SortableStanding): number {
  const tierDifference = legacyPlacement(a) - legacyPlacement(b);
  if (tierDifference) return tierDifference;
  if (a.isWinner !== b.isWinner) return a.isWinner ? -1 : 1;
  return (Number(b.cash) || 0) - (Number(a.cash) || 0);
}

// A zero difference is still a recorded tie. Only two unplaced rows use
// the legacy elimination, winner and cash ordering.
function compareRankedRows(a: SortableStanding, b: SortableStanding): number {
  const difference = compareRecordedPlaces(a.placement, b.placement) ?? compareUnplacedRows(a, b);
  return difference || a._index - b._index;
}

export function rankGameOverPlayers<Player extends ResultSeat>(
  players: readonly Player[] | null | undefined, finalPlacements: Placements | null = null, winnerId: string | null = null,
) {
  const source: readonly Player[] = Array.isArray(players) ? players : [];
  const rows = source.map((player,_index) => ({
    ...player,
    placement:placementFor(player,finalPlacements),
    isWinner:Boolean(winnerId && (playerServerId(player) === winnerId || player.id === winnerId)),
    _index,
  }));
  rows.sort(compareRankedRows);
  return rows.map(({ _index, ...row }) => row);
}

export function gameOverScore(
  player: Pick<ResultSeat,'cash'|'finalNetWorth'> | null | undefined, endReason: string | null,
) {
  const roundLimit = endReason === 'round-limit';
  const raw = roundLimit ? player?.finalNetWorth : player?.cash;
  return {
    label:roundLimit ? 'NET WORTH' : 'CASH',
    value:typeof raw === 'number' && Number.isFinite(raw) ? raw : null,
  };
}

type StatusFlags = Pick<ResultSeat,'bankrupt'|'disconnected'|'spectating'> & { readonly isWinner?: boolean };
const GAME_OVER_STATUSES = [
  ['isWinner','WINNER'], ['bankrupt','OUT'], ['disconnected','LEFT'], ['spectating','RETIRED'],
] as const;

export function gameOverPlayerStatus(player: StatusFlags) {
  const match = GAME_OVER_STATUSES.find(([flag]) => player[flag]);
  return match?.[1] ?? 'FINISHED';
}

export function resultStandingRows(ranking: readonly (ResultIdentity & Standing)[], endReason: string | null) {
  return ranking.map((player,index) => {
    const { value } = gameOverScore(player,endReason);
    return {
      id:playerServerId(player), place:String(player.placement || index + 1).padStart(2,'0'),
      name:player.name, color:player.textColor, status:gameOverPlayerStatus(player), winner:player.isWinner,
      score:value === null ? 'N/A' : '$' + value.toLocaleString(),
    };
  });
}

interface HighlightSeat {
  readonly name: string;
  readonly itemCount?: number;
  readonly matchRebate?: number;
  readonly bestTradeNet?: number;
}
type HighlightKey = 'itemCount' | 'matchRebate' | 'bestTradeNet';
const HIGHLIGHTS: readonly { label: string; key: HighlightKey; format(value: number): string }[] = [
  { label:'MOST ITEMS', key:'itemCount', format:value => `${value} HELD` },
  { label:'BIGGEST REBATE', key:'matchRebate', format:value => `$${value.toLocaleString()}` },
  { label:'BEST TRADE', key:'bestTradeNet', format:value => `+$${value.toLocaleString()}` },
];

export function gameOverHighlights(players: readonly HighlightSeat[]) {
  return HIGHLIGHTS.flatMap(({label,key,format}) => {
    const player = players.reduce<HighlightSeat | null>((best, row) =>
      (Number(row[key]) || 0) > (Number(best?.[key]) || 0) ? row : best, null);
    const value = player?.[key];
    return player && value !== undefined && Number(value) > 0
      ? [{ label, detail:`${player.name} · ${format(value)}` }] : [];
  });
}

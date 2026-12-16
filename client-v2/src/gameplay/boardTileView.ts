// Preserve the real tile coordinates, art identities and ownership labels
// while giving the shared board logic a strict input/output contract.
type Side = 'top' | 'right' | 'bottom' | 'left';
interface GridSpace { readonly i: number; readonly col: number; readonly row: number }
export interface BoardTile extends GridSpace {
  readonly name: string;
  readonly kind: string;
  readonly side: Side;
  readonly group?: string;
  readonly price?: number | null;
}
export interface BoardSeat {
  readonly id: string;
  readonly name: string;
  readonly color: string;
  readonly avatarGrid?: unknown;
}
export interface TileState<Seat extends BoardSeat> {
  readonly players: readonly Seat[];
  readonly owners: Readonly<Record<number,string>>;
  readonly houses: Readonly<Record<number,number>>;
  readonly mortgaged: Readonly<Record<number,boolean>>;
  readonly highlight?: number | null;
}
export interface TileStatus {
  readonly ownerName?: string;
  readonly houses: number;
  readonly hotel: boolean;
  readonly mortgaged: boolean;
}
interface TileStyles<Face, Seat extends BoardSeat> {
  readonly groupColors: Readonly<Record<string, string>>;
  readonly houseLimit: number;
  readonly hotelLevel: number;
  readonly house: Face;
  readonly hotel: Face;
  artwork(tile: BoardTile): string;
  avatar(seat: Seat, size: number, seatIndex: number): Face;
  inspectable(tile: BoardTile): boolean;
  label(tile: BoardTile, status: TileStatus): string;
}

const arrowSteps: Readonly<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-1,0], ArrowRight: [1,0], ArrowUp: [0,-1], ArrowDown: [0,1],
};

function edgeTileIndex(tiles: readonly GridSpace[], key: string): number | null | undefined {
  if (key === 'Home') return tiles[0]?.i ?? null;
  if (key === 'End') return tiles.at(-1)?.i ?? null;
  return undefined;
}

function findAlongAxis(tiles: readonly GridSpace[], origin: GridSpace, step: readonly [number, number]): number | null {
  const [dx,dy] = step;
  const maxCol = Math.max(...tiles.map(tile => tile.col));
  const maxRow = Math.max(...tiles.map(tile => tile.row));
  for (let col = origin.col + dx, row = origin.row + dy;
    col >= 1 && col <= maxCol && row >= 1 && row <= maxRow; col += dx,row += dy) {
    const next = tiles.find(tile => tile.col === col && tile.row === row);
    if (next) return next.i;
  }
  return null;
}

function directionalTileIndex(tiles: readonly GridSpace[], fromIndex: number, key: string): number | null {
  const step = Object.hasOwn(arrowSteps,key) ? arrowSteps[key] : undefined;
  const origin = tiles.find(tile => tile.i === fromIndex);
  if (!step || !origin) return null;
  return findAlongAxis(tiles, origin, step);
}

export function nextBoardTile(tiles: readonly GridSpace[], fromIndex: number, key: string): number | null {
  const edgeIndex = edgeTileIndex(tiles, key);
  return edgeIndex === undefined ? directionalTileIndex(tiles, fromIndex, key) : edgeIndex;
}

export function tileClassName(tile: BoardTile): string {
  return `tile side-${tile.side}${tile.group ? ' has-strip' : ''}${tile.name.includes('AIRPORT') ? ' airport-tile' : ''}`;
}

const specialPlates: Readonly<Record<string, string>> = {
  railroad: 'board-airport', chest: 'board-chest', chance: 'board-surprise', tax: 'board-tax',
};

export function specialPlateName(tile: BoardTile): string | undefined {
  if (tile.kind === 'utility') return /ELECTRIC|POWER/.test(tile.name) ? 'board-power' : 'board-water';
  return Object.hasOwn(specialPlates,tile.kind) ? specialPlates[tile.kind] : undefined;
}

export function propertyTileLevel(tile: BoardTile, houses: Readonly<Record<number,number>>): number {
  return tile.kind === 'property' ? houses[tile.i] || 0 : 0;
}

export function tileLabelStatus(ownerName: string | undefined, level: number, mortgaged: boolean, houseLimit: number, hotelLevel: number): TileStatus {
  return { ownerName, houses:level > 0 && level < hotelLevel ? Math.min(level,houseLimit) : 0, hotel: level === hotelLevel, mortgaged };
}

export interface BoardSpaceView<Face> {
  readonly index: number;
  readonly name: string;
  readonly kind: string;
  readonly side: Side;
  readonly col: number;
  readonly row: number;
  readonly group: string;
  readonly groupColor: string;
  readonly price: number | null;
  readonly corner: boolean;
  readonly plate: string;
  readonly artwork: string;
  readonly className: string;
  readonly inspectable: boolean;
  readonly label: string;
  readonly mortgaged: boolean;
  readonly highlighted: boolean;
  readonly level: number;
  readonly owner: { readonly id: string; readonly color: string; readonly avatar: Face } | null;
  readonly building: { readonly count: number; readonly face: Face } | null;
}

interface TileAppearanceKey {
  readonly ownerKey: string;
  readonly level: number;
  readonly mortgaged: boolean;
  readonly highlighted: boolean;
}

function readTileAppearance<Seat extends BoardSeat>(tile: BoardTile, state: TileState<Seat>) {
  const owner = state.players.find(seat => seat.id === state.owners[tile.i]);
  const ownerIndex = owner ? state.players.indexOf(owner) : -1;
  const level = propertyTileLevel(tile,state.houses);
  const mortgaged = Boolean(state.mortgaged[tile.i]);
  const highlighted = state.highlight === tile.i;
  // A matching seat can be a new object; only visible data and avatar position affect the view.
  const ownerKey = owner ? JSON.stringify([owner.id, owner.name, owner.color, ownerIndex, owner.avatarGrid || null]) : '';
  return { owner, ownerIndex, key: { ownerKey, level, mortgaged, highlighted } };
}

function sameTileAppearance(previous: TileAppearanceKey, current: TileAppearanceKey): boolean {
  return previous.ownerKey === current.ownerKey && previous.level === current.level
    && previous.mortgaged === current.mortgaged && previous.highlighted === current.highlighted;
}

function tileBuildingView<Face>(level: number, isHotel: boolean, rules: Pick<TileStyles<Face, BoardSeat>, 'houseLimit' | 'house' | 'hotel'>): BoardSpaceView<Face>['building'] {
  if (level > 0) return isHotel ? { count: 1, face: rules.hotel } : { count: Math.min(level,rules.houseLimit), face: rules.house };
  return null;
}

function buildTileView<Face, Seat extends BoardSeat>(tile: BoardTile, corner: boolean, appearance: ReturnType<typeof readTileAppearance<Seat>>, rules: TileStyles<Face, Seat>): BoardSpaceView<Face> {
  const { owner, ownerIndex, key: { level, mortgaged, highlighted } } = appearance;
  const isHotel = level === rules.hotelLevel;
  return {
    index:tile.i, name:tile.name, kind:tile.kind, side:tile.side, col:tile.col, row:tile.row,
    group:tile.group || '', groupColor:rules.groupColors[tile.group ?? ''] || '', price:tile.price ?? null,
    corner, plate:specialPlateName(tile) || '', artwork:rules.artwork(tile), className:tileClassName(tile),
    inspectable:rules.inspectable(tile),
    label:rules.label(tile,tileLabelStatus(owner?.name,level,mortgaged,rules.houseLimit,rules.hotelLevel)),
    mortgaged, highlighted, level,
    owner:!corner && owner ? { id:owner.id,color:owner.color,avatar:rules.avatar(owner,1,ownerIndex) } : null,
    building:tileBuildingView(level,isHotel,rules),
  };
}

export function createBoardTileView<Face, Seat extends BoardSeat>(state: TileState<Seat>, rules: TileStyles<Face, Seat>) {
  const cache = new WeakMap<BoardTile, { key: TileAppearanceKey; view: BoardSpaceView<Face> }>();
  return function boardTileView(tile: BoardTile): BoardSpaceView<Face> {
    const corner = tile.kind.startsWith('corner');
    const appearance = readTileAppearance(tile,state);
    const previous = cache.get(tile);
    if (previous && sameTileAppearance(previous.key,appearance.key)) return previous.view;
    const view = buildTileView(tile,corner,appearance,rules);
    cache.set(tile,{ key:appearance.key,view });
    return view;
  };
}

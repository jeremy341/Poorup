// Generated from client-v2/src/gameplay; do not edit.
const arrowSteps = {
    ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
};
function edgeTileIndex(tiles, key) {
    if (key === 'Home')
        return tiles[0]?.i ?? null;
    if (key === 'End')
        return tiles.at(-1)?.i ?? null;
    return undefined;
}
function findAlongAxis(tiles, origin, step) {
    const [dx, dy] = step;
    const maxCol = Math.max(...tiles.map(tile => tile.col));
    const maxRow = Math.max(...tiles.map(tile => tile.row));
    for (let col = origin.col + dx, row = origin.row + dy; col >= 1 && col <= maxCol && row >= 1 && row <= maxRow; col += dx, row += dy) {
        const next = tiles.find(tile => tile.col === col && tile.row === row);
        if (next)
            return next.i;
    }
    return null;
}
function directionalTileIndex(tiles, fromIndex, key) {
    const step = Object.hasOwn(arrowSteps, key) ? arrowSteps[key] : undefined;
    const origin = tiles.find(tile => tile.i === fromIndex);
    if (!step || !origin)
        return null;
    return findAlongAxis(tiles, origin, step);
}
export function nextBoardTile(tiles, fromIndex, key) {
    const edgeIndex = edgeTileIndex(tiles, key);
    return edgeIndex === undefined ? directionalTileIndex(tiles, fromIndex, key) : edgeIndex;
}
export function tileClassName(tile) {
    return `tile side-${tile.side}${tile.group ? ' has-strip' : ''}${tile.name.includes('AIRPORT') ? ' airport-tile' : ''}`;
}
const specialPlates = {
    railroad: 'board-airport', chest: 'board-chest', chance: 'board-surprise', tax: 'board-tax',
};
export function specialPlateName(tile) {
    if (tile.kind === 'utility')
        return /ELECTRIC|POWER/.test(tile.name) ? 'board-power' : 'board-water';
    return Object.hasOwn(specialPlates, tile.kind) ? specialPlates[tile.kind] : undefined;
}
export function propertyTileLevel(tile, houses) {
    return tile.kind === 'property' ? houses[tile.i] || 0 : 0;
}
export function tileLabelStatus(ownerName, level, mortgaged, houseLimit, hotelLevel) {
    return { ownerName, houses: level > 0 && level < hotelLevel ? Math.min(level, houseLimit) : 0, hotel: level === hotelLevel, mortgaged };
}
function readTileAppearance(tile, state) {
    const owner = state.players.find(seat => seat.id === state.owners[tile.i]);
    const ownerIndex = owner ? state.players.indexOf(owner) : -1;
    const level = propertyTileLevel(tile, state.houses);
    const mortgaged = Boolean(state.mortgaged[tile.i]);
    const highlighted = state.highlight === tile.i;
    // A matching seat can be a new object; only visible data and avatar position affect the view.
    const ownerKey = owner ? JSON.stringify([owner.id, owner.name, owner.color, ownerIndex, owner.avatarGrid || null]) : '';
    return { owner, ownerIndex, key: { ownerKey, level, mortgaged, highlighted } };
}
function sameTileAppearance(previous, current) {
    return previous.ownerKey === current.ownerKey && previous.level === current.level
        && previous.mortgaged === current.mortgaged && previous.highlighted === current.highlighted;
}
function tileBuildingView(level, isHotel, rules) {
    if (level > 0)
        return isHotel ? { count: 1, face: rules.hotel } : { count: Math.min(level, rules.houseLimit), face: rules.house };
    return null;
}
function buildTileView(tile, corner, appearance, rules) {
    const { owner, ownerIndex, key: { level, mortgaged, highlighted } } = appearance;
    const isHotel = level === rules.hotelLevel;
    return {
        index: tile.i, name: tile.name, kind: tile.kind, side: tile.side, col: tile.col, row: tile.row,
        group: tile.group || '', groupColor: rules.groupColors[tile.group ?? ''] || '', price: tile.price ?? null,
        corner, plate: specialPlateName(tile) || '', artwork: rules.artwork(tile), className: tileClassName(tile),
        inspectable: rules.inspectable(tile),
        label: rules.label(tile, tileLabelStatus(owner?.name, level, mortgaged, rules.houseLimit, rules.hotelLevel)),
        mortgaged, highlighted, level,
        owner: !corner && owner ? { id: owner.id, color: owner.color, avatar: rules.avatar(owner, 1, ownerIndex) } : null,
        building: tileBuildingView(level, isHotel, rules),
    };
}
export function createBoardTileView(state, rules) {
    const cache = new WeakMap();
    return function boardTileView(tile) {
        const corner = tile.kind.startsWith('corner');
        const appearance = readTileAppearance(tile, state);
        const previous = cache.get(tile);
        if (previous && sameTileAppearance(previous.key, appearance.key))
            return previous.view;
        const view = buildTileView(tile, corner, appearance, rules);
        cache.set(tile, { key: appearance.key, view });
        return view;
    };
}

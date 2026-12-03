// The shared engine renders theme tokens, table stamps and editable face ink.
// Compatibility vectors include the original permissive numeric legacy cells.
export const spriteNames = [
  'logo', 'car', 'palm', 'chest', 'bulb', 'faucet', 'train', 'crown', 'note', 'arrow', 'diamond', 'send', 'help', 'dice',
  'house', 'hotel', 'pawn', 'district-brown', 'district-cyan', 'district-magenta', 'district-orange', 'district-red',
  'district-yellow', 'district-green', 'district-blue', 'district-metro-gold', 'district-metro-silver',
  'board-start', 'board-passing', 'board-prison', 'board-vacation', 'board-airport', 'board-power', 'board-water',
  'board-tax', 'board-chest', 'board-surprise', 'board-pawn', 'avatar',
];

export function glyphVariants(engine) {
  return spriteNames.map(name => [name, engine.spriteHTML(name), ...[0, 1, 2, 3, 5].map(seed =>
    engine.spriteHTML(name, seed + 1, '#3eAa79', seed)), engine.spriteHTML(name, 2, 'not-a-hex', 2)]);
}

export function faceVariants(engine) {
  const mixed = [['#Ab0142', 9, null, 'not-a-hex'], [0, '#012aB0', -1, null], [null, '#cfa75f', null, 2]];
  return {
    size: engine.FACE_SIZE, blank: engine.emptyFaceGrid(),
    preset: [0, 1, 2, 3, 5].map(seed => engine.faceGridFromPreset(seed, '#3e7d7b')),
    unpainted: engine.faceGridFromPreset(1, null), clone: engine.cloneFaceGrid(mixed),
    emptySvg: [undefined, null, []].map(grid => engine.spriteFromGrid(grid)),
    svg: engine.spriteFromGrid(mixed, 5), custom: engine.avatarHTML({ color: '#025a8d', avatarGrid: mixed }, 5, 2),
    fallback: engine.avatarHTML({ color: 'not-a-hex' }, 3, 1), omitted: engine.avatarHTML(),
    customModel: engine.avatarFaceView({ color: '#025a8d', avatarGrid: mixed }, 5, 2),
    fallbackModel: engine.avatarFaceView({ color: 'not-a-hex' }, 3, 1),
    house: engine.boardBuildingFaceView(false), hotel: engine.boardBuildingFaceView(true),
  };
}

export function hydratedVariants(engine) {
  const nodes = [
    { dataset: { sprite: 'avatar', color: '#Ab327f', seed: '3', size: '4' }, innerHTML: '' },
    { dataset: { sprite: 'board-pawn', size: '2' }, innerHTML: '' },
    { dataset: { sprite: 'crown', size: '2' }, innerHTML: '' },
    { dataset: { sprite: 'house', color: 'not-a-hex', size: '1' }, innerHTML: '' },
    { dataset: { sprite: 'hotel' }, innerHTML: '' },
    { dataset: { sprite: 'logo' }, innerHTML: '' },
    { dataset: { sprite: 'unknown-glyph' }, innerHTML: 'retain unknown' },
    { dataset: { sprite: 'diamond', done: '1' }, innerHTML: 'already hydrated' },
  ];
  const selections = [];
  const root = { querySelectorAll(selector) { selections.push(selector); return nodes; } };
  engine.hydrateSprites(root);
  const first = structuredClone(nodes);
  nodes[0].dataset.color = '#000000';
  engine.hydrateSprites(root);
  return { selections, first, repeat: nodes };
}

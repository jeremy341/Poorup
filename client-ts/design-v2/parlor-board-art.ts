import { TILES } from '../clientBoardData.js';
import { configureLocalStartTilePlacement, placePieces, tileIconHTML } from '../clientBoardRender.js';
import { spriteHTML } from '../clientSprites.js';

// Use the original artwork, not a second board renderer. Board renders (both
// React and legacy) reserve these empty sprite leaves for imperative painting.
const DETAIL_PLATES = [
  'board-chest', 'board-surprise', 'board-airport', 'board-power', 'board-water',
  'board-vacation', 'board-passing', 'board-prison',
].map(name => `.tile-plate[data-sprite="${name}"]`).join(', ');

const PASSING_BY = '<img class="parlor-passing-by-bars" src="/design-v2/board-art/passing-by-bars.svg" alt="">';
// Go To Prison used inline pixel bars before 1fd60f7; retain that original art.
const PRISON = `<svg viewBox="0 0 16 10" shape-rendering="crispEdges" aria-hidden="true">
  ${[1, 4, 7, 10, 13].map(x => `<rect x="${x}" y="0" width="1.4" height="10" fill="#d74438"/>`).join('')}
  <rect x="0" y="4" width="16" height="1.2" fill="#d74438"/></svg>`;

function artworkFor(leaf: HTMLElement, name: string | undefined) {
  if (name === 'board-passing') return PASSING_BY;
  if (name === 'board-prison') return PRISON;
  // The current plate distinguishes Metro POWER GRID from WATERWORKS. Use
  // that identity instead of the reveal helper's exact ELECTRIC COMPANY test.
  if (name === 'board-power') return spriteHTML('bulb', 3);
  if (name === 'board-water') return spriteHTML('faucet', 3);
  const index = Number(leaf.closest<HTMLElement>('.tile')?.dataset.tile);
  const tile = TILES.find(tile => tile.i === index);
  return tile ? tileIconHTML(tile) : '';
}

function startPlacement(grid: HTMLElement, count: number) {
  const heading = grid.querySelector<HTMLElement>('.tile[data-tile="0"] > .go-big');
  if (!heading) return null;
  const tile = heading.parentElement!;
  tile.toggleAttribute('data-parlor-go-occupied', count > 0);
  if (!count) return null;
  const bounds = tile.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return null;
  const captionTop = heading.getBoundingClientRect().top - bounds.top;
  // Use one row so a full table can partially stack its chips rather than
  // covering any of the three lines of the original GO typography.
  return (index: number, piece: HTMLElement) => {
    const size = piece.offsetWidth || 26;
    const available = Math.max(0, bounds.width - size - 4);
    const pitch = count > 1 ? Math.min(size + 2, available / (count - 1)) : 0;
    return { x: (index - (count - 1) / 2) * pitch, y: (captionTop - bounds.height) / 2 };
  };
}

function decoratePlate(leaf: HTMLElement) {
  const { sprite, parlorArt } = leaf.dataset;
  if (parlorArt === sprite) return;
  const markup = artworkFor(leaf, sprite);
  if (!markup) return;
  leaf.innerHTML = markup;
  leaf.dataset.done = '1';
  leaf.dataset.parlorArt = sprite!;
}

function decorateBoardArt(root: HTMLElement) {
  for (const leaf of root.querySelectorAll<HTMLElement>(DETAIL_PLATES)) decoratePlate(leaf);
}

function decorateInsertedTile(node: Node) {
  if (!(node instanceof HTMLElement)) return;
  if (node.matches('.tile') || node.id === 'react-board-tiles') decorateBoardArt(node);
}

function decorateTileInsertion(grid: HTMLElement, { target, addedNodes }: MutationRecord) {
  if (target !== grid && (target as HTMLElement).id !== 'react-board-tiles') return;
  for (const node of addedNodes) decorateInsertedTile(node);
}

function observeTileInsertions(grid: HTMLElement) {
  // Variant switches/rematches can replace the tiles. Observe the two tile
  // insertion points only; pawn motion and ownership don't repaint the art.
  const observer = new MutationObserver(records => {
    for (const record of records) decorateTileInsertion(grid, record);
  });
  observer.observe(grid, { childList: true, subtree: true });
}

function canInstallParlorBoardArt(grid: HTMLElement | null | undefined): grid is HTMLElement {
  return Boolean(grid && !grid.hasAttribute('data-parlor-board-art'));
}

function installParlorBoardArtOnGrid(grid: HTMLElement) {
  decorateBoardArt(grid);
  grid.setAttribute('data-parlor-board-art', '');
  configureLocalStartTilePlacement((count: number) => startPlacement(grid, count));
  placePieces();
  observeTileInsertions(grid);
}

export function installParlorBoardArt(grid: HTMLElement | null | undefined) {
  if (!canInstallParlorBoardArt(grid)) return;
  installParlorBoardArtOnGrid(grid);
}

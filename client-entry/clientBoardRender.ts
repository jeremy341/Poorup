// Stable board, tile art and game piece entry for both renderers.
import { REDUCED_MOTION, setHtml } from "./clientDom.js";
import { spriteHTML, avatarHTML, avatarFaceView, boardBuildingFaceView, hydrateSprites } from "../client-ts/clientSprites.js";
import { hasClientRenderer, renderClientSlot } from "../public/clientRenderer.js";
import { GROUP_COLOR, TILES, TILE_COUNT, JAIL_TILE_INDEX, MAX_HOUSES, HOTEL_LEVEL } from "../public/clientBoardData.js";
import { getTheme } from "../client-ts/clientThemeData.js";
import { state } from "./clientState.js";
import type { ClientSeat } from "./clientState.js";
import { createWalkTimeline, PIECE_WALK_STEP_MS } from "../public/clientBoardMotion.js";
import { createBoardPieces } from "../client-v2/src/gameplay/boardPieces.js";
import { createBoardRenderer } from "../client-v2/src/gameplay/boardRender.js";
import type { createBoardMotion } from "../client-v2/src/gameplay/boardMotion.js";
import type { BoardTile } from "../client-v2/src/gameplay/boardTileView.js";
import { tileSupportsInspection } from "../public/clientTileInteraction.js";
import { defaultStackOffset, startTileStackOffset } from "../public/clientBoardStack.js";
import { tileAriaLabel } from "../public/clientTileLabel.js";

export { paintSkyline, SKYLINE } from "../client-v2/src/gameplay/boardRender.js";
const boardDocument = typeof document === "undefined" ? undefined : document;
const { buildBoard, configureBoardSound, renderBoardState, tileIconHTML, playArrivalCue, playStep } = createBoardRenderer<ReturnType<typeof avatarFaceView>, ClientSeat, BoardTile>({
  document: boardDocument,
  state,
  groupColors: GROUP_COLOR,
  houseLimit: MAX_HOUSES,
  hotelLevel: HOTEL_LEVEL,
  house: boardBuildingFaceView(false),
  hotel: boardBuildingFaceView(true),
  // These two checked values still arrive through the original .js facades.
  tiles: () => TILES as readonly BoardTile[],
  theme: getTheme,
  spriteHTML,
  avatarHTML,
  avatarFaceView,
  hydrateSprites,
  tileSupportsInspection,
  tileAriaLabel,
  reducedMotion: () => REDUCED_MOTION,
  hasReactBoard: () => hasClientRenderer("boardTiles"),
  renderTiles: (mount, model) => renderClientSlot("boardTiles", mount, model),
  setHtml,
});
export { buildBoard, configureBoardSound, renderBoardState, tileIconHTML };

// Keep the public module exports stable for the plain client, React and the
// opt-in Parlor art. The TypeScript controller owns the existing token layer.
const {
  tileCenter, placePieces, startPieceWalk, cancelPieceWalk,
  setBoardPieceAppearance, configureLocalStartTilePlacement,
} = createBoardPieces({
  document: boardDocument,
  state,
  faceHTML: (seat: ClientSeat, index: number) => avatarHTML(seat, 3, index),
  gameTileCount: () => TILE_COUNT,
  jailTileIndex: () => JAIL_TILE_INDEX,
  reducedMotion: () => REDUCED_MOTION,
  defaultStepMs: PIECE_WALK_STEP_MS,
  createWalkTimeline: createWalkTimeline as ReturnType<typeof createBoardMotion>,
  defaultStackOffset,
  startTileStackOffset,
  playArrivalCue,
  playStep,
});

export {
  tileCenter, placePieces, startPieceWalk, cancelPieceWalk,
  setBoardPieceAppearance, configureLocalStartTilePlacement,
};

// Generated from client-entry/clientBoardRender.ts. Run npm run build:typed-clients.
// Stable board, tile art and game piece entry for both renderers.
import { REDUCED_MOTION, setHtml } from "./clientDom.js";
import { spriteHTML, avatarHTML, avatarFaceView, boardBuildingFaceView, hydrateSprites } from "./clientSprites.js";
import { hasClientRenderer, renderClientSlot } from "./clientRenderer.js";
import { GROUP_COLOR, TILES, TILE_COUNT, JAIL_TILE_INDEX, MAX_HOUSES, HOTEL_LEVEL } from "./clientBoardData.js";
import { getTheme } from "./clientThemeData.js";
import { state } from "./clientState.js";
import { createWalkTimeline, PIECE_WALK_STEP_MS } from "./clientBoardMotion.js";
import { createBoardPieces } from "./typed-client/gameplay/boardPieces.js";
import { createBoardRenderer } from "./typed-client/gameplay/boardRender.js";
import { tileSupportsInspection } from "./clientTileInteraction.js";
import { defaultStackOffset, startTileStackOffset } from "./clientBoardStack.js";
import { tileAriaLabel } from "./clientTileLabel.js";
export { paintSkyline, SKYLINE } from "./typed-client/gameplay/boardRender.js";
const boardDocument = typeof document === "undefined" ? undefined : document;
const { buildBoard, configureBoardSound, renderBoardState, tileIconHTML, playArrivalCue, playStep } = createBoardRenderer({
    document: boardDocument,
    state,
    groupColors: GROUP_COLOR,
    houseLimit: MAX_HOUSES,
    hotelLevel: HOTEL_LEVEL,
    house: boardBuildingFaceView(false),
    hotel: boardBuildingFaceView(true),
    // These two checked values still arrive through the original .js facades.
    tiles: () => TILES,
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
const { tileCenter, placePieces, startPieceWalk, cancelPieceWalk, setBoardPieceAppearance, configureLocalStartTilePlacement, } = createBoardPieces({
    document: boardDocument,
    state,
    faceHTML: (seat, index) => avatarHTML(seat, 3, index),
    gameTileCount: () => TILE_COUNT,
    jailTileIndex: () => JAIL_TILE_INDEX,
    reducedMotion: () => REDUCED_MOTION,
    defaultStepMs: PIECE_WALK_STEP_MS,
    createWalkTimeline: createWalkTimeline,
    defaultStackOffset,
    startTileStackOffset,
    playArrivalCue,
    playStep,
});
export { tileCenter, placePieces, startPieceWalk, cancelPieceWalk, setBoardPieceAppearance, configureLocalStartTilePlacement, };

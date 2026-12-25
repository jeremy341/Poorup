// One imperative piece layer for both tile renderers. Only the server
// snapshot changes positions; the clock and DOM here display that movement.
import type { createBoardMotion } from './boardMotion.js';
import type { StartStack } from './boardStack.js';

type WalkTimeline = ReturnType<ReturnType<typeof createBoardMotion>>;
interface Point { readonly x: number; readonly y: number }
interface PieceSeat {
  readonly id: string;
  readonly pos: number;
  readonly color: string;
  readonly name: string;
  readonly bankrupt?: boolean;
  readonly spectating?: boolean;
  readonly avatarGrid?: unknown;
  visualPos?: number | null;
}
interface PieceState<Seat extends PieceSeat> {
  readonly players: readonly Seat[];
  readonly turnIndex: number;
  readonly phase: string;
  readonly jail?: Readonly<Record<string, number>>;
}
interface WalkOptions {
  readonly path?: readonly number[];
  readonly startedAt?: number;
  readonly stepMs?: number;
  readonly pacing?: 'uniform' | 'accelerated';
}
type PaintPiece<Seat extends PieceSeat> = (node: HTMLDivElement, seat: Seat, index: number) => void;
type StartPlacement = (index: number, node: HTMLDivElement) => Point;
type PlacementFactory = (count: number) => StartPlacement | null;
type TileCenterArgs = [input: { readonly index: number | undefined; readonly zone?: string }]
  | [index: number | undefined, zone?: string];
type TimerHandle = ReturnType<typeof setTimeout>;
interface PieceWalk {
  readonly path: readonly number[];
  readonly start: Point;
  readonly startedAt: number;
  readonly timeline: WalkTimeline;
  timer?: TimerHandle;
  lastTick: number;
  cancelled: boolean;
  complete(): void;
}
interface PieceEnvironment<Seat extends PieceSeat> {
  readonly document?: Document;
  readonly state: PieceState<Seat>;
  faceHTML(seat: Seat, index: number): string;
  readonly defaultStepMs: number;
  createWalkTimeline(options: WalkOptions & { readonly now: () => number }): WalkTimeline;
  gameTileCount(): number;
  jailTileIndex(): number;
  reducedMotion(): boolean;
  playArrivalCue(index: number): void;
  playStep(): void;
  defaultStackOffset(count: number, index: number): Point;
  startTileStackOffset(stack: StartStack): Point;
}

function motionNow(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();
}

function setPiecePosition(node: HTMLElement, { x, y }: Point): void {
  node.style.setProperty('--piece-x', `${Math.round(x)}px`);
  node.style.setProperty('--piece-y', `${Math.round(y)}px`);
}
function hopPiece(node: HTMLElement): void {
  node.classList.remove('is-hopping');
  void node.offsetWidth;
  node.classList.add('is-hopping');
}
const LANDING_SETTLE_MS = 160;
function landPiece(node: HTMLElement): void {
  node.classList.add('is-landing');
  setTimeout(() => node.classList.remove('is-landing'), LANDING_SETTLE_MS + 40);
}
const visibleSeat = (seat: PieceSeat): boolean => !seat.bankrupt && !seat.spectating;

export function createBoardPieces<Seat extends PieceSeat>(env: PieceEnvironment<Seat>) {
  const { document, state } = env;
  const pieceWalks = new Map<string, PieceWalk>();
  let pieceAppearance: PaintPiece<Seat> | null = null;
  let makeStartPlacement: PlacementFactory | null = null;

  const layerNode = (): HTMLElement | null => document?.querySelector('#token-layer') ?? null;
  const tileNode = (index: number): HTMLElement | null => document?.querySelector(`.tile[data-tile="${index}"]`) ?? null;
  const pieceNode = (layer: HTMLElement | null, id: string): HTMLDivElement | null =>
    layer?.querySelector(`.piece[data-player="${id}"]`) ?? null;

  function tileCenter({ index, zone = 'passing' }: { readonly index: number | undefined; readonly zone?: string }): Point | null {
    if (index === undefined) return null;
    const tile = tileNode(index);
    const layer = layerNode();
    if (!tile || !layer) return null;
    const anchor = tile.querySelector(`[data-tile-anchor="${zone}"]`);
    const bounds = (anchor || tile).getBoundingClientRect();
    const relative = layer.getBoundingClientRect();
    if (!bounds.width || !relative.width) return null;
    return { x:bounds.left - relative.left + bounds.width / 2, y:bounds.top - relative.top + bounds.height / 2 };
  }

  function tileCenterCompatibility(...args: TileCenterArgs): Point | null {
    const [input, zone] = args;
    return typeof input === 'object' && input !== null
      ? tileCenter(input)
      : tileCenter({ index: input, zone });
  }

  function playerTileCenter({ seat, index }: { readonly seat: Seat | undefined; readonly index: number | undefined }): Point | null {
    const zone = Number(index) === env.jailTileIndex() && seat && state.jail?.[seat.id] ? 'prison' : 'passing';
    return tileCenter({ index, zone });
  }

  function cancelPieceWalk(id: string): void {
    const walk = pieceWalks.get(id);
    if (!walk) return;
    walk.cancelled = true;
    clearTimeout(walk.timer);
    pieceWalks.delete(id);
    walk.complete();
    pieceNode(layerNode(),id)?.classList.remove('is-moving','is-hopping');
  }

  function pieceWalkPath({ from, to }: { readonly from: number; readonly to: number }): number[] {
    const count = env.gameTileCount();
    const distance = (to - from + count) % count;
    if (!distance || distance > 12) return [];
    return Array.from({ length:distance }, (_,index) => (from + index + 1) % count);
  }

  function finishPieceWalk({ id, walk, node }: { readonly id: string; readonly walk: PieceWalk; readonly node: HTMLElement }): void {
    if (pieceWalks.get(id) !== walk) return;
    const seat = state.players.find(player => player.id === id);
    if (seat && seat.visualPos != null) seat.visualPos = walk.path.at(-1);
    pieceWalks.delete(id);
    node.classList.remove('is-moving','is-hopping');
    walk.complete();
    placePieces();
  }

  function skippedPieceWalk(node: HTMLElement | null, path: readonly number[], reduced: boolean): Promise<{ motionSkipped: true }> {
    const destination = path.at(-1);
    if (reduced && node && destination !== undefined) env.playArrivalCue(destination);
    return Promise.resolve({ motionSkipped: true });
  }

  function shouldSkipPieceWalk(path: readonly number[], reduced: boolean) {
    return !path.length || reduced;
  }

  function reconcilePieceWalk({ id, walk, node, timestamp = motionNow() }: { readonly id: string; readonly walk: PieceWalk; readonly node: HTMLElement; readonly timestamp?: number }): void {
    if (walk.cancelled || pieceWalks.get(id) !== walk) return;
    const progress = walk.timeline.snapshot(timestamp);
    if (progress.beforeFirst) setPiecePosition(node, walk.start);
    else {
      // Moving through the Passing By corner uses the open lane; only a
      // seated player who is actually in prison is positioned in its zone.
      const center = tileCenter({ index: walk.path[progress.index], zone: 'passing' });
      if (!center) {
        cancelPieceWalk(id);
        placePieces();
        return;
      }
      node.style.setProperty('--piece-step-ms', `${Math.min(240,walk.timeline.stepDurationMs(progress.index + 1))}ms`);
      if (progress.done) landPiece(node);
      setPiecePosition(node, center);
      hopPiece(node);
      if (walk.lastTick !== progress.index) {
        walk.lastTick = progress.index;
        env.playStep();
      }
    }
    if (progress.done) {
      finishPieceWalk({ id, walk, node });
      return;
    }
    const nextBoundary = walk.startedAt + walk.timeline.nextBoundaryMs(progress.elapsed);
    clearTimeout(walk.timer);
    walk.timer = setTimeout(() => reconcilePieceWalk({ id, walk, node }), Math.max(16, nextBoundary - timestamp));
  }

  function startPieceWalk(id: string, from: number, to: number, options: WalkOptions = {}): Promise<void | { motionSkipped: true }> {
    const origin = Number(from) || 0;
    const path: readonly number[] = Array.isArray(options.path) ? options.path : pieceWalkPath({ from: origin, to: Number(to) || 0 });
    const node = pieceNode(layerNode(),id);
    const reduced = env.reducedMotion();
    if (!node || shouldSkipPieceWalk(path, reduced)) return skippedPieceWalk(node, path, reduced);
    cancelPieceWalk(id);
    const start = playerTileCenter({ seat: state.players.find(player => player.id === id), index: origin });
    if (!start) return skippedPieceWalk(node, path, false);
    const requestedStart = Number(options.startedAt);
    const startedAt = Number.isFinite(requestedStart) ? requestedStart : motionNow();
    let complete = () => {};
    const movement = new Promise<void>(resolve => { complete = resolve; });
    const timeline = env.createWalkTimeline({ path, stepMs:options.stepMs || env.defaultStepMs, startedAt, now:motionNow, pacing:options.pacing });
    const walk: PieceWalk = { path, start, startedAt, timeline, lastTick:-1, cancelled:false, complete };
    pieceWalks.set(id, walk);
    node.classList.add('is-moving');
    setPiecePosition(node, start);
    reconcilePieceWalk({ id, walk, node });
    return movement;
  }

  function reconcilePieceWalks(timestamp = motionNow()): void {
    for (const [id,walk] of pieceWalks) {
      const node = pieceNode(layerNode(),id);
      if (!node) cancelPieceWalk(id);
      else reconcilePieceWalk({ id, walk, node, timestamp });
    }
  }

  // A piece wears the player's own face. The signature keeps a board repaint
  // from rebuilding a sprite that has not changed.
  const paintedFaces = new WeakMap<HTMLDivElement, string>();

  function ensurePiece({ layer, seat, index }: { readonly layer: HTMLElement; readonly seat: Seat; readonly index: number }): void {
    let node = pieceNode(layer,seat.id);
    if (!node) {
      node = layer.ownerDocument.createElement('div');
      node.className = 'piece';
      node.dataset.player = seat.id;
      layer.appendChild(node);
    }
    node.style.setProperty('--piece-color', seat.color);
    node.title = seat.name;
    const face = JSON.stringify([seat.color, index, seat.avatarGrid]);
    if (paintedFaces.get(node) !== face) {
      node.innerHTML = env.faceHTML(seat,index);
      paintedFaces.set(node, face);
    }
    pieceAppearance?.(node,seat,index);
  }

  function ensurePieces(): void {
    const layer = layerNode();
    if (!layer) return;
    // Number by the full list, as the sidebar does, so a face never changes when
    // an earlier player leaves the board.
    state.players.forEach((seat,index) => { if (visibleSeat(seat)) ensurePiece({ layer, seat, index }); });
    for (const node of layer.querySelectorAll<HTMLDivElement>('.piece')) {
      if (!state.players.some(seat => seat.id === node.dataset.player && visibleSeat(seat))) node.remove();
    }
  }

  function discardWalksForMissingSeats(): void {
    for (const id of pieceWalks.keys()) {
      if (!state.players.some(seat => seat.id === id)) cancelPieceWalk(id);
    }
  }

  function occupantsByPosition(): Record<number, string[]> {
    const occupants: Record<number,string[]> = {};
    for (const seat of state.players.filter(visibleSeat)) (occupants[seat.pos] ??= []).push(seat.id);
    return occupants;
  }

  function placeSeat({
    layer, seat, occupants, activeId, movingId, hop, startPlacement,
  }: {
    readonly layer: HTMLElement;
    readonly seat: Seat;
    readonly occupants: Record<number, string[]>;
    readonly activeId: string | undefined;
    readonly movingId: string | null;
    readonly hop: boolean;
    readonly startPlacement: StartPlacement | null;
  }): void {
    const node = pieceNode(layer, seat.id);
    if (!node) return;
    const center = playerTileCenter({ seat, index: seat.visualPos ?? seat.pos });
    if (!center) return;
    const stack = occupants[seat.pos] || [seat.id];
    const index = Math.max(0, stack.indexOf(seat.id));
    const offset = Number(seat.pos) === 0 && startPlacement
      ? startPlacement(index,node) : stackOffset({ count: stack.length, idx: index, position: seat.pos, node });
    node.classList.toggle('is-active', activeId === seat.id);
    if (pieceWalks.has(seat.id)) {
      node.classList.add('is-moving');
      return;
    }
    node.classList.toggle('is-moving', movingId === seat.id);
    if (hop && movingId === seat.id) hopPiece(node);
    setPiecePosition(node, { x: center.x + offset.x, y: center.y + offset.y });
  }

  function stackOffset({ count, idx, position, node }: { readonly count: number; readonly idx: number; readonly position: number; readonly node: HTMLDivElement }): Point {
    if (Number(position) === 0) {
      const tile = tileNode(0);
      const caption = tile?.querySelector('.tile-name');
      if (tile && caption) {
        const bounds = tile.getBoundingClientRect();
        const text = caption.getBoundingClientRect();
        if (bounds.height > 0) return env.startTileStackOffset({
          count, idx, tileWidth:bounds.width, tileHeight:bounds.height,
          captionTop:text.top - bounds.top - bounds.height / 2, pieceSize:node.offsetWidth || 26,
        });
      }
    }
    return env.defaultStackOffset(count,idx);
  }

  function placePieces(options: { readonly movingId?: string | null; readonly hop?: boolean } = {}): void {
    const movingId = options.movingId || null;
    ensurePieces();
    const layer = layerNode();
    if (!layer) return;
    discardWalksForMissingSeats();
    const occupants = occupantsByPosition();
    const startPlacement = makeStartPlacement?.(occupants[0]?.length ?? 0) ?? null;
    const activeId = state.phase === 'playing' ? state.players[state.turnIndex]?.id : undefined;

    for (const seat of state.players) placeSeat({ layer, seat, occupants, activeId, movingId, hop: Boolean(options.hop), startPlacement });
  }

  document?.addEventListener?.('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    reconcilePieceWalks();
    placePieces();
  });

  return {
    tileCenter: tileCenterCompatibility, placePieces, startPieceWalk, cancelPieceWalk,
    // Optional Parlor art is still a painter/offset, not a second board engine.
    setBoardPieceAppearance(paint: PaintPiece<Seat> | null) {
      pieceAppearance = paint;
      ensurePieces();
    },
    configureLocalStartTilePlacement(factory: PlacementFactory | null) {
      makeStartPlacement = factory;
    },
  };
}

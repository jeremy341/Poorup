import { paintSkyline } from "./skyline.js";
export { paintSkyline } from "./skyline.js";
// Both renderer modes own the same board attachment and focus lifecycle.
import { createBoardTileView, nextBoardTile, propertyTileLevel, tileClassName, tileLabelStatus } from "./boardTileView.js";
import type { BoardSeat, BoardSpaceView, BoardTile, TileState, TileStatus } from "./boardTileView.js";

type Skyline = readonly (readonly [number, number, number, number])[];
interface Palette { readonly far?: string; readonly near?: string; readonly light?: string }
interface BoardState<Seat extends BoardSeat> extends TileState<Seat> {
  readonly phase: string;
  readonly themeId: string;
}
interface BoardTilesModel<Face> {
  readonly generation: number;
  readonly tiles: readonly BoardSpaceView<Face>[];
  onInspect(index: number, anchor: HTMLButtonElement): void;
}
type InspectTile<Tile extends BoardTile> = (tile: Tile, anchor: HTMLButtonElement) => void;

interface BoardEnvironment<Face, Seat extends BoardSeat, Tile extends BoardTile> {
  readonly document?: Document;
  readonly state: BoardState<Seat>;
  readonly groupColors: Readonly<Record<string, string>>;
  readonly houseLimit: number;
  readonly hotelLevel: number;
  readonly house: Face;
  readonly hotel: Face;
  tiles(): readonly Tile[];
  theme(id: string): { readonly skyline: { readonly board?: Skyline }; readonly palette: Palette };
  spriteHTML(name: string, size: number, color?: string): string;
  avatarHTML(seat: Seat, size: number, seatIndex: number): string;
  avatarFaceView(seat: Seat, size: number, seatIndex: number): Face;
  hydrateSprites(target: Element): void;
  tileSupportsInspection(tile: BoardTile): boolean;
  tileAriaLabel(tile: BoardTile, status?: TileStatus): string;
  reducedMotion(): boolean;
  hasReactBoard(): boolean;
  renderTiles(mount: HTMLElement, model: BoardTilesModel<Face>): boolean;
  setHtml(el: Element, markup: string): void;
}
interface BoardMoments { stamps: HTMLElement[]; builds: HTMLElement[] }

export const SKYLINE: Skyline = [
  [0, 24, 6, 12], [9, 17, 5, 19], [15, 27, 4, 9], [20, 12, 6, 24], [27, 21, 5, 15],
  [33, 6, 7, 30], [41, 15, 5, 21], [47, 2, 8, 34], [56, 18, 5, 18], [62, 10, 6, 26],
  [69, 22, 5, 14], [75, 15, 6, 21], [82, 25, 5, 11],
];
const BOARD_SKYLINE: Skyline = [
  [4, 22, 6, 12], [11, 16, 5, 18], [17, 25, 4, 9], [22, 12, 6, 22], [29, 20, 5, 14],
  [35, 6, 7, 28], [43, 14, 5, 20], [49, 2, 8, 32], [58, 17, 5, 17], [64, 10, 6, 24],
  [71, 21, 5, 13], [77, 15, 6, 19],
];

function tileIconHTML(tile: Pick<BoardTile, "kind" | "name">, sprite: BoardEnvironment<unknown, BoardSeat, BoardTile>["spriteHTML"]): string {
  switch (tile.kind) {
    case "corner-parking": return sprite("car", 4);
    case "corner-vacation": return sprite("palm", 4);
    case "chest": return '<img class="board-icon-mark board-icon-chest" src="/assets/board-icons/treasure-chest.svg" alt="Treasure">';
    case "chance": return '<img class="board-icon-mark board-icon-surprise" src="/assets/board-icons/surprise.svg" alt="Surprise">';
    case "tax": return '<span class="deck-glyph g400" style="font-size:13px;color:#c88f2e">$</span>';
    case "railroad": return tile.name.includes("AIRPORT")
      ? '<img class="airport-mark" src="/assets/airport-plane.svg" alt="Airport">'
      : sprite("train", 3);
    case "utility": return sprite(tile.name === "ELECTRIC COMPANY" ? "bulb" : "faucet", 3);
    default: return "";
  }
}

const STRIP_EDGES = {
  bottom: "top:0;left:0;right:0;height:var(--tile-strip-size);border-bottom:1px solid var(--edge-0)",
  top: "bottom:0;left:0;right:0;height:var(--tile-strip-size);border-top:1px solid var(--edge-0)",
  left: "top:0;bottom:0;right:0;width:var(--tile-strip-size);border-left:1px solid var(--edge-0)",
  right: "top:0;bottom:0;left:0;width:var(--tile-strip-size);border-right:1px solid var(--edge-0)",
};

const GO_CORNER_HTML = `<span class="go-big">GO</span>
          <span class="t-tile tile-name" style="color:#a79d7d">COLLECT</span>
          <span class="t-tile tile-price" style="color:#cfa75f">$200</span>`;

const PASSING_BY_ART = '<img class="passing-by-bars-art" src="/design-v2/board-art/passing-by-bars.svg" alt="">';
const PASSING_CORNER_HTML = `<span class="passing-by-corner-layout">
          <span class="t-tile tile-name passing-by-corner-label">PASSING BY</span>
          <span class="passing-by-prison-zone" aria-hidden="true">
            ${PASSING_BY_ART}
          </span>
          <span class="passing-by-token-anchor passing-by-token-anchor-pass" data-tile-anchor="passing" aria-hidden="true"></span>
          <span class="passing-by-token-anchor passing-by-token-anchor-prison" data-tile-anchor="prison" aria-hidden="true"></span>
        </span>`;

const PRISON_BARS_ART = `<svg class="jail-bars" viewBox="0 0 16 10" shape-rendering="crispEdges" aria-hidden="true">
            ${[1, 4, 7, 10, 13].map((x) => `<rect x="${x}" y="0" width="1.4" height="10" fill="#d74438"/>`).join("")}
            <rect x="0" y="4" width="16" height="1.2" fill="#d74438"/></svg>`;
const PRISON_BARS_HTML = `${PRISON_BARS_ART}
          <span class="t-tile tile-name" style="color:var(--red-bright)">PRISON</span>`;

function boardArtworkHTML(tile: BoardTile, sprite: BoardEnvironment<unknown, BoardSeat, BoardTile>["spriteHTML"]): string {
  if (tile.kind === "corner-jail") return PASSING_BY_ART;
  if (tile.kind === "corner-go-jail") return PRISON_BARS_ART;
  return tileIconHTML(tile, sprite);
}

function cornerFaceHTML(tile: BoardTile, sprite: BoardEnvironment<unknown, BoardSeat, BoardTile>["spriteHTML"]): string {
  if (tile.kind === "corner-go") return GO_CORNER_HTML;
  if (tile.kind === "corner-jail") return PASSING_CORNER_HTML;
  if (tile.kind === "corner-go-jail") return PRISON_BARS_HTML;
  return `<span class="t-tile tile-name">${tile.name}</span>${boardArtworkHTML(tile, sprite)}`;
}

function priceLineHTML(tile: BoardTile): string {
  if (tile.price == null) return "";
  const paidLabel = tile.kind === "tax" ? `PAY $${tile.price}` : `$${tile.price}`;
  return `<span class="t-tile tile-price">${paidLabel}</span>`;
}

function tileFaceHTML(tile: BoardTile, sprite: BoardEnvironment<unknown, BoardSeat, BoardTile>["spriteHTML"]): string {
  const name = `<span class="t-tile tile-name">${tile.name}</span>`;
  const price = priceLineHTML(tile);
  if (tile.kind === "property") return `<span class="tile-face">${name}${price}</span>`;
  if (tile.kind === "chance") {
    return `<span class="tile-face tile-face-special"><span class="tile-icon tile-icon-large">${tileIconHTML(tile, sprite)}</span></span>`;
  }
  if (tile.kind === "chest") {
    const icon = `<span class="tile-icon tile-icon-large">${tileIconHTML(tile, sprite)}</span>`;
    return `<span class="tile-face tile-face-special tile-face-chest">${name}${icon}</span>`;
  }
  if (tile.kind === "tax") return `<span class="tile-face tile-face-special tile-face-tax">${name}<span class="tile-meta">${price}</span></span>`;
  const icon = `<span class="tile-icon">${tileIconHTML(tile, sprite)}</span>`;
  const faceClass = "tile-face-special";
  return `<span class="tile-face ${faceClass}">${name}<span class="tile-meta">${icon}${price}</span></span>`;
}

export function createBoardRenderer<Face, Seat extends BoardSeat, Tile extends BoardTile>(env: BoardEnvironment<Face, Seat, Tile>) {
  const { document, state, groupColors, houseLimit, hotelLevel, spriteHTML, avatarHTML, hydrateSprites,
    tileAriaLabel, tileSupportsInspection, setHtml } = env;
  const get = <E extends Element = HTMLElement>(selector: string) => document?.querySelector<E>(selector) ?? null;

  function stripStyle(tile: BoardTile): string {
    const c = groupColors[tile.group ?? ""];
    if (!c) return "";
    const edge = STRIP_EDGES[tile.side];
    if (!edge) return "";
    return `background:color-mix(in srgb, ${c} 78%, var(--surface-2));${edge}`;
  }

  function applyTileFace(el: HTMLButtonElement, tile: BoardTile): void {
    if (tile.kind.startsWith("corner")) {
      el.classList.add("is-corner");
      el.innerHTML = cornerFaceHTML(tile, spriteHTML);
      return;
    }
    const strip = tile.group ? `<span class="tile-strip" style="${stripStyle(tile)}"></span>` : "";
    el.innerHTML = strip + `<span class="tile-owner" style="display:none"></span>` + tileFaceHTML(tile, spriteHTML);
  }

  function buildTile(grid: HTMLElement, tile: Tile, onTileClick: InspectTile<Tile>): void {
    if (!document) return;
    const el = document.createElement("button");
    el.className = tileClassName(tile);
    el.dataset.tile = String(tile.i);
    el.setAttribute("aria-label", tileAriaLabel(tile));
    el.setAttribute("tabindex", "-1");
    if (!tileSupportsInspection(tile)) el.setAttribute("aria-disabled", "true");
    el.style.gridColumn = String(tile.col);
    el.style.gridRow = String(tile.row);
    applyTileFace(el, tile);
    el.insertAdjacentHTML("beforeend", `<span class="tile-build side-${tile.side}"></span>`);
    el.addEventListener("click", () => {
      if (!tileSupportsInspection(tile)) return;
      onTileClick(tile, el);
    });
    grid.insertBefore(el, get("#center-field"));
  }

  // ROVING TILE FOCUS: the board is one tab stop, not forty. Exactly one tile carries tabindex 0 (the
  // last focused, else the first); Arrow keys move along the grid, Home/End jump to the first/last tile.
  let rovingTileIndex = 0;
  const boundBoardGrids = new WeakSet<HTMLElement>();

  function setRovingTile(grid: HTMLElement, active: HTMLButtonElement | null): void {
    grid.querySelectorAll(".tile").forEach((el) => el.setAttribute("tabindex", "-1"));
    if (!active) return;
    active.setAttribute("tabindex", "0");
    rovingTileIndex = Number(active.dataset.tile);
  }

  function eventTile(event: Event) {
    return event.target instanceof Element ? event.target.closest<HTMLButtonElement>(".tile") : null;
  }

  function isModifiedKey(event: KeyboardEvent) {
    return event.ctrlKey || event.metaKey || event.altKey || event.shiftKey;
  }

  function onBoardKeydown(event: KeyboardEvent): void {
    if (isModifiedKey(event)) return;
    const el = eventTile(event);
    if (!el) return;
    const next = nextBoardTile(env.tiles(), Number(el.dataset.tile), event.key);
    if (next === null || next === Number(el.dataset.tile)) return;
    const grid = el.closest<HTMLElement>("#board-grid") || get("#board-grid");
    if (!grid) return;
    const target = grid.querySelector<HTMLButtonElement>(`.tile[data-tile="${next}"]`);
    if (!target) return;
    event.preventDefault();
    setRovingTile(grid, target);
    target.focus();
  }

  function bindBoardRoving(grid: HTMLElement): void {
    if (boundBoardGrids.has(grid)) return;
    boundBoardGrids.add(grid);
    grid.addEventListener("keydown", onBoardKeydown);
    grid.addEventListener("focusin", (event) => {
      const el = eventTile(event);
      if (el && el.getAttribute("tabindex") !== "0") setRovingTile(grid, el);
    });
  }

  let reactBoardGeneration = 0;
  let reactInspector: InspectTile<Tile> | null = null;
  const boardTileView = createBoardTileView(state, {
    groupColors,
    houseLimit,
    hotelLevel,
    house: env.house,
    hotel: env.hotel,
    artwork: tile => boardArtworkHTML(tile, spriteHTML),
    avatar: env.avatarFaceView,
    inspectable: tileSupportsInspection,
    label: tileAriaLabel,
  });

  function inspectReactTile(index: number, anchor: HTMLButtonElement): void {
    const tile = env.tiles().find(candidate => candidate.i === index);
    if (tile && tileSupportsInspection(tile)) reactInspector?.(tile, anchor);
  }

  function tileLevel(tile: BoardTile): number {
    return propertyTileLevel(tile, state.houses);
  }

  function tileLabel(tile: BoardTile, owner: BoardSeat | undefined, level: number, mortgaged: boolean): string {
    return tileAriaLabel(tile, tileLabelStatus(owner?.name, level, mortgaged, houseLimit, hotelLevel));
  }

  let lastBoardFrame: { mount: HTMLElement; generation: number; tiles: BoardSpaceView<Face>[] } | null = null;

  function renderReactBoard(grid: HTMLElement): readonly BoardSpaceView<Face>[] | undefined {
    const mount = grid.querySelector<HTMLElement>("#react-board-tiles");
    if (!mount) return;
    const tiles = env.tiles().map(boardTileView);
    const generation = reactBoardGeneration;
    const previous = lastBoardFrame;
    if (previous?.mount === mount && previous.generation === generation) {
      const priorTiles = previous.tiles;
      if (tiles.length === priorTiles.length && tiles.every((tile, index) => tile === priorTiles[index])) return priorTiles;
    }
    if (!env.renderTiles(mount, { generation, tiles, onInspect: inspectReactTile })) return;
    lastBoardFrame = { mount, generation, tiles };
    return tiles;
  }

  function buildReactBoard(grid: HTMLElement, onTileClick: InspectTile<Tile>): void {
    let mount = grid.querySelector<HTMLElement>("#react-board-tiles");
    if (!mount) {
      if (!document) return;
      mount = document.createElement("div");
      mount.id = "react-board-tiles";
      // The tiles are still direct grid layout items while React gets an
      // exclusive subtree. The skyline, HUD and movement pieces keep their
      // original hosts, event listeners, focus and positioning.
      mount.style.display = "contents";
      grid.insertBefore(mount, get("#center-field"));
    }
    reactInspector = onTileClick;
    reactBoardGeneration++;
    renderReactBoard(grid);
  }

  function buildBoard(onTileClick: InspectTile<Tile>): void {
    const grid = get("#board-grid");
    if (!grid) return;
    const theme = env.theme(state.themeId);
    paintSkyline(get("#board-skyline"), theme.skyline.board || BOARD_SKYLINE, theme.palette);
    if (env.hasReactBoard()) buildReactBoard(grid, onTileClick);
    else {
      grid.querySelectorAll(".tile").forEach(n => n.remove());
      env.tiles().forEach(tile => buildTile(grid, tile, onTileClick));
    }
    hydrateSprites(grid);
    setRovingTile(grid, grid.querySelector<HTMLButtonElement>(`.tile[data-tile="${rovingTileIndex}"]`) || grid.querySelector<HTMLButtonElement>(".tile"));
    bindBoardRoving(grid);
  }

  function renderTileState(el: HTMLElement, tile: BoardTile): void {
    el.classList.toggle("is-highlight", state.highlight === tile.i);
    el.classList.toggle("is-mortgaged", !!state.mortgaged[tile.i]);
  }

  // Ownership pips show the owner's face, not just their color: two seats may share a color once
  // the icon (color plus face) is the identity. Markup is memoized by signature like board tokens,
  // so repaints are a cache lookup and any face or color change re-renders by itself.
  function ownerPipMarkup(owner: Seat, index: number) {
    const grid = owner.avatarGrid ? JSON.stringify(owner.avatarGrid) : "";
    return { sig: `${owner.id}:${owner.color}:${index}:${grid}`, markup: avatarHTML(owner, 1, index) };
  }

  // Injected by main.js so the board can tick and thunk without owning an audio engine.
  let boardSound: (name: "house" | "step") => void = () => {};
  function configureBoardSound(playSound: ((name: "house" | "step") => void) | null): void {
    boardSound = typeof playSound === "function" ? playSound : () => {};
  }

  // One-shot motion (owner stamp, building pop): restart the class, then drop it after `ms`.
  const oneShotTimers = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>();
  function playOneShot(el: HTMLElement, className: string, ms: number): void {
    if (env.reducedMotion()) return;
    clearTimeout(oneShotTimers.get(el));
    el.classList.remove(className);
    void el.offsetWidth;
    el.classList.add(className);
    oneShotTimers.set(el, setTimeout(() => el.classList.remove(className), ms));
  }

  // Reduced motion skips the animated walk, so the piece would appear on its destination with no cue.
  // This substitute is a 200ms colour/opacity ring on the destination tile only (no travel). It is a
  // distinct one-shot class so it never fights `is-highlight`, and it clears itself on animationend
  // with a safety timeout for browsers/tabs that never fire the event.
  const ARRIVAL_CUE_MS = 200;
  const arrivalCueTimers = new WeakMap<HTMLElement, { clear(): void }>();
  function playArrivalCue(tileIndex: number): void {
    const el = get(`.tile[data-tile="${tileIndex}"]`);
    if (!el) return;
    arrivalCueTimers.get(el)?.clear();
    const clear = () => {
      clearTimeout(timer);
      arrivalCueTimers.delete(el);
      el.classList.remove("is-arrival-cue");
      el.removeEventListener("animationend", onEnd);
    };
    const onEnd = (event: AnimationEvent) => { if (event.animationName === "tile-arrival-cue") clear(); };
    el.classList.remove("is-arrival-cue");
    void el.offsetWidth;
    el.classList.add("is-arrival-cue");
    el.addEventListener("animationend", onEnd);
    const timer = setTimeout(clear, ARRIVAL_CUE_MS + 100);
    arrivalCueTimers.set(el, { clear });
  }

  // `dataset.*Seen` is undefined until a tile's first paint, so initial hydration and rebuilt boards
  // never count as a change; only a later transition does.
  function changedSince(el: HTMLElement, key: "ownerSeen" | "buildSeen", value: number | string, isForward: (previous: string, next: string) => boolean): boolean {
    const previous = el.dataset[key];
    el.dataset[key] = String(value);
    if (previous === undefined) return false;
    return isForward(previous, String(value));
  }

  function renderTileOwner(el: HTMLElement, tile: BoardTile): boolean {
    const pip = el.querySelector<HTMLElement>(".tile-owner");
    if (!pip) return false;
    const owner = state.players.find((p) => p.id === state.owners[tile.i]);
    pip.style.display = owner ? "block" : "none";
    el.classList.toggle("is-owned", Boolean(owner));
    const stamped = changedSince(el, "ownerSeen", owner?.id ?? "", (before, after) => after !== "" && before !== after);
    if (!owner) {
      el.style.removeProperty("--tile-owner");
      return false;
    }
    el.style.setProperty("--tile-owner", owner.color);
    const face = ownerPipMarkup(owner, state.players.indexOf(owner));
    if (pip.dataset.sig !== face.sig) {
      pip.innerHTML = face.markup;
      pip.dataset.sig = face.sig;
    }
    return stamped;
  }

  function housesRowHTML(count: number): string {
    return Array.from({ length: Math.min(count, houseLimit) }).map(() => spriteHTML("house", 1, "#4b853d")).join("");
  }

  function tileBuildHTML(tile: BoardTile): string {
    const level = tileLevel(tile);
    if (level <= 0) return "";
    if (level === hotelLevel) return spriteHTML("hotel", 1, "#cfa75f");
    return housesRowHTML(level);
  }

  // Returns the build element when its level rose since the last paint (a new house or hotel appeared).
  function renderTileBuild(el: HTMLElement, tile: BoardTile): HTMLElement | null {
    const buildEl = el.querySelector<HTMLElement>(".tile-build");
    if (!buildEl) return null;
    setHtml(buildEl, tileBuildHTML(tile));
    const level = tileLevel(tile);
    const grew = changedSince(el, "buildSeen", level, (before, after) => Number(after) > Number(before));
    return grew ? buildEl : null;
  }

  function renderTileLabel(el: HTMLElement, tile: BoardTile): void {
    const owner = state.players.find((p) => p.id === state.owners[tile.i]);
    const label = tileLabel(tile, owner, tileLevel(tile), Boolean(state.mortgaged[tile.i]));
    if (el.getAttribute("aria-label") !== label) el.setAttribute("aria-label", label);
  }

  function renderBoardTile(tile: BoardTile, moments: BoardMoments): void {
    const el = get(`.tile[data-tile="${tile.i}"]`);
    if (!el) return;
    renderTileState(el, tile);
    if (renderTileOwner(el, tile)) moments.stamps.push(el);
    const grown = renderTileBuild(el, tile);
    if (grown) moments.builds.push(grown);
    renderTileLabel(el, tile);
  }

  // A handful of changes in one pass is a play (buy, rent, build, trade); a flood is a snapshot
  // catch-up (rejoin, restore) and stays quiet instead of stamping the whole board.
  const MAX_STAMPS_PER_PASS = 2;
  const MAX_BUILDS_PER_PASS = 4;
  const STAMP_MS = 320;
  const BUILD_POP_MS = 240;

  function playBoardMoments(moments: BoardMoments): void {
    if (state.phase !== "playing") return;
    if (moments.stamps.length && moments.stamps.length <= MAX_STAMPS_PER_PASS) {
      moments.stamps.forEach((el) => playOneShot(el, "is-stamping", STAMP_MS));
    }
    if (moments.builds.length && moments.builds.length <= MAX_BUILDS_PER_PASS) {
      moments.builds.forEach((buildEl) => playOneShot(buildEl, "is-popping", BUILD_POP_MS));
      boardSound("house");
    }
  }

  function collectTileMoments(el: HTMLElement, tile: BoardSpaceView<Face>, moments: BoardMoments) {
    if (!tile.corner && changedSince(el, "ownerSeen", tile.owner?.id ?? "", (before, after) => after !== "" && before !== after)) {
      moments.stamps.push(el);
    }
    if (changedSince(el, "buildSeen", tile.level, (before, after) => Number(after) > Number(before))) {
      const build = el.querySelector<HTMLElement>(".tile-build");
      if (build) moments.builds.push(build);
    }
  }

  function collectReactBoardMoments(grid: HTMLElement, views: readonly BoardSpaceView<Face>[], moments: BoardMoments): void {
    for (const tile of views) {
      const el = grid.querySelector<HTMLElement>(`.tile[data-tile="${tile.index}"]`);
      if (!el) continue;
      collectTileMoments(el, tile, moments);
    }
  }

  function renderBoardState(): void {
    const moments: BoardMoments = { stamps: [], builds: [] };
    if (env.hasReactBoard()) {
      const grid = get("#board-grid");
      const views = grid && renderReactBoard(grid);
      if (grid && views) collectReactBoardMoments(grid, views, moments);
    } else env.tiles().forEach(tile => renderBoardTile(tile, moments));
    playBoardMoments(moments);
  }

  return {
    buildBoard, renderBoardState, configureBoardSound, playArrivalCue,
    playStep: () => boardSound("step"),
    tileIconHTML: (tile: Pick<BoardTile, "kind" | "name">) => tileIconHTML(tile, spriteHTML),
  };
}

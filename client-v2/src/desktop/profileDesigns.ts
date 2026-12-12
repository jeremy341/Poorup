// Display and paint the current, browser-local design. Only named tiles,
// palette options and face geometry cross the renderer boundary.
import type { AppearanceChoice, PixelFace } from "./lobbySetup.js";

type FacePixel = PixelFace["grid"][number][number];
type FaceGrid = PixelFace["grid"];
export type EditableFaceGrid = FacePixel[][];
export interface SavedDesign {
  readonly id: string;
  readonly designName?: string;
  readonly name?: string;
  readonly color: string;
  readonly avatarGrid: FaceGrid;
}
export interface DesignDraft {
  designName: string;
  color: string;
  grid: EditableFaceGrid;
  tool: "paint" | "erase";
  paintColor: string;
}
export interface ProfileDesignState {
  readonly appearance: AppearanceChoice;
  readonly profiles: readonly SavedDesign[];
  profileDraft: DesignDraft | null;
  editingProfileId: string | null;
}
export interface ProfileSwatchesModel {
  readonly kind: "token" | "ink";
  readonly colors: readonly { readonly color: string; readonly active: boolean }[];
  readonly redraw: number;
}
export interface ProfileAppearanceModel {
  readonly face: PixelFace;
  readonly name: string;
  readonly color: string;
}
export interface ProfileLibraryTile extends ProfileAppearanceModel {
  readonly id: string;
  readonly draft: boolean;
  readonly selected: boolean;
  readonly editing: boolean;
}
export interface ProfileLibraryModel {
  readonly tiles: readonly ProfileLibraryTile[];
  readonly revision: number;
}
interface FaceCell {
  readonly x: number;
  readonly y: number;
  readonly fill: FacePixel;
  readonly tabIndex: 0 | -1;
}
export interface ProfileFaceCanvasModel {
  readonly cells: readonly FaceCell[];
  readonly revision: number;
}

interface DesignSlots {
  profileAppearance: ProfileAppearanceModel;
  profileSwatches: ProfileSwatchesModel;
  profileLibrary: ProfileLibraryModel;
  profileFaceCanvas: ProfileFaceCanvasModel;
}
interface ProfileDesignsHost {
  readonly state: ProfileDesignState;
  readonly maxProfiles: number;
  getDocument(): Document;
  profileDesignName(profile: SavedDesign): string;
  escape(value: unknown): string;
  spriteFromGrid(grid: FaceGrid, size: number): string;
  avatarFaceView(entity: { color?: string; avatarGrid: FaceGrid }, size: number, seed?: number): PixelFace;
  renderClientSlot<K extends keyof DesignSlots>(slot: K, target: HTMLElement, model: DesignSlots[K]): boolean;
  renderProfileSummary(): void;
}

const PROFILE_SWATCHES = ["#d74438", "#286ea1", "#d9a62f", "#35a653", "#a04e6f", "#3e7d7b", "#7b5029", "#cfa75f"];
const FACE_PALETTE = ["#f0d9ac", "#e8d3ab", "#cfa75f", "#c88f2e", "#9b783d", "#5c5033", "#01070a", "#ffffff", "#d74438", "#35a653", "#286ea1", "#d9a62f"];
const UNTITLED = "UNTITLED DESIGN";

export function profileLibraryTileClass(tile: ProfileLibraryTile) {
  return `profile-library-tile${tile.selected ? " is-active" : ""}${tile.draft ? " is-draft" : ""}${tile.editing ? " is-editing" : ""}`;
}

export function profileLibraryTileLabel(tile: ProfileLibraryTile) {
  if (tile.draft) return "UNSAVED DRAFT · LIVE PREVIEW";
  if (tile.editing) return "EDITING · LIVE PREVIEW";
  return tile.selected ? "ACTIVE DESIGN" : "TAP TO SELECT";
}

export function faceCellLabel({ x, y }: FaceCell) {
  return `Paint pixel row ${y + 1} column ${x + 1}`;
}

export function createProfileDesigns(host: ProfileDesignsHost) {
  const { state, maxProfiles, profileDesignName, escape: esc, spriteFromGrid, avatarFaceView } = host;
  const $ = <T extends HTMLElement = HTMLElement>(selector: string) => host.getDocument().querySelector<T>(selector);
  let paletteRedraw = 0;
  let libraryRedraw = 0;
  // Match the native grid's single tab stop, which the keyboard can move.
  let faceFocus = { x: 0, y: 0 };

  function setFaceFocus(x: number, y: number) {
    faceFocus = { x, y };
  }

  function updateDesignButton(selector: string, labelSelector: string, disabled: boolean, label: string) {
    const button = $<HTMLButtonElement>(selector);
    if (!button) return;
    button.disabled = disabled;
    const text = button.querySelector(labelSelector);
    if (text) text.textContent = label;
  }

  function configureDesignButtons() {
    const atCap = state.profiles.length >= maxProfiles;
    const label = `MAX ${maxProfiles} DESIGNS`;
    updateDesignButton("#profile-library-new-btn", ".t-label", atCap, atCap ? label : "+ NEW DESIGN");
    updateDesignButton("#profile-library-save-btn", ".cta-text", !state.profileDraft || atCap, atCap ? label : "SAVE DESIGN");
  }

  function libraryTiles(): ProfileLibraryTile[] {
    const { profileDraft, editingProfileId, appearance, profiles } = state;
    const cards: ProfileLibraryTile[] = [];
    if (profileDraft && !editingProfileId) {
      const { color, designName, grid } = profileDraft;
      cards.push({ id: "draft", name: designName || UNTITLED, color, face: avatarFaceView({ color, avatarGrid: grid }, 3, 0), draft: true, selected: false, editing: false });
    }
    for (const profile of profiles) {
      const draft = editingProfileId === profile.id ? profileDraft : null;
      const color = draft?.color ?? profile.color;
      const grid = draft?.grid ?? profile.avatarGrid;
      cards.push({
        id: profile.id, color, name: draft ? draft.designName || UNTITLED : profileDesignName(profile),
        face: avatarFaceView({ color, avatarGrid: grid }, 3, cards.length),
        draft: false, selected: appearance === profile.id, editing: Boolean(draft),
      });
    }
    return cards;
  }

  function libraryTileHTML(tile: ProfileLibraryTile) {
    const { color, face, name, draft, selected } = tile;
    const id = esc(tile.id);
    const nameMarkup = `<span class="profile-library-name-row"><span class="profile-library-name-chip" style="background:${color}" aria-hidden="true"></span><span class="t-label profile-library-tile-name">${esc(name)}</span></span>`;
    const avatar = `<span class="profile-library-tile-avatar">${spriteFromGrid(face.grid, face.size)}</span>`;
    const status = `<span class="t-micro ${draft ? "g400" : "ink-3"}">${profileLibraryTileLabel(tile)}</span>`;
    const info = `${avatar}<span class="profile-library-tile-info">${nameMarkup}${status}</span>`;
    const select = draft
      ? `<div class="profile-library-tile-select profile-library-tile-draft" aria-label="Unsaved design preview">${info}</div>`
      : `<button class="profile-library-tile-select" type="button" data-profile-select="${id}" aria-pressed="${selected}">${info}</button>`;
    const actions = draft
      ? '<span class="t-micro g400 profile-library-draft-badge">DRAFT</span>'
      : `<button class="btn-dark" type="button" data-profile-edit="${id}"><span class="t-label">EDIT</span></button><button class="btn-dark profile-library-delete" type="button" data-profile-delete="${id}"><span class="t-label">DELETE</span></button>`;
    return `<div class="${profileLibraryTileClass(tile)}">
      ${select}
      <div class="profile-library-tile-actions">${actions}</div>
    </div>`;
  }

  function renderProfileLibrary() {
    configureDesignButtons();
    const list = $("#profile-library-list");
    if (!list) return;
    const tiles = libraryTiles();
    if (host.renderClientSlot("profileLibrary", list, { tiles, revision: ++libraryRedraw })) return;
    list.innerHTML = tiles.length
      ? tiles.map(libraryTileHTML).join("")
      : '<p class="profile-library-empty">No custom designs yet. Press <strong style="color:var(--gold-300)">+ NEW DESIGN</strong> to draw your first player.</p>';
  }

  function renderProfilePalette(kind: ProfileSwatchesModel["kind"], selected: string | null, redraw: number) {
    const token = kind === "token";
    const target = $(token ? "#profile-swatches" : "#face-palette");
    if (!target) return;
    const colors = (token ? PROFILE_SWATCHES : FACE_PALETTE)
      .map(color => ({ color, active: color.toLowerCase() === selected?.toLowerCase() }));
    if (host.renderClientSlot("profileSwatches", target, { kind, colors, redraw })) return;
    const base = token ? "profile-swatch" : "face-swatch";
    const attribute = token ? "data-color" : "data-ink";
    const label = token ? "Player" : "Paint";
    target.innerHTML = colors.map(({ color, active }) => `<button type="button" class="${base}${active ? " is-active" : ""}" style="background:${color}" ${attribute}="${color}" title="${color}" aria-label="${label} color ${color}" aria-pressed="${active}"></button>`).join("");
  }

  function faceCellHTML(cell: FaceCell) {
    const { x, y, fill, tabIndex } = cell;
    const style = fill ? `background-color:${fill};background-image:none` : "";
    return `<button type="button" class="face-cell" tabindex="${tabIndex}" data-x="${x}" data-y="${y}" style="${style}" aria-label="${faceCellLabel(cell)}"></button>`;
  }

  function renderProfileFaceEditor(draft: DesignDraft, redraw: number) {
    renderProfilePalette("ink", draft.tool === "paint" ? draft.paintColor : null, redraw);
    const faceColorPicker = $<HTMLInputElement>("#face-color-picker");
    if (faceColorPicker) faceColorPicker.value = draft.paintColor;
    $("#face-tool-paint")?.classList.toggle("is-active", draft.tool === "paint");
    $("#face-tool-erase")?.classList.toggle("is-active", draft.tool === "erase");

    const canvas = $("#face-canvas");
    if (canvas) {
      const cells = draft.grid.flatMap((row, y) => row.map((fill, x): FaceCell =>
        ({ x, y, fill, tabIndex: x === faceFocus.x && y === faceFocus.y ? 0 : -1 })));
      if (!host.renderClientSlot("profileFaceCanvas", canvas, { cells, revision: redraw })) canvas.innerHTML = cells.map(faceCellHTML).join("");
    }
  }

  function renderProfileEditor() {
    const draft = state.profileDraft;
    if (!draft) return;
    $("#profile-delete-btn")?.classList.toggle("is-hidden", !state.editingProfileId);
    const saveLabel = $("#profile-library-save-btn")?.querySelector(".cta-text");
    if (saveLabel) saveLabel.textContent = state.editingProfileId ? "Save Changes" : "Save Design";
    const redraw = ++paletteRedraw;
    renderProfilePalette("token", draft.color, redraw);
    const colorPicker = $<HTMLInputElement>("#profile-color-picker");
    const name = $<HTMLInputElement>("#profile-name");
    if (colorPicker) colorPicker.value = draft.color;
    if (name) name.value = draft.designName;

    renderProfileFaceEditor(draft, redraw);

    updateProfilePreview();
    host.renderProfileSummary();
  }

  function updateProfilePreview() {
    const draft = state.profileDraft;
    if (!draft) return;
    const avatar = $("#profile-preview-av");
    const target = avatar?.closest<HTMLElement>(".profile-preview-row");
    const name = (draft.designName || UNTITLED).toUpperCase();
    const model = { face: avatarFaceView({ avatarGrid: draft.grid }, 6), name, color: draft.color };
    if (!target || !host.renderClientSlot("profileAppearance", target, model)) {
      if (avatar) avatar.innerHTML = spriteFromGrid(draft.grid, 6);
      const label = $("#profile-preview-name");
      if (label) label.textContent = name;
      const chip = $("#profile-preview-chip");
      if (chip) chip.style.background = draft.color;
    }
    renderProfileLibrary();
    host.renderProfileSummary();
  }

  function paintFaceCell(x: number, y: number) {
    const draft = state.profileDraft;
    if (!draft) return;
    const row = draft.grid[y];
    if (!row || !Number.isInteger(x)) return;
    if (x < 0 || x >= row.length) return;
    const color = draft.tool === "erase" ? null : draft.paintColor;
    if (row[x] === color) return;
    row[x] = color;
    // Keep the existing canvas nodes during a stroke (focus and pointer capture).
    const cell = $(`#face-canvas .face-cell[data-x="${x}"][data-y="${y}"]`);
    if (cell) {
      cell.style.backgroundColor = color || "";
      cell.style.backgroundImage = color ? "none" : "";
    }
    updateProfilePreview();
  }

  return { renderProfileLibrary, renderProfileEditor, updateProfilePreview, paintFaceCell, setFaceFocus };
}

// Home/profile entry, editor draft actions and DOM delegation. The app still
// owns persistence, navigation, dialog confirmation and signed-in face writes.
import type { AppearanceChoice, PixelFace } from "./lobbySetup.js";
import type { DesignDraft, EditableFaceGrid, ProfileDesignState, SavedDesign } from "./profileDesigns.js";
import type { ComputerProfileSubject } from "./computerProfile.js";

const PROFILE_TABS = ["overview", "stats", "designs", "history", "achievements", "account"] as const;
export type ProfileTab = typeof PROFILE_TABS[number];
type AccountMode = "edit" | "register" | "login";
type FaceGrid = PixelFace["grid"];
type AccountAppearance = { readonly color?: string | null; readonly avatarGrid?: FaceGrid | null };

interface EditorState extends ProfileDesignState {
  readonly account?: { readonly account?: AccountAppearance | null } | null;
  profileSubject: ComputerProfileSubject | null;
  profileTab: ProfileTab;
  homeReturnView: "setup-return" | "home";
}
type FaceSaveResult = { success: true } | { success: false; skipped: true } | { success: false; skipped?: false; error: string };
type Confirmation = { title: string; message: string; confirmLabel: string; onConfirm(): void };

interface ProfileEditorHost {
  readonly state: EditorState;
  readonly maxProfiles: number;
  getDocument(): Document;
  getWindow(): Window;
  onNextFrame(run: () => void): void;
  random(): number;
  getProfileById(id: string): SavedDesign | null;
  upsertProfile(profile: SavedDesign): SavedDesign | "limit" | null;
  deleteProfile(id: string): void;
  profileDesignName(profile: SavedDesign): string;
  emptyFaceGrid(): EditableFaceGrid;
  faceGridFromPreset(seed: number, color: string): EditableFaceGrid;
  cloneFaceGrid(grid: FaceGrid): EditableFaceGrid;
  saveFaceToAccount(face: { color: string; avatarGrid: FaceGrid }): Promise<FaceSaveResult>;
  showView(view: "profile" | "game"): void;
  notice(message: string, severity: "warning"): void;
  closeRoomsModal(): void;
  openConfirmModal(options: Confirmation): void;
  openAccountModal(mode: AccountMode, trigger: HTMLElement): void;
  closeAccountModal(): void;
  logoutAccount(): unknown;
  setActiveAppearance(choice: AppearanceChoice): void;
  leaveRoomForHome(): void;
  renderHome(): void;
  renderSetup(): void;
  renderLobbyRail(): void;
  renderAccountPanel(): void;
  renderProfileSummary(): void;
  renderProfileLibrary(): void;
  renderProfileEditor(): void;
  updateProfilePreview(): void;
  paintFaceCell(x: number, y: number): void;
  setFaceFocus(x: number, y: number): void;
  bindProfileStatisticsControls(): void;
  bindProfileHistoryControls(): void;
  bindProfileAchievementsControls(): void;
}

const TAB_KEYS = ["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp", "Home", "End"];
const FACE_STEPS: Readonly<Record<string, readonly [number, number] | undefined>> = {
  ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1],
};

function closestTarget<T extends HTMLElement>(e: Event, selector: string) {
  return e.target instanceof Element ? e.target.closest<T>(selector) : null;
}

function profileTabIndex(current: number, key: string, length: number) {
  if (key === "Home") return 0;
  if (key === "End") return length - 1;
  return (current + (key === "ArrowRight" || key === "ArrowDown" ? 1 : -1) + length) % length;
}

export function createProfileEditor(host: ProfileEditorHost) {
  const {
    state, maxProfiles, profileDesignName, faceGridFromPreset, cloneFaceGrid,
    renderProfileSummary, renderProfileLibrary, renderProfileEditor, updateProfilePreview, paintFaceCell,
  } = host;
  const $ = <T extends HTMLElement = HTMLElement>(selector: string) => host.getDocument().querySelector<T>(selector);
  const tabs = () => [...host.getDocument().querySelectorAll<HTMLButtonElement>("#profile-tabs [data-profile-tab]")];
  let isPainting = false;

  function keepProfileTabVisible(button: HTMLElement | null) {
    const tablist = $("#profile-tabs");
    if (!tablist || !button || tablist.clientWidth <= 0) return;
    const strip = tablist.getBoundingClientRect();
    const tab = button.getBoundingClientRect();
    if (tab.left < strip.left) tablist.scrollLeft -= strip.left - tab.left;
    else if (tab.right > strip.right) tablist.scrollLeft += tab.right - strip.right;
  }

  function setProfileTab(tab = "overview", focus = false) {
    const next = PROFILE_TABS.find(value => value === tab) ?? "overview";
    state.profileTab = next;
    const root = $("#view-profile");
    if (root) root.dataset.profileTab = next;
    tabs().forEach((button) => {
      const active = button.dataset.profileTab === next;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-selected", String(active));
      button.tabIndex = active ? 0 : -1;
    });
    host.getDocument().querySelectorAll("#view-profile .profile-tab-panel").forEach((panel) => {
      panel.classList.toggle("is-hidden", panel.id !== `profile-panel-${next}`);
    });
    keepProfileTabVisible($(`#profile-tab-${next}`));
    renderProfileSummary();
    if (focus) $(`#profile-panel-${next}`)?.focus({ preventScroll: true });
  }

  function onProfileTabsKeydown(e: KeyboardEvent) {
    const buttons = tabs();
    const from = closestTarget<HTMLButtonElement>(e, "[data-profile-tab]");
    const at = from ? buttons.indexOf(from) : -1;
    if (at < 0 || !TAB_KEYS.includes(e.key)) return;
    const next = buttons[profileTabIndex(at, e.key, buttons.length)];
    if (!next) return;
    e.preventDefault();
    setProfileTab(next.dataset.profileTab);
    next.focus({ preventScroll: true });
    keepProfileTabVisible(next);
  }

  function clearProfileSubject() {
    state.profileSubject = null;
    $("#view-profile")?.removeAttribute("data-subject");
  }

  function showComputerProfile(subject: ComputerProfileSubject) {
    state.profileSubject = subject;
    const root = $("#view-profile");
    if (root) root.dataset.subject = "computer";
    state.profileTab = "overview";
    host.showView("profile");
    setProfileTab("overview");
  }

  function draftFromSaved(profile: SavedDesign): DesignDraft {
    return {
      designName: profileDesignName(profile), color: profile.color,
      grid: cloneFaceGrid(profile.avatarGrid), tool: "paint", paintColor: profile.color,
    };
  }

  function draftFromAccount(account: AccountAppearance | null | undefined): DesignDraft {
    const color = account?.color || "#d74438";
    return {
      designName: "", color,
      grid: account?.avatarGrid ? cloneFaceGrid(account.avatarGrid) : faceGridFromPreset(0, color),
      tool: "paint", paintColor: "#f0d9ac",
    };
  }

  // Profile opens on Overview. Callers that mean "edit a design" name the tab.
  function openProfileEditor(fromPhase: "home" | "setup", profileId?: string | null,
    tab: ProfileTab = fromPhase === "setup" ? "designs" : "overview") {
    clearProfileSubject();
    host.closeRoomsModal();
    state.homeReturnView = fromPhase === "setup" ? "setup-return" : "home";
    state.editingProfileId = profileId || null;
    const existing = profileId ? host.getProfileById(profileId) : null;
    state.profileDraft = existing ? draftFromSaved(existing) : draftFromAccount(state.account?.account);
    state.profileTab = tab;
    renderProfileEditor();
    host.renderAccountPanel();
    renderProfileLibrary();
    host.showView("profile");
    setProfileTab(state.profileTab);
    host.onNextFrame(() => $("#profile-hero-name")?.focus({ preventScroll: true }));
  }

  function announceProfileSave(message: string) {
    const status = $("#profile-save-status");
    if (status) status.textContent = message;
  }

  function draftProfilePayload(draft: DesignDraft, asNew: boolean): SavedDesign {
    const hasInk = draft.grid.some(row => row.some(Boolean));
    return {
      id: !asNew && state.editingProfileId ? state.editingProfileId : `pf_${host.random().toString(36).slice(2, 9)}`,
      designName: String(draft.designName || "").trim().slice(0, 12).toUpperCase() || "UNTITLED DESIGN",
      color: draft.color, avatarGrid: hasInk ? draft.grid : faceGridFromPreset(0, draft.color),
    };
  }

  function syncSavedDesignToAccount(saved: SavedDesign) {
    if (!state.account) return;
    host.saveFaceToAccount({ color: saved.color, avatarGrid: saved.avatarGrid }).then((result) => {
      if (result.success) {
        host.renderAccountPanel();
        return;
      }
      if (result.skipped) return;
      const announcer = $("#error-announcer");
      if (announcer) announcer.textContent = result.error;
    });
  }

  function stayAfterSave(saved: SavedDesign) {
    state.editingProfileId = saved.id;
    state.profileDraft = draftFromSaved(saved);
    renderProfileEditor();
    renderProfileLibrary();
    setProfileTab("designs");
    announceProfileSave(`Saved "${profileDesignName(saved)}" as a new design.`);
  }

  function saveProfileDesign({ asNew = false, stay = false } = {}) {
    const draft = state.profileDraft;
    if (!draft) return null;
    const saved = host.upsertProfile(draftProfilePayload(draft, asNew));
    if (saved === "limit") {
      announceProfileSave(`You can only save up to ${maxProfiles} designs. Delete one to make room.`);
      return saved;
    }
    if (!saved) return null;
    host.setActiveAppearance(saved.id);
    syncSavedDesignToAccount(saved);
    if (stay) stayAfterSave(saved);
    return saved;
  }

  function finishEditor() {
    state.profileDraft = null;
    state.editingProfileId = null;
    if (state.homeReturnView === "setup-return") {
      host.showView("game");
      host.renderSetup();
      host.renderLobbyRail();
    } else {
      host.leaveRoomForHome();
      host.renderHome();
    }
  }

  function closeProfileEditor(save: boolean) {
    if (save) {
      const saved = saveProfileDesign({ asNew: !state.editingProfileId });
      if (!saved || saved === "limit") return;
    }
    finishEditor();
  }

  function deleteCurrentProfile() {
    if (state.editingProfileId) host.deleteProfile(state.editingProfileId);
    finishEditor();
  }

  function confirmDeleteProfile(id: string | undefined, onConfirm: () => void) {
    const profile = id ? host.getProfileById(id) : null;
    if (!profile) return;
    host.openConfirmModal({
      title: "Delete saved design?",
      message: `Delete “${profileDesignName(profile)}”? This cannot be undone.`,
      confirmLabel: "DELETE DESIGN",
      onConfirm,
    });
  }

  function onProfileListClick(e: Event) {
    const deleteButton = closestTarget<HTMLButtonElement>(e, "[data-profile-delete]");
    if (deleteButton) {
      e.stopPropagation();
      const id = deleteButton.dataset.profileDelete;
      confirmDeleteProfile(id, () => {
        if (!id) return;
        if (state.editingProfileId === id) deleteCurrentProfile();
        else {
          host.deleteProfile(id);
          renderProfileLibrary();
          renderProfileSummary();
        }
      });
      return;
    }
    const edit = closestTarget<HTMLButtonElement>(e, "[data-profile-edit]");
    if (edit) {
      e.stopPropagation();
      openProfileEditor("home", edit.dataset.profileEdit, "designs");
      return;
    }
    const id = closestTarget<HTMLButtonElement>(e, "[data-profile-select]")?.dataset.profileSelect;
    const profile = id ? host.getProfileById(id) : null;
    if (profile) host.setActiveAppearance(profile.id);
  }

  function onNewDesign() {
    if (state.profiles.length >= maxProfiles) {
      host.notice(`You can only save up to ${maxProfiles} custom designs. Delete one to make room.`, "warning");
      return;
    }
    openProfileEditor("home", null, "designs");
  }

  function openActiveAppearance(tab: ProfileTab) {
    openProfileEditor("home", typeof state.appearance === "string" ? state.appearance : null, tab);
  }

  function onProfileHeroAccountClick(e: Event) {
    const trigger = closestTarget<HTMLButtonElement>(e, "#profile-hero-account-btn");
    if (trigger) host.openAccountModal(state.account?.account ? "edit" : "register", trigger);
  }

  function paintCell(cell: HTMLElement) {
    paintFaceCell(Number(cell.dataset.x), Number(cell.dataset.y));
  }

  function onFaceCellKeydown(e: KeyboardEvent) {
    const cell = closestTarget<HTMLButtonElement>(e, ".face-cell");
    if (!cell) return;
    const step = FACE_STEPS[e.key];
    if (step) {
      e.preventDefault();
      const canvas = cell.closest("#face-canvas") || cell.parentElement;
      if (!canvas) return;
      const cells = [...canvas.querySelectorAll<HTMLButtonElement>(".face-cell")];
      const cols = Math.max(...cells.map(c => Number(c.dataset.x))) + 1;
      const rows = Math.max(...cells.map(c => Number(c.dataset.y))) + 1;
      const x = Math.min(cols - 1, Math.max(0, Number(cell.dataset.x) + step[0]));
      const y = Math.min(rows - 1, Math.max(0, Number(cell.dataset.y) + step[1]));
      const next = canvas.querySelector<HTMLButtonElement>(`.face-cell[data-x="${x}"][data-y="${y}"]`);
      if (next) {
        host.setFaceFocus(x, y);
        cells.forEach(c => { c.tabIndex = -1; });
        next.tabIndex = 0;
        next.focus();
      }
      return;
    }
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    paintCell(cell);
  }

  function onFacePointerDown(e: PointerEvent) {
    const cell = closestTarget<HTMLButtonElement>(e, ".face-cell");
    if (!cell) return;
    isPainting = true;
    cell.setPointerCapture?.(e.pointerId);
    paintCell(cell);
  }

  function onFacePointerMove(e: PointerEvent) {
    if (!isPainting) return;
    const document = host.getDocument();
    const pointerTarget = typeof document.elementFromPoint === "function" ? document.elementFromPoint(e.clientX, e.clientY) : null;
    const cell = pointerTarget?.closest<HTMLElement>(".face-cell") || closestTarget<HTMLElement>(e, ".face-cell");
    if (cell) paintCell(cell);
  }

  function onFaceMouseDown(e: MouseEvent) {
    const cell = closestTarget<HTMLElement>(e, ".face-cell");
    if (!cell) return;
    isPainting = true;
    paintCell(cell);
  }

  function onFaceMouseOver(e: MouseEvent) {
    if (!isPainting) return;
    const cell = closestTarget<HTMLElement>(e, ".face-cell");
    if (cell) paintCell(cell);
  }

  function changeDraft(update: (draft: DesignDraft) => void, render = renderProfileEditor) {
    const draft = state.profileDraft;
    if (!draft) return;
    update(draft);
    render();
  }

  function setInk(color: string) {
    changeDraft(draft => { draft.tool = "paint"; draft.paintColor = color; });
  }

  function bindEditorInputs() {
    $("#profile-name")?.addEventListener("input", (e) => {
      const input = e.currentTarget;
      if (input instanceof HTMLInputElement) changeDraft(draft => { draft.designName = input.value.toUpperCase().slice(0, 12); }, updateProfilePreview);
    });
    $("#profile-swatches")?.addEventListener("click", (e) => {
      const color = closestTarget<HTMLButtonElement>(e, "[data-color]")?.dataset.color;
      if (color) changeDraft(draft => { draft.color = color; });
    });
    $("#profile-color-picker")?.addEventListener("input", (e) => {
      const input = e.currentTarget;
      if (input instanceof HTMLInputElement) changeDraft(draft => { draft.color = input.value; });
    });
    bindFaceTools();
  }

  function bindFaceTools() {
    $("#face-palette")?.addEventListener("click", (e) => {
      const color = closestTarget<HTMLButtonElement>(e, "[data-ink]")?.dataset.ink;
      if (color) setInk(color);
    });
    $("#face-color-picker")?.addEventListener("input", (e) => {
      if (e.currentTarget instanceof HTMLInputElement) setInk(e.currentTarget.value);
    });
    $("#face-tool-paint")?.addEventListener("click", () => changeDraft(draft => { draft.tool = "paint"; }));
    $("#face-tool-erase")?.addEventListener("click", () => changeDraft(draft => { draft.tool = "erase"; }));
    $("#face-clear-btn")?.addEventListener("click", () => changeDraft(draft => { draft.grid = host.emptyFaceGrid(); }));
    $("#face-default-btn")?.addEventListener("click", () => changeDraft(draft => { draft.grid = faceGridFromPreset(0, draft.color); }));
  }

  function bindFaceCanvas() {
    const canvas = $("#face-canvas");
    canvas?.addEventListener("mousedown", onFaceMouseDown);
    canvas?.addEventListener("mouseover", onFaceMouseOver);
    canvas?.addEventListener("click", (e) => {
      const cell = closestTarget<HTMLElement>(e, ".face-cell");
      if (cell) paintCell(cell);
    });
    canvas?.addEventListener("keydown", onFaceCellKeydown);
    canvas?.addEventListener("pointerdown", onFacePointerDown);
    canvas?.addEventListener("pointermove", onFacePointerMove);
    const stopPainting = () => { isPainting = false; };
    host.getWindow().addEventListener("mouseup", stopPainting);
    host.getWindow().addEventListener("pointerup", stopPainting);
    canvas?.addEventListener("dragstart", (e) => e.preventDefault());
  }

  function bindAccountControls() {
    const buttons = ["register", "login", "edit"] as const;
    for (const mode of buttons) {
      $(`#account-${mode}-btn`)?.addEventListener("click", (e) => {
        if (e.currentTarget instanceof HTMLElement) host.openAccountModal(mode, e.currentTarget);
      });
    }
    $("#account-logout-btn")?.addEventListener("click", host.logoutAccount);
    $("#account-scrim")?.addEventListener("click", host.closeAccountModal);
  }

  function bindProfileNavigation() {
    host.bindProfileStatisticsControls();
    host.bindProfileHistoryControls();
    host.bindProfileAchievementsControls();
    host.getDocument().querySelectorAll("[data-global-profile-trigger]").forEach((button) => {
      button.addEventListener("click", () => openActiveAppearance("overview"));
    });
    $("#profile-main > .profile-hero")?.addEventListener("click", onProfileHeroAccountClick);
    $("#profile-overview-edit-btn")?.addEventListener("click", () => {
      setProfileTab("designs");
      $("#profile-name")?.focus({ preventScroll: true });
    });
    $("#profile-tabs")?.addEventListener("click", (e) => {
      const button = closestTarget<HTMLButtonElement>(e, "[data-profile-tab]");
      if (button) setProfileTab(button.dataset.profileTab);
    });
    $("#profile-tabs")?.addEventListener("keydown", onProfileTabsKeydown);
  }

  function bindProfileUi() {
    bindProfileNavigation();
    $("#chair-edit-btn")?.addEventListener("click", () => openActiveAppearance("designs"));
    $("#profile-library-new-btn")?.addEventListener("click", onNewDesign);
    $("#profile-library-save-btn")?.addEventListener("click", () => {
      saveProfileDesign({ asNew: !state.editingProfileId, stay: true });
    });
    $("#profile-library-list")?.addEventListener("click", onProfileListClick);
    bindAccountControls();
    $("#profile-delete-btn")?.addEventListener("click", () => confirmDeleteProfile(state.editingProfileId ?? undefined, deleteCurrentProfile));
    bindEditorInputs();
    bindFaceCanvas();
    $("#profile-cancel-btn")?.addEventListener("click", () => closeProfileEditor(false));
    $("#profile-back-btn")?.addEventListener("click", () => closeProfileEditor(false));
  }

  return { bindProfileUi, openProfileEditor, closeProfileEditor, showComputerProfile };
}

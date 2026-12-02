// PROFILE BINDINGS: the profile/account/achievements surface
// bindings plus the design-editor state machine (draft, save,
// delete, face painting). showView and emitServer are injected by
// the entry module; every selector, string and payload is the
// exact main.js code.
import { $ } from "./clientDom.js";
import { state, getProfileById, upsertProfile, deleteProfile } from "./clientState.js";
import { MAX_PROFILES, profileDesignName } from "./clientSanitize.js";
import { emptyFaceGrid, faceGridFromPreset, cloneFaceGrid } from "./clientSprites.js";
import { saveFaceToAccount } from "./clientAccountAppearance.js";
import {
  renderProfileSummary,
  renderProfileLibrary,
  renderProfileEditor,
  updateProfilePreview,
  paintFaceCell,
  renderAccountPanel,
  setProfileHistoryExpanded,
  selectProfileHistoryDetailTab,
  setProfileHistoryFilter,
  setAllProfileHistoryRowsExpanded,
} from "./clientProfileRender.js";
import { openConfirmModal } from "./clientSurfaces.js";
import { setFaceFocus } from "./clientProfileRender.js";
import {
  openAchievementModal,
  closeAchievementModal,
  setAchievementFilter,
  setAchievementDateFilter,
  setAchievementRarityFilter,
  openAccountModal,
  closeAccountModal,
  logoutAccount,
} from "./clientAccountIdentity.js";
import { setActiveAppearance, renderSetup, renderLobbyRail, leaveRoomForHome } from "./clientLobbyUi.js";
import { closeRoomsModal, renderHome } from "./clientRoomsUi.js";

let host = { showView: noop, emitServer: noop, notice: noop };

function noop() {}

export function configureProfileBindings(hooks) {
  host = { ...host, ...hooks };
}

function keepProfileTabVisible(button) {
  const tablist = $("#profile-tabs");
  if (!tablist || !button || tablist.clientWidth <= 0) return;
  const strip = tablist.getBoundingClientRect();
  const tab = button.getBoundingClientRect();
  if (tab.left < strip.left) tablist.scrollLeft -= strip.left - tab.left;
  else if (tab.right > strip.right) tablist.scrollLeft += tab.right - strip.right;
}

function setProfileTab(tab = "designs", focus = false) {
  const allowed = ["overview", "stats", "designs", "history", "achievements", "account"];
  const next = allowed.includes(tab) ? tab : "designs";
  state.profileTab = next;
  const root = $("#view-profile");
  if (root) root.dataset.profileTab = next;
  document.querySelectorAll("#profile-tabs [data-profile-tab]").forEach((button) => {
    const active = button.dataset.profileTab === next;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-selected", String(active));
    button.tabIndex = active ? 0 : -1;
  });
  document.querySelectorAll("#view-profile .profile-tab-panel").forEach((panel) => {
    panel.classList.toggle("is-hidden", panel.id !== `profile-panel-${next}`);
  });
  keepProfileTabVisible($(`#profile-tab-${next}`));
  renderProfileSummary();
  if (focus) {
    const panel = $(`#profile-panel-${next}`);
    panel?.focus({ preventScroll: true });
  }
}

function focusTabWithKey(event, tablist, selector) {
  const tabs = [...tablist.querySelectorAll(selector)];
  const current = tabs.indexOf(event.target.closest(selector));
  if (current < 0 || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return false;
  event.preventDefault();
  let nextIndex = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1
    : (current + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
  const next = tabs[nextIndex];
  next.click();
  next.focus({ preventScroll: true });
  return true;
}

function onProfileStatsClick(event) {
  const button = event.target.closest("[data-profile-stat-tab]");
  if (!button) return;
  const root = button.closest("#profile-statistics-content");
  const selected = button.dataset.profileStatTab;
  root.querySelectorAll("[data-profile-stat-tab]").forEach((tab) => {
    const active = tab === button;
    tab.classList.toggle("is-active", active);
    tab.setAttribute("aria-selected", String(active));
    tab.tabIndex = active ? 0 : -1;
  });
  root.querySelectorAll(".profile-stat-tab-panel").forEach((panel) => {
    panel.hidden = panel.id !== `profile-stat-panel-${selected}`;
  });
  button.focus({ preventScroll: true });
}

function onProfileHistoryClick(event) {
  const filter = event.target.closest("[data-profile-history-filter]");
  if (filter && filter.tagName !== "SELECT") {
    setProfileHistoryFilter(filter.getAttribute("data-profile-history-filter"));
    return;
  }
  const bulk = event.target.closest("[data-profile-history-bulk]");
  if (bulk) {
    setAllProfileHistoryRowsExpanded(bulk.getAttribute("data-profile-history-bulk") === "expand");
    return;
  }
  const toggle = event.target.closest("[data-profile-history-toggle]");
  if (toggle) {
    const scrollContainer = toggle.closest("#view-profile")?.querySelector(".profile-main");
    const scrollTop = scrollContainer?.scrollTop ?? 0;
    const expanded = toggle.getAttribute("aria-expanded") !== "true";
    if (!setProfileHistoryExpanded(toggle, expanded)) return;
    toggle.focus({ preventScroll: true });
    if (scrollContainer) scrollContainer.scrollTop = scrollTop;
    return;
  }

  const tab = event.target.closest("[data-profile-history-detail-tab]");
  if (!tab || !tab.closest(".profile-history-details")) return;
  selectProfileHistoryDetailTab(tab);
  tab.focus({ preventScroll: true });
}

function onProfileHistoryKeydown(event) {
  const statsTablist = event.target.closest(".profile-stat-tabs");
  if (statsTablist && focusTabWithKey(event, statsTablist, "[data-profile-stat-tab]")) return;
  const detailTablist = event.target.closest(".profile-history-detail-tabs");
  if (detailTablist) {
    focusTabWithKey(event, detailTablist, "[data-profile-history-detail-tab]");
    return;
  }
  const row = event.target.closest(".profile-history-toggle");
  if (!row) return;
  // Up/Down walk the round list; Home/End jump to its ends. Past either end the key keeps its normal scroll.
  const toggles = [...event.currentTarget.querySelectorAll(".profile-history-toggle")];
  const at = toggles.indexOf(row);
  const target = { ArrowDown: toggles[at + 1], ArrowUp: toggles[at - 1], Home: toggles[0], End: toggles[toggles.length - 1] }[event.key];
  if (!target) return;
  event.preventDefault();
  target.focus();
}

function onProfileHistoryChange(event) {
  const select = event.target.closest?.("select[data-profile-history-filter]");
  if (select) setProfileHistoryFilter(`${select.getAttribute("data-profile-history-filter")}:${select.value}`);
}

/** Open editor. Pass a profile id to edit, or nothing to create a new one. */
function draftFromSource(source) {
  return {
    designName: profileDesignName(source),
    color: source.color,
    grid: cloneFaceGrid(source.avatarGrid),
    tool: "paint",
    paintColor: source.color,
  };
}

function draftFromAccount(account) {
  const color = account?.color || "#d74438";
  const grid = account?.avatarGrid
    ? cloneFaceGrid(account.avatarGrid)
    : faceGridFromPreset(0, color);
  return { designName: "", color, grid, tool: "paint", paintColor: "#f0d9ac" };
}

// A computer player's page reuses the profile page. Leaving it, or opening the signed-in player's own profile, puts that back.
function clearProfileSubject() {
  state.profileSubject = null;
  $("#view-profile")?.removeAttribute("data-subject");
}

export function showComputerProfile(subject) {
  state.profileSubject = subject;
  const root = $("#view-profile");
  if (root) root.dataset.subject = "computer";
  state.profileTab = "overview";
  host.showView("profile");
  setProfileTab("overview");
}

function openProfileEditor(fromPhase, profileId) {
  clearProfileSubject();
  closeRoomsModal();
  state.homeReturnView = fromPhase === "setup" ? "setup-return" : "home";
  state.editingProfileId = profileId || null;
  const existing = profileId ? getProfileById(profileId) : null;
  state.profileDraft = existing ? draftFromSource(existing) : draftFromAccount(state.account?.account);
  state.profileTab = "designs";
  renderProfileEditor();
  renderAccountPanel();
  renderProfileLibrary();
  host.showView("profile");
  setProfileTab(state.profileTab);
  requestAnimationFrame(() => $("#profile-hero-name")?.focus({ preventScroll: true }));
}

function announceProfileSave(message) {
  const status = $("#profile-save-status");
  if (status) status.textContent = message;
}

function draftProfilePayload(d, asNew) {
  const hasInk = d.grid.some((row) => row.some((c) => c));
  return {
    id: !asNew && state.editingProfileId ? state.editingProfileId : `pf_${Math.random().toString(36).slice(2, 9)}`,
    designName: String(d.designName || "").trim().slice(0, 12).toUpperCase() || "UNTITLED DESIGN",
    color: d.color,
    avatarGrid: hasInk ? d.grid : faceGridFromPreset(0, d.color),
  };
}

function syncSavedDesignToAccount(saved) {
  if (!state.account) return;
  saveFaceToAccount({ color: saved.color, avatarGrid: saved.avatarGrid }).then((result) => {
    if (result.success) {
      renderAccountPanel();
      return;
    }
    if (result.skipped) return;
    const announcer = $("#error-announcer");
    if (announcer) announcer.textContent = result.error;
  });
}
function stayAfterSave(saved) {
  state.editingProfileId = saved.id;
  state.profileDraft = draftFromSource(saved);
  renderProfileEditor();
  renderProfileLibrary();
  setProfileTab("designs");
  announceProfileSave(`Saved "${profileDesignName(saved)}" as a new design.`);
}

function saveProfileDesign({ asNew = false, stay = false } = {}) {
  const d = state.profileDraft;
  if (!d) return null;
  const saved = upsertProfile(draftProfilePayload(d, asNew));
  if (saved === "limit") {
    announceProfileSave(`You can only save up to ${MAX_PROFILES} designs. Delete one to make room.`);
    return saved;
  }
  if (!saved) return null;
  setActiveAppearance(saved.id);
  syncSavedDesignToAccount(saved);
  if (stay) stayAfterSave(saved);
  return saved;
}

function closeProfileEditor(save) {
  if (save) {
    const saved = saveProfileDesign({ asNew: !state.editingProfileId });
    if (saved === "limit" || !saved) return;
  }
  state.profileDraft = null;
  state.editingProfileId = null;
  if (state.homeReturnView === "setup-return") host.showView("game");
  else leaveRoomForHome();
  if (state.homeReturnView === "setup-return") {
    renderSetup();
    renderLobbyRail();
  } else {
    renderHome();
  }
}

function deleteCurrentProfile() {
  if (!state.editingProfileId) { closeProfileEditor(false); return; }
  deleteProfile(state.editingProfileId);
  state.profileDraft = null;
  state.editingProfileId = null;
  if (state.homeReturnView === "setup-return") host.showView("game");
  else leaveRoomForHome();
  if (state.homeReturnView === "setup-return") {
    renderSetup();
    renderLobbyRail();
  } else {
    renderHome();
  }
}

function confirmDeleteProfileDesign(id, onConfirm) {
  const profile = getProfileById(id);
  if (!profile) return;
  openConfirmModal({
    title: "Delete saved design?",
    message: `Delete “${profileDesignName(profile)}”? This cannot be undone.`,
    confirmLabel: "DELETE DESIGN",
    onConfirm,
  });
}

const PROFILE_TAB_KEYS = ["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp", "Home", "End"];

function profileTabHomeIndex(current, key, length) {
  if (key === "Home") return 0;
  if (key === "End") return length - 1;
  const forward = ["ArrowRight", "ArrowDown"].includes(key);
  if (forward) return (current + 1) % length;
  return (current - 1 + length) % length;
}

function onProfileTabsKeydown(e) {
  const tabs = [...document.querySelectorAll("#profile-tabs [data-profile-tab]")];
  const current = tabs.indexOf(e.target.closest("[data-profile-tab]"));
  if (current < 0) return;
  if (!PROFILE_TAB_KEYS.includes(e.key)) return;
  e.preventDefault();
  const next = tabs[profileTabHomeIndex(current, e.key, tabs.length)];
  setProfileTab(next.dataset.profileTab);
  next.focus({ preventScroll: true });
  keepProfileTabVisible(next);
}

function onProfileHeroAccountClick(event) {
  const trigger = event.target.closest?.("#profile-hero-account-btn");
  if (!trigger) return;
  if (state.account?.account) openAccountModal("edit", trigger);
  else openAccountModal("register", trigger);
}

function onPlNewClick() {
  if (state.profiles.length >= MAX_PROFILES) {
    host.notice(`You can only save up to ${MAX_PROFILES} custom designs. Delete one to make room.`, "warning");
    return;
  }
  openProfileEditor("home");
}

function confirmProfileDeleteFromLibrary(id) {
  if (state.editingProfileId === id) deleteCurrentProfile();
  else {
    deleteProfile(id);
    renderProfileLibrary();
    renderProfileSummary();
  }
}

function onProfileListDelete(e, deleteBtn) {
  e.stopPropagation();
  const id = deleteBtn.dataset.profileDelete;
  confirmDeleteProfileDesign(id, () => confirmProfileDeleteFromLibrary(id));
}

function onProfileListEdit(e, editBtn) {
  e.stopPropagation();
  openProfileEditor("home", editBtn.dataset.profileEdit);
}

function onProfileListSelect(tile) {
  const p = getProfileById(tile.dataset.profileSelect);
  if (p) setActiveAppearance(p.id);
}

function onProfileListClick(e) {
  const deleteBtn = e.target.closest("[data-profile-delete]");
  if (deleteBtn) { onProfileListDelete(e, deleteBtn); return; }
  const editBtn = e.target.closest("[data-profile-edit]");
  if (editBtn) { onProfileListEdit(e, editBtn); return; }
  const tile = e.target.closest("[data-profile-select]");
  if (tile) onProfileListSelect(tile);
}

function onProfileDeleteBtnClick() {
  if (!state.editingProfileId) return;
  confirmDeleteProfileDesign(state.editingProfileId, () => deleteCurrentProfile());
}

function onActiveProfileEditClick() {
  const activeId = typeof state.appearance === "string" ? state.appearance : null;
  openProfileEditor("home", activeId);
}

let isPainting = false;

function onFaceMouseDown(e) {
  const cell = e.target.closest(".face-cell");
  if (!cell) return;
  isPainting = true;
  paintFaceCell(Number(cell.dataset.x), Number(cell.dataset.y));
}

function onFaceMouseOver(e) {
  if (!isPainting) return;
  const cell = e.target.closest(".face-cell");
  if (!cell) return;
  paintFaceCell(Number(cell.dataset.x), Number(cell.dataset.y));
}

function onFaceCellClick(e) {
  const cell = e.target.closest(".face-cell");
  if (!cell) return;
  paintFaceCell(Number(cell.dataset.x), Number(cell.dataset.y));
}

function onFaceCellKeydown(e) {
  const cell = e.target.closest(".face-cell");
  if (!cell) return;
  const step = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[e.key];
  if (step) {
    e.preventDefault();
    const canvas = cell.closest("#face-canvas") || cell.parentElement;
    const cells = [...canvas.querySelectorAll(".face-cell")];
    const cols = Math.max(...cells.map(c => Number(c.dataset.x))) + 1;
    const rows = Math.max(...cells.map(c => Number(c.dataset.y))) + 1;
    const x = Math.min(cols - 1, Math.max(0, Number(cell.dataset.x) + step[0]));
    const y = Math.min(rows - 1, Math.max(0, Number(cell.dataset.y) + step[1]));
    const next = canvas.querySelector(`.face-cell[data-x="${x}"][data-y="${y}"]`);
    if (next) {
      setFaceFocus(x, y);
      cells.forEach(c => { c.tabIndex = -1; });
      next.tabIndex = 0;
      next.focus();
    }
    return;
  }
  if (e.key !== "Enter" && e.key !== " ") return;
  e.preventDefault();
  paintFaceCell(Number(cell.dataset.x), Number(cell.dataset.y));
}

function onFacePointerDown(e) {
  const cell = e.target.closest(".face-cell");
  if (!cell) return;
  isPainting = true;
  cell.setPointerCapture?.(e.pointerId);
  paintFaceCell(Number(cell.dataset.x), Number(cell.dataset.y));
}

function onFacePointerMove(e) {
  if (!isPainting) return;
  const pointerTarget = typeof document.elementFromPoint === "function" ? document.elementFromPoint(e.clientX, e.clientY) : null;
  const cell = pointerTarget?.closest(".face-cell") || e.target.closest(".face-cell");
  if (!cell) return;
  paintFaceCell(Number(cell.dataset.x), Number(cell.dataset.y));
}

export function bindProfileUi() {
  $("#profile-statistics-content")?.addEventListener("click", onProfileStatsClick);
  $("#profile-statistics-content")?.addEventListener("keydown", onProfileHistoryKeydown);
  $("#profile-history-content")?.addEventListener("click", onProfileHistoryClick);
  $("#profile-history-content")?.addEventListener("keydown", onProfileHistoryKeydown);
  $("#profile-history-content")?.addEventListener("change", onProfileHistoryChange);
  // profile editor: entry points
  document.querySelectorAll("[data-global-profile-trigger]").forEach((button) => {
    button.addEventListener("click", onActiveProfileEditClick);
  });
  $("#profile-main > .profile-hero")?.addEventListener("click", onProfileHeroAccountClick);
  $("#profile-overview-edit-btn")?.addEventListener("click", () => {
    setProfileTab("designs");
    $("#profile-name")?.focus({ preventScroll: true });
  });
  $("#profile-tabs")?.addEventListener("click", (e) => {
    const button = e.target.closest("[data-profile-tab]");
    if (button) setProfileTab(button.dataset.profileTab);
  });
  $("#profile-tabs")?.addEventListener("keydown", onProfileTabsKeydown);
  $("#chair-edit-btn")?.addEventListener("click", onActiveProfileEditClick);
  $("#profile-library-new-btn")?.addEventListener("click", onPlNewClick);
  $("#achievements-filters")?.addEventListener("click", (e) => {
    const toggle = e.target.closest("[data-achievement-filter-toggle]");
    if (toggle) {
      const panel = $("#profile-panel-achievements .achievements-panel");
      const expanded = panel?.classList.toggle("is-filters-open") === true;
      toggle.setAttribute("aria-expanded", String(expanded));
      return;
    }
    const button = e.target.closest("[data-achievement-filter]");
    if (button) setAchievementFilter(button.dataset.achievementFilter);
  });
  $("#achievement-date-filter")?.addEventListener("change", (e) => setAchievementDateFilter(e.target.value));
  $("#achievement-rarity-filter")?.addEventListener("change", (e) => setAchievementRarityFilter(e.target.value));
  $("#achievements-grid")?.addEventListener("click", (e) => {
    const card = e.target.closest("[data-achievement-id]");
    if (card) openAchievementModal(card.dataset.achievementId, card);
  });
  $("#achievement-scrim")?.addEventListener("click", closeAchievementModal);
  $("#profile-library-save-btn")?.addEventListener("click", () => {
    saveProfileDesign({ asNew: !state.editingProfileId, stay: true });
  });
  $("#profile-library-list")?.addEventListener("click", onProfileListClick);
  $("#account-register-btn")?.addEventListener("click", (event) => openAccountModal("register", event.currentTarget));
  $("#account-login-btn")?.addEventListener("click", (event) => openAccountModal("login", event.currentTarget));
  $("#account-edit-btn")?.addEventListener("click", (event) => openAccountModal("edit", event.currentTarget));
  $("#account-logout-btn")?.addEventListener("click", logoutAccount);
  $("#account-scrim")?.addEventListener("click", closeAccountModal);

  // profile editor: delete
  $("#profile-delete-btn")?.addEventListener("click", onProfileDeleteBtnClick);

  // profile editor: identity
  $("#profile-name")?.addEventListener("input", (e) => {
    state.profileDraft.designName = e.target.value.toUpperCase().slice(0, 12);
    updateProfilePreview();
  });
  $("#profile-swatches")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-color]");
    if (!btn) return;
    state.profileDraft.color = btn.dataset.color;
    renderProfileEditor();
  });
  $("#profile-color-picker")?.addEventListener("input", (e) => {
    state.profileDraft.color = e.target.value;
    renderProfileEditor();
  });

  // profile editor: face canvas painting (click + drag)
  const faceCanvasEl = $("#face-canvas");
  faceCanvasEl?.addEventListener("mousedown", onFaceMouseDown);
  faceCanvasEl?.addEventListener("mouseover", onFaceMouseOver);
  faceCanvasEl?.addEventListener("click", onFaceCellClick);
  faceCanvasEl?.addEventListener("keydown", onFaceCellKeydown);
  faceCanvasEl?.addEventListener("pointerdown", onFacePointerDown);
  faceCanvasEl?.addEventListener("pointermove", onFacePointerMove);
  window.addEventListener("mouseup", () => { isPainting = false; });
  window.addEventListener("pointerup", () => { isPainting = false; });
  faceCanvasEl?.addEventListener("dragstart", (e) => e.preventDefault());

  // profile editor: ink palette + tools
  $("#face-palette")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-ink]");
    if (!btn) return;
    state.profileDraft.tool = "paint";
    state.profileDraft.paintColor = btn.dataset.ink;
    renderProfileEditor();
  });
  $("#face-color-picker")?.addEventListener("input", (e) => {
    state.profileDraft.tool = "paint";
    state.profileDraft.paintColor = e.target.value;
    renderProfileEditor();
  });
  $("#face-tool-paint")?.addEventListener("click", () => {
    state.profileDraft.tool = "paint";
    renderProfileEditor();
  });
  $("#face-tool-erase")?.addEventListener("click", () => {
    state.profileDraft.tool = "erase";
    renderProfileEditor();
  });
  $("#face-clear-btn")?.addEventListener("click", () => {
    state.profileDraft.grid = emptyFaceGrid();
    renderProfileEditor();
  });
  $("#face-default-btn")?.addEventListener("click", () => {
    state.profileDraft.grid = faceGridFromPreset(0, state.profileDraft.color);
    renderProfileEditor();
  });

  // profile editor: save / cancel / back
  $("#profile-cancel-btn")?.addEventListener("click", () => closeProfileEditor(false));
  $("#profile-back-btn")?.addEventListener("click", () => closeProfileEditor(false));
}

export { openProfileEditor, closeProfileEditor };

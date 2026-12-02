// PROFILE SURFACES: identity display, profile summary, statistics deck, history rows, library
// tiles, face editor canvas renderers and the guest-alias field. Socket-backed saves and view
// switching stay in the entry module. The achievements renderer is a host callback.
import { $, esc } from "./clientDom.js";
import { state, getProfileById, getAppearanceMeta } from "./clientState.js";
import { spriteFromGrid, avatarHTML, avatarFaceView } from "./clientSprites.js";
import { hasClientRenderer, renderClientSlot } from "./clientRenderer.js";
import { CONNECTION_COPY } from "./clientTopNavRender.js";
import { MAX_PROFILES, profileDesignName } from "./clientSanitize.js";
import { renderAccountRights } from "./clientAccountRights.js";

import { renderProfileStatistics, renderProfileHistory } from "./clientProfileHistory.js";
export { historyNetWorthChartSpec } from "./clientProfileHistoryDetails.js";
export { formatStatDate, profileHistoryToggleAccessibleName, profileHistoryRowHTML, setProfileHistoryExpanded, selectProfileHistoryDetailTab, profileHistorySummary, filterProfileHistory, profileHistoryCountLabel, historyPanelHTML, setProfileHistoryFilter, setAllProfileHistoryRowsExpanded, profileStatisticsHTML, renderProfileStatistics, renderProfileHistory } from "./clientProfileHistory.js";

const PROFILE_SWATCHES = ["#d74438", "#286ea1", "#d9a62f", "#35a653", "#a04e6f", "#3e7d7b", "#7b5029", "#cfa75f"];
const FACE_PALETTE = ["#f0d9ac", "#e8d3ab", "#cfa75f", "#c88f2e", "#9b783d", "#5c5033", "#01070a", "#ffffff", "#d74438", "#35a653", "#286ea1", "#d9a62f"];

function noop() {}
function noopNull() { return null; }

let host = { renderAchievements: noop, loadSavedGame: noopNull, renderHomeSignals: noop };

export function configureProfileRender(hooks) {
  host = { ...host, ...hooks };
}

export function setText(sel, value) {
  const el = $(sel);
  if (el) el.textContent = value;
}

function setHTML(sel, value) {
  const el = $(sel);
  if (el) el.innerHTML = value;
}

function replaceText(sel, value) {
  $(sel)?.replaceChildren(document.createTextNode(value));
}

function accountRate(stats = {}) {
  const games = Number(stats.gamesPlayed) || 0;
  return games ? `${Math.round(((Number(stats.wins) || 0) / games) * 100)}%` : "0%";
}

function sourceName(account) {
  if (account?.displayName) return account.displayName;
  return state.alias || "PLAYER";
}

export function selectedProfile() {
  if (typeof state.appearance !== "string") return null;
  return getProfileById(state.appearance) || null;
}

function sourceColor(draft, profile, account, activeMeta) {
  if (draft?.color) return draft.color;
  if (profile?.color) return profile.color;
  if (account?.color) return account.color;
  if (activeMeta.color) return activeMeta.color;
  return "#d74438";
}

function sourceGrid(draft, profile, account) {
  if (draft?.grid) return draft.grid;
  if (profile?.avatarGrid) return profile.avatarGrid;
  return account?.avatarGrid || null;
}

function profileDisplaySource() {
  const subject = state.profileSubject;
  if (subject) return { account: null, profile: null, subject, name: subject.name, color: "#286ea1", grid: null, designName: null };
  const account = state.account?.account || null;
  const draft = state.profileDraft || null;
  const profile = draft || selectedProfile();
  const activeMeta = getAppearanceMeta(state.appearance);
  const name = sourceName(account);
  const color = sourceColor(draft, profile, account, activeMeta);
  const grid = sourceGrid(draft, profile, account);
  const designName = profile ? profileDesignName(profile) : activeMeta.label;
  return { account, profile, name, color, grid, designName };
}

function heroAvatarMarkup(grid, color, size) {
  if (grid) return spriteFromGrid(grid, size);
  return avatarHTML({ color }, size, 0);
}

function profileStatCells(account) {
  const accountStats = account?.stats || {};
  return {
    games: String(Number(accountStats.gamesPlayed) || 0),
    wins: String(Number(accountStats.wins) || 0),
    rate: accountRate(accountStats),
    bankruptcies: String(Number(accountStats.bankruptcies) || 0),
    joined: joinedLabel(account),
  };
}

function joinedLabel(account) {
  if (!account?.createdAt) return "GUEST";
  const opts = { month: "short", year: "numeric" };
  return new Date(account.createdAt).toLocaleDateString(undefined, opts).toUpperCase();
}

function heroLabelBits(source, previousAction) {
  if (source.subject) {
    const { difficulty, gamesPlayed, wins } = source.subject;
    return {
      isAccount: false, action: previousAction,
      handle: `COMPUTER · ${String(difficulty || "table").toUpperCase()}`,
      stateLabel: "COMPUTER PLAYER · RECORD KEPT APART FROM ACCOUNTS",
      stats: { games: String(gamesPlayed), wins: String(wins), rate: accountRate({ gamesPlayed, wins }), bankruptcies: "-", joined: "COMPUTER" },
    };
  }
  const account = source.account;
  const design = source.designName ? String(source.designName).toUpperCase() : "";
  const base = account ? `@${account.username}` : "GUEST MODE";
  return {
    isAccount: Boolean(account), action: account ? "EDIT ACCOUNT" : "CREATE ACCOUNT",
    handle: design ? `${base} · ${design}` : base,
    stateLabel: account ? "ACCOUNT PLAYER · STATS SYNCED AFTER COMPLETED ROUNDS" : "LOCAL PLAYER · READY FOR THE NEXT TABLE",
    stats: profileStatCells(account),
  };
}

function renderProfileHero(source, displayName) {
  const { grid, color } = source;
  const heroActionLabel = $("#profile-hero-account-btn")?.querySelector(".t-label");
  const bits = heroLabelBits(source, heroActionLabel?.textContent || "ACCOUNT");
  const root = $("#profile-main > .profile-hero");
  setHTML("#profile-overview-avatar", heroAvatarMarkup(grid, color, 5));
  replaceText("#profile-overview-name", displayName);
  if (root && hasClientRenderer("profileHeader")) {
    renderClientSlot("profileHeader", root, { ...bits, name: displayName, face: avatarFaceView({ avatarGrid: grid, color }, 6, 0) });
    return;
  }
  setHTML("#profile-hero-avatar", heroAvatarMarkup(grid, color, 6));
  replaceText("#profile-hero-name", displayName);
  setText("#profile-hero-handle", bits.handle);
  const stateLabel = $("#profile-hero-state");
  if (stateLabel) {
    stateLabel.textContent = bits.stateLabel;
    stateLabel.classList.toggle("is-account", bits.isAccount);
  }
  if (heroActionLabel && !source.subject) heroActionLabel.textContent = bits.action;
  for (const [id, value] of Object.entries(bits.stats)) {
    if (id === "joined") setText("#profile-stat-joined", value);
    else replaceText(`#profile-stat-${id}`, value);
  }
}

function overviewStatusText() {
  if (state.connectionStatus === "online") return "READY";
  return (CONNECTION_COPY[state.connectionStatus] || "OFFLINE").toUpperCase();
}

function renderProfileOverview(source) {
  const account = source.account;
  if (source.subject) {
    const grid = $("#view-profile .profile-overview-grid");
    if (grid && !grid.querySelector(".computer-profile-note")) {
      grid.insertAdjacentHTML("beforeend", `<p class="t-body ink-2 computer-profile-note">A computer player. Its games, wins and unlocks are kept apart from accounts, friends and rankings.</p>`);
    }
    return;
  }
  $("#view-profile .computer-profile-note")?.remove();
  replaceText("#profile-overview-mode", account ? `@${account.username}` : "GUEST MODE");
  setText("#profile-overview-status", overviewStatusText());
  setText("#profile-overview-sync", account ? "ACCOUNT SYNC" : "LOCAL ONLY");
}

function renderProfileToggles() {
  setText("#profile-sound-state", state.sound ? "SOUND ON" : "SOUND OFF");
  setText("#profile-music-state", state.music ? "MUSIC ON" : "MUSIC OFF");
}

export function renderProfileSummary() {
  const source = profileDisplaySource();
  const safeName = String(source.name || "PLAYER").trim() || "PLAYER";
  const displayName = safeName.toUpperCase();
  renderProfileHero(source, displayName);
  renderProfileOverview(source);
  renderProfileToggles();
  renderProfileStatistics();
  renderProfileHistory();
  host.renderAchievements();
}

function accountAvatarMarkup(visual) {
  if (visual.grid) return spriteFromGrid(visual.grid, 4);
  return avatarHTML({ color: visual.color }, 4, 0);
}

function renderSignedAccountPanel(account) {
  const visual = profileDisplaySource();
  setHTML("#account-avatar", accountAvatarMarkup(visual));
  replaceText("#account-display-name", account.displayName);
  replaceText("#account-username", `@${account.username}`);
  replaceText("#account-games", String(account.stats?.gamesPlayed || 0));
  replaceText("#account-wins", String(account.stats?.wins || 0));
  replaceText("#account-rate", accountRate(account.stats));
  const pending = account.accountDeactivated === true;
  const editButton = $("#account-edit-btn");
  if (editButton) {
    editButton.disabled = pending;
    editButton.setAttribute("aria-disabled", String(pending));
  }
  const badge = $("#account-panel-badge");
  if (badge) badge.textContent = pending ? "DELETION PENDING" : "ACCOUNT ACTIVE";
  renderAccountRights(account);
}

function syncAccountPanelVisibility(signedIn) {
  $("#account-guest-state")?.classList.toggle("is-hidden", signedIn);
  $("#account-signed-state")?.classList.toggle("is-hidden", !signedIn);
  setText("#account-panel-title", signedIn ? `@${state.account.account.username}` : "Guest mode");
}

function accountPendingDeletion(signedIn) {
  return signedIn && state.account.account.accountDeactivated === true;
}

function applyPendingDeletionLock() {
  const profileRoot = $("#view-profile");
  state.profileTab = "account";
  if (profileRoot) profileRoot.dataset.profileTab = "account";
  document.querySelectorAll("#profile-tabs [data-profile-tab]").forEach((button) => {
    const active = button.dataset.profileTab === "account";
    button.disabled = !active;
    button.setAttribute("aria-disabled", String(!active));
    button.setAttribute("aria-selected", String(active));
  });
  document.querySelectorAll("#view-profile .profile-tab-panel").forEach((panel) => panel.classList.toggle("is-hidden", panel.id !== "profile-panel-account"));
}

function clearPendingDeletionLock() {
  document.querySelectorAll("#profile-tabs [data-profile-tab]").forEach((button) => {
    button.disabled = false;
    button.removeAttribute("aria-disabled");
  });
}

export function renderAccountPanel() {
  const signedIn = Boolean(state.account?.account);
  syncAccountPanelVisibility(signedIn);
  const pending = accountPendingDeletion(signedIn);
  setText("#account-panel-badge", signedIn ? (pending ? "DELETION PENDING" : "ACCOUNT ACTIVE") : "LOCAL ONLY");
  if (pending) applyPendingDeletionLock();
  else clearPendingDeletionLock();
  renderProfileSummary();
  if (!signedIn) return;
  renderSignedAccountPanel(state.account.account);
}

function configureDesignButtons(atCap) {
  const newBtn = $("#profile-library-new-btn");
  if (newBtn) {
    newBtn.disabled = atCap;
    newBtn.querySelector(".t-label").textContent = atCap ? `MAX ${MAX_PROFILES} DESIGNS` : "+ NEW DESIGN";
  }
  const saveBtn = $("#profile-library-save-btn");
  if (saveBtn) {
    saveBtn.disabled = !state.profileDraft || atCap;
    saveBtn.querySelector(".cta-text").textContent = atCap ? `MAX ${MAX_PROFILES} DESIGNS` : "SAVE DESIGN";
  }
}

function emptyLibraryMessage() {
  return `<p class="profile-library-empty">No custom designs yet. Press <strong style="color:var(--gold-300)">+ NEW DESIGN</strong> to draw your first player.</p>`;
}

function draftCard() {
  const draft = state.profileDraft;
  if (!draft || state.editingProfileId) return null;
  return { id: "draft", designName: draft.designName || "UNTITLED DESIGN", color: draft.color, avatarGrid: draft.grid, isDraft: true };
}

function cardForProfile(profile, i, draft) {
  if (!draft || state.editingProfileId !== profile.id) {
    return { ...profile, designName: profileDesignName(profile), isEditing: false, seed: i };
  }
  return {
    ...profile,
    designName: draft.designName || "UNTITLED DESIGN",
    color: draft.color,
    avatarGrid: draft.grid,
    isEditing: true,
    seed: i,
  };
}

function tileClasses(p, selected) {
  const cls = ["profile-library-tile"];
  if (selected) cls.push("is-active");
  if (p.isDraft) cls.push("is-draft");
  if (p.isEditing) cls.push("is-editing");
  return cls.join(" ");
}

function tileStateLabel(selected, editing) {
  if (editing) return `<span class="t-micro ink-3">EDITING · LIVE PREVIEW</span>`;
  if (selected) return `<span class="t-micro ink-3">ACTIVE DESIGN</span>`;
  return `<span class="t-micro ink-3">TAP TO SELECT</span>`;
}

function tileSelectHTML(p, i, selected) {
  const entity = { color: p.color, avatarGrid: p.avatarGrid };
  const name = `<span class="profile-library-name-row"><span class="profile-library-name-chip" style="background:${p.color}" aria-hidden="true"></span><span class="t-label profile-library-tile-name">${esc(p.designName)}</span></span>`;
  const av = `<span class="profile-library-tile-avatar">${avatarHTML(entity, 3, i)}</span>`;
  if (p.isDraft) {
    return `<div class="profile-library-tile-select profile-library-tile-draft" aria-label="Unsaved design preview">${av}<span class="profile-library-tile-info">${name}<span class="t-micro g400">UNSAVED DRAFT · LIVE PREVIEW</span></span></div>`;
  }
  const status = tileStateLabel(selected, Boolean(p.isEditing));
  return `<button class="profile-library-tile-select" type="button" data-profile-select="${esc(p.id)}" aria-pressed="${selected}">${av}<span class="profile-library-tile-info">${name}${status}</span></button>`;
}

function tileActionsHTML(p) {
  if (p.isDraft) {
    return `<div class="profile-library-tile-actions"><span class="t-micro g400 profile-library-draft-badge">DRAFT</span></div>`;
  }
  return `<div class="profile-library-tile-actions"><button class="btn-dark" type="button" data-profile-edit="${esc(p.id)}"><span class="t-label">EDIT</span></button><button class="btn-dark profile-library-delete" type="button" data-profile-delete="${esc(p.id)}"><span class="t-label">DELETE</span></button></div>`;
}

function libraryTileHTML(p, i, activeId) {
  const selected = !p.isDraft && p.id === activeId;
  return `<div class="${tileClasses(p, selected)}">
      ${tileSelectHTML(p, i, selected)}
      ${tileActionsHTML(p)}
    </div>`;
}

export function renderProfileLibrary() {
  const atCap = state.profiles.length >= MAX_PROFILES;
  configureDesignButtons(atCap);
  const list = $("#profile-library-list");
  if (!list) return;
  if (!state.profiles.length) {
    if (!state.profileDraft) {
      list.innerHTML = emptyLibraryMessage();
      return;
    }
  }
  const activeId = typeof state.appearance === "string" ? state.appearance : null;
  const draft = state.profileDraft;
  const cards = state.profiles.map((profile, i) => cardForProfile(profile, i, draft));
  const draftEntry = draftCard();
  if (draftEntry) cards.unshift(draftEntry);
  list.innerHTML = cards.map((p, i) => libraryTileHTML(p, i, activeId)).join("");
}

function homeColor(saved, account, preset) {
  if (saved?.color) return saved.color;
  if (account?.color) return account.color;
  if (preset.color) return preset.color;
  return "#d74438";
}

function homeAvatarHTML(source, color, size) {
  if (source?.avatarGrid) return spriteFromGrid(source.avatarGrid, size);
  return avatarHTML({ color }, size, 0);
}

export function applyProfileToHomeUI() {
  const saved = selectedProfile();
  const account = state.account?.account || null;
  const name = sourceName(account);
  const color = homeColor(saved, account, getAppearanceMeta(state.appearance));
  const avatarSource = saved || account;

  document.querySelectorAll("[data-global-you-name]").forEach((nameNode) => {
    nameNode.textContent = name;
  });
  document.querySelectorAll("[data-global-you-avatar]").forEach((avatarNode) => {
    avatarNode.innerHTML = homeAvatarHTML(avatarSource, color, 3);
  });

  setText("#chair-name", `that's you, ${name}`);
  setHTML("#chair-avatar", homeAvatarHTML(avatarSource, color, 4));

  const resumeBtn = $("#resume-btn");
  if (resumeBtn) resumeBtn.classList.toggle("is-hidden", !host.loadSavedGame());
  renderGuestAliasField();
  host.renderHomeSignals();
}

function syncAliasInput(input, signedIn) {
  if (!input) return;
  if (signedIn) return;
  if (input.value === state.alias) return;
  input.value = state.alias;
}

export function renderGuestAliasField(errorText = "") {
  const signedIn = Boolean(state.account?.account);
  $("#home-alias-form")?.classList.toggle("is-hidden", signedIn);
  const aliasInput = $("#home-alias");
  syncAliasInput(aliasInput, signedIn);
  setText("#home-alias-error", errorText);
  if (aliasInput) {
    if (errorText) aliasInput.setAttribute("aria-describedby", "home-alias-error");
    else aliasInput.removeAttribute("aria-describedby");
  }
}

export function requireGuestAlias() {
  if (state.account?.account) return true;
  const alias = String(state.alias || "").trim();
  if (alias) return true;
  renderGuestAliasField("CREATE AN ALIAS BEFORE JOINING A TABLE.");
  $("#home-alias")?.focus({ preventScroll: true });
  return false;
}

function swatchHTML({ color: c, active }) {
  return `<button type="button" class="profile-swatch${active ? " is-active" : ""}" style="background:${c}" data-color="${c}" title="${c}" aria-label="Player color ${c}" aria-pressed="${active}"></button>`;
}

function faceSwatchHTML({ color: c, active }) {
  return `<button type="button" class="face-swatch${active ? " is-active" : ""}" style="background:${c}" data-ink="${c}" title="${c}" aria-label="Paint color ${c}" aria-pressed="${active}"></button>`;
}

// The delegated controller intentionally replaces existing swatch buttons on
// a full editor redraw. Keep that focus behavior identical in the parity path.
let paletteRedraw = 0;
function renderProfilePalette(kind, selected, redraw) {
  const token = kind === "token";
  const target = $(token ? "#profile-swatches" : "#face-palette");
  if (!target) return;
  const colors = (token ? PROFILE_SWATCHES : FACE_PALETTE)
    .map(color => ({ color, active: color.toLowerCase() === selected?.toLowerCase() }));
  if (!renderClientSlot("profileSwatches", target, { kind, colors, redraw })) {
    target.innerHTML = colors.map(token ? swatchHTML : faceSwatchHTML).join("");
  }
}

// One tab stop for the whole face grid (roving focus): the cell last focused, moved with the arrow keys.
let faceFocus = { x: 0, y: 0 };
export function setFaceFocus(x, y) { faceFocus = { x, y }; }

function faceCellHTML(c, x, y) {
  const style = c ? `background-color:${c};background-image:none` : "";
  const tab = x === faceFocus.x && y === faceFocus.y ? 0 : -1;
  return `<button type="button" class="face-cell" tabindex="${tab}" data-x="${x}" data-y="${y}" style="${style}" aria-label="Paint pixel row ${y + 1} column ${x + 1}"></button>`;
}

export function renderProfileEditor() {
  const d = state.profileDraft;
  if (!d) return;
  const deleteBtn = $("#profile-delete-btn");
  if (deleteBtn) deleteBtn.classList.toggle("is-hidden", !state.editingProfileId);
  const saveLabel = $("#profile-library-save-btn")?.querySelector(".cta-text");
  if (saveLabel) saveLabel.textContent = state.editingProfileId ? "Save Changes" : "Save Design";
  const redraw = ++paletteRedraw;
  renderProfilePalette("token", d.color, redraw);
  $("#profile-color-picker").value = d.color;
  $("#profile-name").value = d.designName;

  renderProfilePalette("ink", d.tool === "paint" ? d.paintColor : null, redraw);
  $("#face-color-picker").value = d.paintColor;
  $("#face-tool-paint").classList.toggle("is-active", d.tool === "paint");
  $("#face-tool-erase").classList.toggle("is-active", d.tool === "erase");

  const canvas = $("#face-canvas");
  canvas.innerHTML = d.grid
    .map((row, y) => row.map((c, x) => faceCellHTML(c, x, y)).join(""))
    .join("");

  updateProfilePreview();
  renderProfileSummary();
}

export function updateProfilePreview() {
  const d = state.profileDraft;
  if (!d) return;
  const av = $("#profile-preview-av");
  const target = av?.closest(".profile-preview-row");
  const name = (d.designName || "UNTITLED DESIGN").toUpperCase();
  if (target && hasClientRenderer("profileAppearance")) {
    renderClientSlot("profileAppearance", target, {
      face: avatarFaceView({ avatarGrid: d.grid }, 6), name, color: d.color,
    });
  } else {
    if (av) av.innerHTML = spriteFromGrid(d.grid, 6);
    setText("#profile-preview-name", name);
    const chipEl = $("#profile-preview-chip");
    if (chipEl) chipEl.style.background = d.color;
  }
  renderProfileLibrary();
  renderProfileSummary();
}

export function paintFaceCell(x, y) {
  const d = state.profileDraft;
  if (!d) return;
  const color = d.tool === "erase" ? null : d.paintColor;
  if (d.grid[y][x] === color) return;
  d.grid[y][x] = color;
  const cell = $(`#face-canvas .face-cell[data-x="${x}"][data-y="${y}"]`);
  if (cell) {
    cell.style.backgroundColor = color || "";
    cell.style.backgroundImage = color ? "none" : "";
  }
  updateProfilePreview();
}

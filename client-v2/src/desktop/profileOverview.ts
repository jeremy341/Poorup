// Identity, Overview, Account and the shared home display. The overview keeps
// the existing static controls, while the React hero receives only display data.
import { connectionView } from "./topNav.js";
import type { AppearanceChoice, PixelFace } from "./lobbySetup.js";
import type { ComputerProfileSubject } from "./computerProfile.js";
import type { ProfileTab } from "./profileEditor.js";
import type { DesignDraft, SavedDesign } from "./profileDesigns.js";

type FaceGrid = PixelFace["grid"];
type Counts = { readonly gamesPlayed?: number | string | null; readonly wins?: number | string | null; readonly bankruptcies?: number | string | null };
interface DisplayAccount {
  readonly displayName: string;
  readonly username: string;
  readonly color?: string | null;
  readonly avatarGrid?: FaceGrid | null;
  readonly createdAt?: string | number | null;
  readonly stats?: Counts;
  readonly accountDeactivated?: boolean;
}
interface AppearanceMeta {
  readonly color: string;
  readonly label: string;
}
interface ProfileHeroBits {
  readonly handle: string;
  readonly stateLabel: string;
  readonly isAccount: boolean;
  readonly action: string;
  readonly stats: { readonly games: string; readonly wins: string; readonly rate: string; readonly bankruptcies: string; readonly joined: string };
}
export interface ProfileHeaderModel extends ProfileHeroBits {
  readonly face: PixelFace;
  readonly name: string;
}

interface ProfileOverviewState {
  readonly account?: { readonly account?: DisplayAccount | null } | null;
  readonly alias: string;
  readonly appearance: AppearanceChoice;
  readonly profileSubject?: ComputerProfileSubject | null;
  readonly profileDraft?: DesignDraft | null;
  readonly sound: boolean;
  readonly music: boolean;
  readonly connectionStatus?: string;
  profileTab: ProfileTab;
}

interface ProfileOverviewHost {
  readonly state: ProfileOverviewState;
  getDocument(): Document;
  getProfileById(id: string): SavedDesign | null;
  getAppearanceMeta(choice: AppearanceChoice): AppearanceMeta;
  profileDesignName(profile: Pick<SavedDesign, "designName" | "name">): string;
  spriteFromGrid(grid: FaceGrid, size: number): string;
  avatarHTML(entity: { color: string }, size: number, seed: number): string;
  avatarFaceView(entity: { color: string; avatarGrid: FaceGrid | null }, size: number, seed: number): PixelFace;
  hasClientRenderer(slot: "profileHeader"): boolean;
  renderClientSlot(slot: "profileHeader", root: HTMLElement, model: ProfileHeaderModel): boolean;
  renderProfileStatistics(): void;
  renderProfileHistory(): void;
  renderAchievements(): void;
  renderAccountRights(account: DisplayAccount): void;
  loadSavedGame(): unknown;
  renderHomeSignals(): void;
}

type DisplaySource = { readonly name: string; readonly color: string; readonly grid: FaceGrid | null } & (
  | { readonly subject: ComputerProfileSubject; readonly account: null; readonly designName: null }
  | { readonly subject: null; readonly account: DisplayAccount | null; readonly designName: string }
);

const COMPUTER_NOTE = '<p class="t-body ink-2 computer-profile-note">A computer player. Its games, wins and unlocks are kept apart from accounts, friends and rankings.</p>';
const DEFAULT_COLOR = "#d74438";

function profileAppearanceColor(design: { readonly color?: string | null } | null, account: DisplayAccount | null, meta: AppearanceMeta) {
  return design?.color || account?.color || meta.color || DEFAULT_COLOR;
}

function profileOverviewGrid(draft: DesignDraft | null, saved: SavedDesign | null, account: DisplayAccount | null) {
  return draft?.grid || saved?.avatarGrid || account?.avatarGrid || null;
}

function accountRate(stats: Counts = {}) {
  const games = Number(stats.gamesPlayed) || 0;
  return games ? `${Math.round(((Number(stats.wins) || 0) / games) * 100)}%` : "0%";
}

function profileStatCells(account: DisplayAccount | null): ProfileHeroBits["stats"] {
  const stats = account?.stats || {};
  const joined = account?.createdAt
    ? new Date(account.createdAt).toLocaleDateString(undefined, { month: "short", year: "numeric" }).toUpperCase()
    : "GUEST";
  return {
    games: String(Number(stats.gamesPlayed) || 0),
    wins: String(Number(stats.wins) || 0),
    rate: accountRate(stats),
    bankruptcies: String(Number(stats.bankruptcies) || 0),
    joined,
  };
}

function heroLabelBits(source: DisplaySource, previousAction: string): ProfileHeroBits {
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

export function createProfileOverview(host: ProfileOverviewHost) {
  const { state, getAppearanceMeta, profileDesignName, avatarHTML, avatarFaceView, spriteFromGrid } = host;
  const $ = <T extends HTMLElement = HTMLElement>(selector: string) => host.getDocument().querySelector<T>(selector);

  function setText(selector: string, value: string) {
    const el = $(selector);
    if (el) el.textContent = value;
  }

  function setHTML(selector: string, value: string) {
    const el = $(selector);
    if (el) el.innerHTML = value;
  }

  function replaceText(selector: string, value: string) {
    $(selector)?.replaceChildren(host.getDocument().createTextNode(value));
  }

  function sourceName(account: DisplayAccount | null) {
    return account?.displayName || state.alias || "PLAYER";
  }

  function selectedProfile() {
    return typeof state.appearance === "string" ? host.getProfileById(state.appearance) || null : null;
  }

  function selectOverviewDesign() {
    const draft = state.profileDraft || null;
    // A draft owns the overview, including when its grid is missing. In that
    // case use the account fallback rather than looking up the saved design.
    const saved = draft ? null : selectedProfile();
    return { draft, saved, meta: getAppearanceMeta(state.appearance) };
  }

  function profileDisplaySource(): DisplaySource {
    const subject = state.profileSubject;
    if (subject) return { account: null, subject, name: subject.name, color: "#286ea1", grid: null, designName: null };
    const account = state.account?.account || null;
    const { draft, saved, meta } = selectOverviewDesign();
    const design = draft || saved;
    const color = profileAppearanceColor(design, account, meta);
    const grid = profileOverviewGrid(draft, saved, account);
    return { account, subject: null, name: sourceName(account), color, grid, designName: design ? profileDesignName(design) : meta.label };
  }

  function avatarMarkup({ grid, color, size }: { readonly grid: FaceGrid | null | undefined; readonly color: string; readonly size: number }) {
    return grid ? spriteFromGrid(grid, size) : avatarHTML({ color }, size, 0);
  }

  function renderProfileHero(source: DisplaySource, displayName: string) {
    const { grid, color } = source;
    const heroActionLabel = $("#profile-hero-account-btn")?.querySelector(".t-label");
    const bits = heroLabelBits(source, heroActionLabel?.textContent || "ACCOUNT");
    const root = $("#profile-main > .profile-hero");
    setHTML("#profile-overview-avatar", avatarMarkup({ grid, color, size: 5 }));
    replaceText("#profile-overview-name", displayName);
    if (root && host.hasClientRenderer("profileHeader")) {
      host.renderClientSlot("profileHeader", root, { ...bits, name: displayName, face: avatarFaceView({ avatarGrid: grid, color }, 6, 0) });
      return;
    }
    setHTML("#profile-hero-avatar", avatarMarkup({ grid, color, size: 6 }));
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

  function renderProfileOverview(source: DisplaySource) {
    if (source.subject) {
      const grid = $("#view-profile .profile-overview-grid");
      if (grid && !grid.querySelector(".computer-profile-note")) grid.insertAdjacentHTML("beforeend", COMPUTER_NOTE);
      return;
    }
    const { account } = source;
    $("#view-profile .computer-profile-note")?.remove();
    replaceText("#profile-overview-mode", account ? `@${account.username}` : "GUEST MODE");
    setText("#profile-overview-status", state.connectionStatus === "online" ? "READY" : connectionView(state.connectionStatus).copy.toUpperCase());
    setText("#profile-overview-sync", account ? "ACCOUNT SYNC" : "LOCAL ONLY");
  }

  function renderProfileSummary() {
    const source = profileDisplaySource();
    const displayName = (String(source.name || "PLAYER").trim() || "PLAYER").toUpperCase();
    renderProfileHero(source, displayName);
    renderProfileOverview(source);
    setText("#profile-sound-state", state.sound ? "SOUND ON" : "SOUND OFF");
    setText("#profile-music-state", state.music ? "MUSIC ON" : "MUSIC OFF");
    host.renderProfileStatistics();
    host.renderProfileHistory();
    host.renderAchievements();
  }

  function profileTabs() {
    return host.getDocument().querySelectorAll<HTMLButtonElement>("#profile-tabs [data-profile-tab]");
  }

  function applyPendingDeletionLock() {
    const root = $("#view-profile");
    state.profileTab = "account";
    if (root) root.dataset.profileTab = "account";
    profileTabs().forEach((button) => {
      const active = button.dataset.profileTab === "account";
      button.disabled = !active;
      button.setAttribute("aria-disabled", String(!active));
      button.setAttribute("aria-selected", String(active));
    });
    host.getDocument().querySelectorAll("#view-profile .profile-tab-panel").forEach((panel) => panel.classList.toggle("is-hidden", panel.id !== "profile-panel-account"));
  }

  function clearPendingDeletionLock() {
    profileTabs().forEach((button) => {
      button.disabled = false;
      button.removeAttribute("aria-disabled");
    });
  }

  function renderSignedAccountPanel(account: DisplayAccount) {
    const visual = profileDisplaySource();
    setHTML("#account-avatar", avatarMarkup({ grid: visual.grid, color: visual.color, size: 4 }));
    replaceText("#account-display-name", account.displayName);
    replaceText("#account-username", `@${account.username}`);
    replaceText("#account-games", String(account.stats?.gamesPlayed || 0));
    replaceText("#account-wins", String(account.stats?.wins || 0));
    replaceText("#account-rate", accountRate(account.stats));
    const pending = account.accountDeactivated === true;
    const edit = $<HTMLButtonElement>("#account-edit-btn");
    if (edit) {
      edit.disabled = pending;
      edit.setAttribute("aria-disabled", String(pending));
    }
    setText("#account-panel-badge", pending ? "DELETION PENDING" : "ACCOUNT ACTIVE");
    host.renderAccountRights(account);
  }

  function renderAccountPanel() {
    const account = state.account?.account || null;
    $("#account-guest-state")?.classList.toggle("is-hidden", Boolean(account));
    $("#account-signed-state")?.classList.toggle("is-hidden", !account);
    setText("#account-panel-title", account ? `@${account.username}` : "Guest mode");
    const pending = account?.accountDeactivated === true;
    setText("#account-panel-badge", account ? (pending ? "DELETION PENDING" : "ACCOUNT ACTIVE") : "LOCAL ONLY");
    if (pending) applyPendingDeletionLock();
    else clearPendingDeletionLock();
    renderProfileSummary();
    if (account) renderSignedAccountPanel(account);
  }

  function renderGuestAliasField(errorText = "") {
    const signedIn = Boolean(state.account?.account);
    $("#home-alias-form")?.classList.toggle("is-hidden", signedIn);
    const input = $<HTMLInputElement>("#home-alias");
    if (input && !signedIn && input.value !== state.alias) input.value = state.alias;
    setText("#home-alias-error", errorText);
    if (input) {
      if (errorText) input.setAttribute("aria-describedby", "home-alias-error");
      else input.removeAttribute("aria-describedby");
    }
  }

  function requireGuestAlias() {
    if (state.account?.account || String(state.alias || "").trim()) return true;
    renderGuestAliasField("CREATE AN ALIAS BEFORE JOINING A TABLE.");
    $("#home-alias")?.focus({ preventScroll: true });
    return false;
  }

  function applyProfileToHomeUI() {
    const saved = selectedProfile();
    const account = state.account?.account || null;
    const name = sourceName(account);
    const meta = getAppearanceMeta(state.appearance);
    const color = profileAppearanceColor(saved, account, meta);
    const avatarSource = saved || account;
    const document = host.getDocument();

    document.querySelectorAll("[data-global-you-name]").forEach((node) => { node.textContent = name; });
    document.querySelectorAll("[data-global-you-avatar]").forEach((node) => {
      node.innerHTML = avatarMarkup({ grid: avatarSource?.avatarGrid, color, size: 3 });
    });

    setText("#chair-name", `that's you, ${name}`);
    setHTML("#chair-avatar", avatarMarkup({ grid: avatarSource?.avatarGrid, color, size: 4 }));
    const resume = $("#resume-btn");
    if (resume) resume.classList.toggle("is-hidden", !host.loadSavedGame());
    renderGuestAliasField();
    host.renderHomeSignals();
  }

  return { setText, selectedProfile, renderProfileSummary, renderAccountPanel, renderGuestAliasField, requireGuestAlias, applyProfileToHomeUI };
}

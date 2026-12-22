// Strict setup presentation for saved and per-table designs. Identity still
// follows the actual assigned seat; this module does not claim seat authority.
export type AppearanceChoice = number | string;
type FaceGrid = readonly (readonly (number | string | null)[])[];
export interface PixelFace {
  readonly grid: FaceGrid;
  readonly size: number;
}
export interface SetupChoice {
  readonly id: AppearanceChoice;
  readonly custom: boolean;
  readonly active: boolean;
  readonly taken: boolean;
  readonly name: string;
  readonly color: string;
  readonly avatar: PixelFace;
  readonly status: string;
}
export interface SetupGridModel {
  readonly choices: readonly SetupChoice[];
  onSelect(choice: AppearanceChoice): void;
}
interface SetupActiveDesignView {
  readonly different: boolean;
  readonly sourceLabel: string;
  readonly textColor: string;
  readonly name: string;
  readonly note: string;
}
export interface SetupActiveDesignModel extends SetupActiveDesignView {
  readonly avatar: PixelFace;
  readonly revision: number;
}

type AvatarEntity = { readonly color?: string; readonly avatarGrid?: FaceGrid | null };
type Preset = AvatarEntity & { readonly label: string; readonly textColor: string };
type Profile = AvatarEntity & { readonly id: string; readonly color: string };
type Seat = AvatarEntity & { readonly clientId?: string; readonly online?: boolean; readonly bankrupt?: boolean };
type SetupTab = "preset" | "custom";

interface LobbySetupHost {
  readonly state: {
    readonly phase: string;
    readonly players: readonly Seat[];
    readonly clientId: string;
    readonly profiles: readonly Profile[];
    readonly roomEntryPending: boolean;
    appearance: AppearanceChoice;
    tableAppearanceOverride: AppearanceChoice | null;
    setupTab: SetupTab;
  };
  readonly presets: readonly Preset[];
  readonly maxProfiles: number;
  getDocument(): Document;
  activeAppearance(): AppearanceChoice;
  getAppearanceMeta(choice: AppearanceChoice): Preset;
  getProfileById(id: string): Profile | null | undefined;
  profileDesignName(profile: Profile): string;
  escape(value: unknown): string;
  avatarFaceView(entity: AvatarEntity, size: number, seed: number): PixelFace;
  avatarHTML(entity: AvatarEntity, size: number, seed: number): string;
  hasClientRenderer(slot: "setupGrid" | "setupActiveDesign"): boolean;
  renderClientSlot(...slot: ["setupGrid", HTMLElement | null, SetupGridModel] | ["setupActiveDesign", HTMLElement, SetupActiveDesignModel]): boolean;
}

interface SetupControlsHost {
  setTableAppearanceOverride(choice: AppearanceChoice): void;
  clearTableAppearanceOverride(): void;
  saveActiveDesignId(choice: AppearanceChoice): void;
  updateAccountViews(): void;
  renderLobbyRail(): void;
  syncServerAppearance(): void;
  focusSurface(selector: string, focusSelector: string): void;
  enterLobby(): void;
  goHome(): void;
}
type SetupControlBindings = SetupControlsHost & Pick<LobbySetupHost, 'state' | 'activeAppearance' | 'hasClientRenderer'> & {
  readonly query: <T extends HTMLElement = HTMLElement>(selector: string) => T | null;
  readonly renderSetup: () => void;
};

function focusSetupEntry(focusSurface: SetupControlsHost['focusSurface']) {
  focusSurface('#setup-wrap', '#setup-start-btn');
}

function bindSetupTabs({ query, state, renderSetup }: SetupControlBindings) {
  query('#setup-tabs')?.addEventListener('click', event => {
    if (!(event.target instanceof Element)) return;
    const tab = event.target.closest<HTMLElement>('[data-su-tab]')?.dataset.suTab;
    if (tab !== 'preset' && tab !== 'custom') return;
    state.setupTab = tab;
    renderSetup();
  });
}

function bindSetupReset({ query, clearTableAppearanceOverride, focusSurface }: SetupControlBindings) {
  query('#setup-reset-btn')?.addEventListener('click', () => {
    clearTableAppearanceOverride();
    focusSetupEntry(focusSurface);
  });
}

function bindSetupActiveDesign({ query, activeAppearance, state, saveActiveDesignId, updateAccountViews, renderSetup, renderLobbyRail, syncServerAppearance, focusSurface }: SetupControlBindings) {
  query('#setup-make-active-btn')?.addEventListener('click', () => {
    const choice = activeAppearance();
    state.appearance = choice;
    saveActiveDesignId(choice);
    state.tableAppearanceOverride = null;
    updateAccountViews();
    renderSetup();
    renderLobbyRail();
    syncServerAppearance();
    focusSetupEntry(focusSurface);
  });
}

function bindLegacySetupGrid({ query, setTableAppearanceOverride }: SetupControlBindings) {
  query('#setup-grid')?.addEventListener('click', event => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLButtonElement>('[data-app]');
    if (!button || button.disabled) return;
    const raw = button.dataset.app;
    if (raw === undefined) return;
    // Presets are numbers; custom profile IDs are permanent strings.
    setTableAppearanceOverride(/^\d+$/.test(raw) ? Number(raw) : raw);
  });
}

export function createLobbySetup(host: LobbySetupHost) {
  const {
    state, activeAppearance, getAppearanceMeta, getProfileById, profileDesignName,
    escape: esc, avatarFaceView, avatarHTML, hasClientRenderer, renderClientSlot,
    presets: APPEARANCES, maxProfiles: MAX_PROFILES,
  } = host;
  const $ = <T extends HTMLElement = HTMLElement>(selector: string) => host.getDocument().querySelector<T>(selector);

  let onSelectDesign: (choice: AppearanceChoice) => void = () => {};
  let activeDesignRevision = 0;

  function configureSetupRenderer(onSelect: (choice: AppearanceChoice) => void) {
    onSelectDesign = onSelect;
  }

  function setupSeatColor() {
    const seat = state.players.find((p) => p.clientId === state.clientId);
    return String(seat?.color || "").toLowerCase();
  }

  function setupAppearanceChoice() {
    const seatColor = setupSeatColor();
    // Identity first: a custom design is its own identity and must never
    // collapse onto a color-matching preset. When the local design already
    // explains the seat color, it IS the choice.
    const local = activeAppearance();
    const localColor = String(getAppearanceMeta(local).color || "").toLowerCase();
    if (localColor && localColor === seatColor) return local;
    // Server-authoritative fallback: the table assigned a color the local
    // design does not explain, so the seat color shows as the active row.
    const seatPreset = APPEARANCES.findIndex((a) => String(a.color).toLowerCase() === seatColor);
    if (seatPreset >= 0) return seatPreset;
    return local;
  }

  // Taken-ness is identity (color plus face), mirroring faceSignature in
  // server/appearanceApi.js: same color with a different face is a different
  // icon, so only an exact duplicate greys a preset out.
  function setupFaceSignature(avatarGrid: unknown) {
    if (!Array.isArray(avatarGrid)) return "generic";
    const inked = avatarGrid.some((row) => Array.isArray(row) && row.some((cell) => Boolean(cell)));
    if (!inked) return "generic";
    return JSON.stringify(avatarGrid, (_key, value: unknown) => (typeof value === "string" ? value.toLowerCase() : value));
  }

  function setupIdentityKey(color: string | undefined, avatarGrid: FaceGrid | null | undefined) {
    return `${String(color || "").toLowerCase()}|${setupFaceSignature(avatarGrid)}`;
  }

  function setupTakenIdentities() {
    const seated = state.players
      .filter((p) => p.clientId !== state.clientId)
      .filter((p) => p.online !== false)
      .filter((p) => !p.bankrupt);
    return new Set(seated.map((p) => setupIdentityKey(p.color, p.avatarGrid)));
  }

  function selectedDesignName(choice: AppearanceChoice, meta: Preset) {
    if (typeof choice !== "string") return meta.label;
    const selectedProfile = getProfileById(choice);
    if (!selectedProfile) return meta.label;
    return profileDesignName(selectedProfile);
  }

  function activeDesignName() {
    if (typeof state.appearance !== "string") return getAppearanceMeta(state.appearance).label;
    const activeProfile = getProfileById(state.appearance);
    if (!activeProfile) return getAppearanceMeta(state.appearance).label;
    return profileDesignName(activeProfile);
  }

  function tableAppearanceIsDifferent() {
    const override = state.tableAppearanceOverride;
    if (override == null) return false;
    return override !== state.appearance;
  }

  function paintSetupIdentity(choice: AppearanceChoice, meta: Preset) {
    // The active design is the default. The chooser is opt-in, so joining a table
    // never asks the player to make the same identity decision twice.
    const selectedName = selectedDesignName(choice, meta);
    const sourceLabel = state.tableAppearanceOverride == null ? "ACTIVE DESIGN" : "THIS TABLE ONLY";
    const activeName = activeDesignName();
    const activeIsDifferent = tableAppearanceIsDifferent();
    const view: SetupActiveDesignView = {
      different: activeIsDifferent, sourceLabel, textColor: meta.textColor, name: selectedName,
      note: activeIsDifferent ? `ACTIVE DESIGN · ${activeName}` : "READY TO ENTER THE PARLOR",
    };
    const activeCard = $("#setup-active-card");
    if (activeCard) paintActiveDesign(activeCard, view, meta);
    toggleSetupOverrideButtons(!activeIsDifferent);
    $("#setup-chooser")?.classList.remove("is-hidden");
  }

  function paintActiveDesign(card: HTMLElement, view: SetupActiveDesignView, meta: Preset) {
    const entity = { color: meta.color, avatarGrid: meta.avatarGrid };
    if (hasClientRenderer("setupActiveDesign")) {
      renderClientSlot("setupActiveDesign", card, { ...view, avatar: avatarFaceView(entity, 4, 0), revision: ++activeDesignRevision });
      return;
    }
    card.innerHTML = `<div class="setup-active-avatar">${avatarHTML(entity, 4, 0)}</div><div class="setup-active-copy"><span class="t-micro ${view.different ? "g400" : "green"}">${view.sourceLabel}</span><strong class="t-label f14 setup-active-name" style="color:${view.textColor}">${esc(view.name)}</strong><span class="t-micro ink-3">${esc(view.note)}</span></div>`;
  }

  function toggleSetupOverrideButtons(hidden: boolean) {
    $("#setup-active-actions")?.classList.toggle("is-hidden", hidden);
    $("#setup-reset-btn")?.classList.toggle("is-hidden", hidden);
    $("#setup-make-active-btn")?.classList.toggle("is-hidden", hidden);
  }

  function paintSetupTabs() {
    host.getDocument().querySelectorAll<HTMLButtonElement>(".setup-tab").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.suTab === state.setupTab);
      btn.setAttribute("aria-selected", String(btn.dataset.suTab === state.setupTab));
    });
    const count = $("#setup-custom-count");
    if (count) count.textContent = `${state.profiles.length}/${MAX_PROFILES}`;
    $("#setup-grid")?.setAttribute("aria-labelledby", `su-tab-${state.setupTab}`);
  }

  function paintSetupGrid(choice: AppearanceChoice) {
    const grid = $("#setup-grid");
    const isCustom = state.setupTab === "custom";
    if (hasClientRenderer("setupGrid")) {
      renderClientSlot("setupGrid", grid, {
        choices: isCustom ? customDesignViews(choice) : presetDesignViews(choice),
        onSelect: onSelectDesign,
      });
      return;
    }
    if (grid) grid.innerHTML = isCustom ? customDesignsHTML(choice) : presetDesignsHTML(choice);
  }

  function customDesignViews(choice: AppearanceChoice): SetupChoice[] {
    return state.profiles.map((profile, index) => {
      const active = choice === profile.id;
      return {
        id: profile.id, custom: true, active, taken: false,
        name: profileDesignName(profile), color: profile.color,
        avatar: avatarFaceView(profile, 5, index), status: customStatusText(active, profile.id),
      };
    });
  }

  function presetDesignViews(choice: AppearanceChoice): SetupChoice[] {
    const takenIdentities = setupTakenIdentities();
    return APPEARANCES.map((preset, id) => {
      const active = choice === id;
      const taken = !active && takenIdentities.has(setupIdentityKey(preset.color, null));
      return {
        id, custom: false, active, taken, name: preset.label,
        color: taken ? "var(--text-muted)" : preset.textColor,
        avatar: avatarFaceView(preset, 5, id), status: presetStatusText(active, taken, id),
      };
    });
  }

  function customDesignsHTML(choice: AppearanceChoice) {
    if (!state.profiles.length) {
      return `<p class="setup-empty-custom">No custom designs yet. Create one from the home screen, then pick it here.</p>`;
    }
    return state.profiles
      .map((p, i) => customDesignCardHTML(p, choice === p.id, i))
      .join("");
  }

  function customStatusText(active: boolean, id: string) {
    if (active) return tableOrActiveDesign();
    if (id === state.appearance) return "ACTIVE DESIGN";
    return "AVAILABLE";
  }

  function presetStatusText(active: boolean, taken: boolean, index: number) {
    if (active) return tableOrActiveDesign();
    if (taken) return "TAKEN";
    if (state.appearance === index) return "ACTIVE DESIGN";
    return "AVAILABLE";
  }

  function tableOrActiveDesign() {
    if (tableAppearanceIsDifferent()) return "THIS TABLE";
    return "ACTIVE DESIGN";
  }

  function customDesignCardHTML(p: Profile, active: boolean, i: number) {
    const status = customStatusText(active, p.id);
    return `<button type="button" class="setup-option setup-option-profile${active ? " is-active" : ""}" data-app="${esc(p.id)}">
                <div class="setup-avatar">${avatarHTML(p, 5, i)}</div>
                <div>
                <div class="t-label f13" style="color:${p.color}">${esc(profileDesignName(p))}</div>
                  <div class="t-micro ink-3 setup-state">${status}</div>
                </div>
              </button>`;
  }

  function presetDesignsHTML(choice: AppearanceChoice) {
    const taken = setupTakenIdentities();
    return APPEARANCES.map((a, i) => presetDesignCardHTML(a, i, choice, taken)).join("");
  }

  function presetDesignCardHTML(a: Preset, i: number, choice: AppearanceChoice, takenIdentities: ReadonlySet<string>) {
    const active = choice === i;
    const taken = !active && takenIdentities.has(setupIdentityKey(a.color, null));
    const status = presetStatusText(active, taken, i);
    return `<button type="button" class="setup-option${active ? " is-active" : ""}${taken ? " is-taken" : ""}" data-app="${i}"${taken ? " disabled aria-disabled=\"true\" title=\"This icon is taken at the table\"" : ""}>
        <div class="setup-avatar">${avatarHTML(a, 5, i)}</div>
        <div>
          <div class="t-label f13" style="color:${taken ? "var(--text-muted)" : a.textColor}">${a.label}</div>
          <div class="t-micro ink-3 setup-state">${status}</div>
        </div>
      </button>`;
  }

  function renderSetup() {
    const wrap = $("#setup-wrap");
    wrap?.classList.toggle("is-hidden", state.phase !== "setup");
    if (state.phase !== "setup") return;

    const entryButton = $<HTMLButtonElement>("#setup-start-btn");
    if (entryButton) {
      entryButton.disabled = Boolean(state.roomEntryPending);
      const label = entryButton.querySelector(".cta-text");
      if (label) label.textContent = state.roomEntryPending ? "Connecting…" : "Enter Parlor";
    }

    // Server is authoritative for identity: if the table auto-assigned a
    // different colour than the local design, the picker must show the seat
    // colour as the active row, not the (rejected) design choice.
    const choice = setupAppearanceChoice();
    const meta = getAppearanceMeta(choice);
    paintSetupIdentity(choice, meta);
    paintSetupTabs();
    paintSetupGrid(choice);
  }

  function bindSetupControls(actions: SetupControlsHost) {
    configureSetupRenderer(actions.setTableAppearanceOverride);
    const bindings: SetupControlBindings = { ...actions, state, activeAppearance, hasClientRenderer, query: $, renderSetup };
    bindSetupTabs(bindings);
    bindSetupReset(bindings);
    bindSetupActiveDesign(bindings);
    if (!hasClientRenderer('setupGrid')) bindLegacySetupGrid(bindings);
    $('#setup-start-btn')?.addEventListener('click', actions.enterLobby);
    $('#setup-close')?.addEventListener('click', actions.goHome);
    $('#setup-wrap .setup-scrim')?.addEventListener('click', actions.goHome);
  }

  return { configureSetupRenderer, renderSetup, bindSetupControls };
}

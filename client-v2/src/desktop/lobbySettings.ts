// Strict shared lobby settings presentation and action intent. The browser
// applies an existing optimistic setting and delegates the request to the
// authoritative server path; entry, acknowledgements and gameplay stay outside.
import { readinessView, renderLobbyReadiness, type ReadinessSeat } from "./lobbyReadiness.js";

type SettingValue = string | number | boolean | undefined;
type StepperId = "bots" | "maxPlayers";
type StepDirection = -1 | 1;
type Toggle = { readonly kind: "toggle"; readonly id: string; readonly value: boolean };
type Stepper = { readonly kind: "stepper"; readonly id: StepperId; readonly value: number; readonly min: number; readonly max: number };
type Select = { readonly kind: "select"; readonly id: string; readonly value: string; readonly options: readonly (readonly [string, string])[] };
type Brain = { readonly kind: "brain"; readonly id: "botBrain"; readonly value: "ai" | "no-ai"; readonly exhausted: boolean };
type Control = Toggle | Stepper | Select | Brain;
type RowLayout = { readonly label: string; readonly description: string; readonly numeric?: boolean };
export type LobbyRow = RowLayout & Control;
export interface LobbySection {
  readonly title: string;
  readonly rows: readonly LobbyRow[];
}
export interface LobbySettingsModel {
  readonly sections: readonly LobbySection[];
  readonly setupLocked: boolean;
  readonly hostLocked: boolean;
  onToggle(id: string): void;
  onStep(id: StepperId, amount: StepDirection): void;
  onSelect(id: string, value: string): void;
}

type Settings = Record<string, SettingValue> & { maxPlayers: number; bots: number };
type SettingInput = { key?: string; value?: SettingValue; checked?: boolean; inputType?: string };
type AppliedSettingInput = { key: string; value: string; checked: boolean | undefined; inputType: string };
type SettingResult = { readonly valid: false } | { readonly valid: true; readonly value: SettingValue };
type ToggleInput = { readonly id: string; readonly value: SettingValue };
type StepperInput = Omit<Stepper, 'kind'>;
type SelectInput = Omit<Select, 'kind' | 'value'> & { readonly value: SettingValue };
type SettingRowInput = { readonly label: string; readonly description: string; readonly control: Control };
type LobbyLockState = { readonly locked: boolean; readonly hostLocked: boolean };
type LobbyRailState = LobbyLockState & { readonly settings: Settings };
type StepUpdate = { readonly key: string; readonly direction: number };
type NumericRange = { readonly value: number; readonly min: number; readonly max: number };
type StepperLimitContext = { readonly settings: Settings; readonly key: string };
interface LobbyControlsHost {
  readonly state: {
    readonly phase: string;
    readonly players: readonly ReadinessSeat[];
    readonly hostId?: string | null;
    readonly settings: Settings;
    readonly botProviderStatus?: { readonly state?: string } | null;
  };
  getDocument(): Document;
  escape(value: unknown): string;
  hasClientRenderer(slot: "lobbySettings"): boolean;
  renderClientSlot(slot: "lobbySettings", root: HTMLElement | null, model: LobbySettingsModel): boolean;
  updateServerSetting(key: string, value: SettingValue): void;
}

function clamp({ value, min, max }: NumericRange): number {
  return Math.min(max, Math.max(min, value));
}

const NUMERIC_SETTING_KEYS = ["startingCash"];

function numericSettingValue(value: SettingValue): SettingResult {
  if (typeof value !== "string" || value.trim() === "") return { valid: false };
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) return { valid: false };
  return { valid: true, value: Math.floor(parsed) };
}

export function normalizeSettingValue({ key = "", value, checked, inputType }: SettingInput = {}): SettingResult {
  if (key === "houseLimit" || key === "hotelLimit") return { valid: false };
  if (NUMERIC_SETTING_KEYS.includes(key)) return numericSettingValue(value);
  return { valid: true, value: inputType === "checkbox" ? checked : value };
}

function stepperBoundsFor({ settings, key }: StepperLimitContext): [number, number] {
  if (key === "maxPlayers") return [2, settings.boardVariant === "metro-52" ? 6 : 4];
  if (key === "bots") return [0, Math.max(0, Number(settings.maxPlayers) - 1)];
  return [0, 999];
}

export function stepperLimitsFor(settings: Settings, key: string): [number, number] {
  return stepperBoundsFor({ settings, key });
}

export function clampLobbyBots(settings: Settings): void {
  settings.bots = clamp({ value: Number(settings.bots) || 0, min: 0, max: Math.max(0, settings.maxPlayers - 1) });
}

export function isStepperEnabled(button: HTMLButtonElement | null): button is HTMLButtonElement {
  return Boolean(button && !button.disabled);
}

export function isSettingField(element: Element | null): element is HTMLSelectElement | HTMLInputElement {
  return Boolean(element && (element.tagName === "SELECT" || element.matches("input[data-setting]")));
}

export function createLobbySettingsController(host: LobbyControlsHost) {
  const { state, escape: esc, renderClientSlot } = host;
  const $ = <T extends HTMLElement = HTMLElement>(selector: string) => host.getDocument().querySelector<T>(selector);
  const stepperLimits = (key: string) => stepperBoundsFor({ settings: state.settings, key });

  function tog({ id, value }: ToggleInput): Toggle {
    return { kind: "toggle", id, value: Boolean(value) };
  }

  function stepper({ id, value, min, max }: StepperInput): Stepper {
    return { kind: "stepper", id, value, min, max };
  }

  function sel({ id, value, options }: SelectInput): Select {
    return { kind: "select", id, value: String(value), options };
  }

  function settingRow({ label, description, control }: SettingRowInput): LobbyRow {
    return { label, description, ...control };
  }

  function settingRowNum(input: SettingRowInput): LobbyRow {
    return { ...settingRow(input), numeric: true };
  }

  function lobbySection({ title, rows }: LobbySection): LobbySection {
    return { title, rows };
  }

  function legacyToggle({ id, value }: Toggle) {
    const label = id.replace(/([A-Z])/g, " $1").replace(/^./, c => c.toUpperCase());
    return `<button class="tog${value ? " is-on" : ""}" data-setting="${id}" aria-label="${label}" aria-pressed="${value}" title="${label}"></button>`;
  }

  function legacyStepper({ id, value, min, max }: Stepper) {
    return `<div class="stepper">
      <button class="stepper-btn" data-step="${id}" data-dir="-1" ${value <= min ? "disabled" : ""}>−</button>
      <div class="stepper-val">${value}</div>
      <button class="stepper-btn" data-step="${id}" data-dir="1" ${value >= max ? "disabled" : ""}>+</button>
    </div>`;
  }

  function legacySelect({ id, value, options }: Select) {
    const label = id === "rulesProfile" ? "Starting Preset" : id.replace(/([A-Z])/g, " $1").replace(/^./, letter => letter.toUpperCase());
    return `<select class="setting-select" data-setting="${id}" aria-label="${esc(label)}">
      ${options.map(([v, l]) => `<option value="${v}" ${v === value ? "selected" : ""}>${l}</option>`).join("")}
    </select>`;
  }

  function legacyControl(row: LobbyRow) {
    if (row.kind === "toggle") return legacyToggle(row);
    if (row.kind === "stepper") return legacyStepper(row);
    if (row.kind === "brain") return legacyBotBrain(row);
    return legacySelect(row);
  }

  function legacySection({ title, rows }: LobbySection) {
    return `<div class="lobby-section">
      <div class="lobby-section-head">
        <span class="t-label">${title}</span>
      </div>
      ${rows.map(row => `<div class="${row.numeric ? "setting-row-num" : "setting-row"}">
        <div class="setting-label">
          <span class="t-label f12 g100">${row.label}</span>
          <span class="setting-desc">${row.description}</span>
        </div>
        ${legacyControl(row)}
      </div>`).join("")}
    </div>`;
  }

  function lobbySetupNotice({ locked, hostLocked }: LobbyLockState) {
    if (locked) {
      return `<div class="settings-rule lobby-lock-note">
            <strong style="color:var(--gold-300)">FINISH SETUP TO CONTINUE</strong><br>
            Your active design is ready. Press "Enter Parlor" on the left to seat the table, or change it there for this table only.
          </div>`;
    }
    if (hostLocked) {
      return `<div class="settings-rule lobby-lock-note"><strong style="color:var(--gold-300)">HOST CONTROLS THIS TABLE</strong><br>The room host owns settings and starts the round. You can review the rules while you wait.</div>`;
    }
    return "";
  }

  function botBrainControl(settings: Settings): Brain {
    return {
      kind: "brain",
      id: "botBrain",
      exhausted: state.botProviderStatus?.state === "quota-exhausted",
      value: String(settings.botBrain || "ai").toLowerCase() === "no-ai" ? "no-ai" : "ai",
    };
  }

  function legacyBotBrain({ exhausted, value: selected }: Brain) {
    const aiLabel = exhausted ? "AI COMPUTER · CREDITS EXHAUSTED" : "AI COMPUTER";
    const aiDisabled = exhausted ? "disabled" : "";
    const status = exhausted ? '<span class="setting-status setting-status-error" data-bot-provider-copy>AI CREDITS EXHAUSTED</span>' : "";
    const help = exhausted ? "AI COMPUTER is unavailable. Select NO-AI COMPUTER to use the offline house brain." : "AI COMPUTER uses the provider and falls back automatically when unavailable.";
    return `<span class="setting-control-stack"><select class="setting-select${exhausted ? " is-error" : ""}" data-setting="botBrain" aria-describedby="bot-brain-help"><option value="ai" ${selected === "ai" ? "selected" : ""} ${aiDisabled}>${aiLabel}</option><option value="no-ai" ${selected === "no-ai" ? "selected" : ""}>NO-AI COMPUTER</option></select><span id="bot-brain-help" class="sr-only">${help}</span>${status}</span>`;
  }

  function renderLobbyRail() {
    // the settings rail owns the right column for both "setup" (choosing
    // appearance) and "lobby" (configuring rules); the in-game Holdings
    // rail should only ever appear once a round is actually live.
    const preGame = state.phase === "setup" || state.phase === "lobby";
    $("#right-rail-game")?.classList.toggle("is-hidden", preGame);
    $("#right-rail-lobby")?.classList.toggle("is-hidden", !preGame);
    if (!preGame) return;
    return renderLobbyRailContent({
      settings: state.settings,
      locked: state.phase === "setup",
      hostLocked: state.phase === "lobby" && !readinessView(state.players, state).isHost,
    });
  }

  function lobbyTableRules(settings: Settings) {
    return lobbySection({ title: "Table Rules", rows: [
      settingRow({ label: "Starting Preset", description: "Choose a starting point, then customize every rule below.", control: sel({ id: "rulesProfile", value: settings.rulesProfile || "standard", options: [["standard", "STANDARD"], ["advanced", "ADVANCED"]] }) }),
      settingRow({ label: "Board Variant", description: "Standard: 40 spaces. Metro: 52 spaces, up to 6 players.", control: sel({ id: "boardVariant", value: settings.boardVariant || "standard-40", options: [["standard-40", "STANDARD · 40"], ["metro-52", "METRO · 52 / 6 SEATS"]] }) }),
      settingRowNum({ label: "Max Players", description: "Seats at the table.", control: stepper({ id: "maxPlayers", value: settings.maxPlayers, min: 2, max: settings.boardVariant === "metro-52" ? 6 : 4 }) }),
      settingRowNum({ label: "Computer players", description: "Add computer players to fill empty seats.", control: stepper({ id: "bots", value: settings.bots, min: 0, max: Math.max(0, settings.maxPlayers - 1) }) }),
      settingRow({ label: "Computer Brain", description: "AI when available, offline otherwise.", control: botBrainControl(settings) }),
      settingRow({ label: "Computer Difficulty", description: "How hard computer players think.", control: sel({ id: "botDifficulty", value: settings.botDifficulty, options: [["house", "HOUSE"], ["table", "TABLE"], ["expert", "EXPERT"]] }) }),
      settingRowNum({ label: "Starting Cash", description: "Bank hands this to each player at start.", control: sel({ id: "startingCash", value: settings.startingCash, options: [["500", "$500"], ["1000", "$1,000"], ["1500", "$1,500"], ["2000", "$2,000"], ["2500", "$2,500"], ["3000", "$3,000"]] }) }),
      settingRow({ label: "Vacation Pool", description: "Taxes fill free parking. First to land claims it.", control: tog({ id: "vacationPool", value: settings.vacationPool }) }),
      settingRow({ label: "Double GO", description: "Landing exactly on GO pays $400 instead of $200.", control: tog({ id: "doubleGo", value: settings.doubleGo }) }),
    ] });
  }

  function lobbyEconomy(settings: Settings) {
    return lobbySection({ title: "Economy", rows: [
      settingRow({ label: "Trading", description: "Players may propose trades.", control: tog({ id: "trading", value: settings.trading }) }),
      settingRow({ label: "Auction", description: "Unowned deeds go to auction if buyer passes.", control: tog({ id: "auction", value: settings.auction }) }),
      settingRow({ label: "No Rent In Jail", description: "Owner in jail can't collect rent that turn.", control: tog({ id: "noRentInJail", value: settings.noRentInJail }) }),
    ] });
  }

  // Optional systems start off. They always show as their own section below the core rules.
  function lobbyAdvancedSystems(settings: Settings) {
    const rows = [
      settingRow({ label: "Player Finance", description: "Player loans, temporary rent shares, and purchase funding.", control: tog({ id: "playerFinance", value: settings.playerFinance }) }),
      settingRow({ label: "Bank Loans", description: "Emergency credit with collateral and a hard maturity.", control: tog({ id: "bankLoans", value: settings.bankLoans }) }),
      settingRow({ label: "Loan Severity", description: "Premium applied to emergency bank credit.", control: sel({ id: "bankLoanSeverity", value: settings.bankLoanSeverity, options: [["fair", "FAIR"], ["predatory", "PREDATORY"], ["extreme", "EXTREME"]] }) }),
      settingRow({ label: "Casino Access", description: "Virtual-money European roulette. No cash-out or loan-funded bets.", control: tog({ id: "casino", value: settings.casino }) }),
      settingRow({ label: "Airport Flights", description: "Fly airport to airport. Airport owners set the departure and arrival fees.", control: tog({ id: "flights", value: settings.flights }) }),
      settingRow({ label: "Bank Accounts", description: "Buy a tier in the wallet. Higher tiers rebate fees on market orders and flights.", control: tog({ id: "bankAccountUpgrades", value: settings.bankAccountUpgrades }) }),
      settingRow({ label: "Item Rewards", description: "Surprise and Treasure can award bonds and keepsakes. Manage them in Wallet & Items.", control: tog({ id: "itemRewards", value: settings.itemRewards }) }),
      settingRow({ label: "Market Access", description: "Fictional indexes with visible prices and a small trading fee.", control: tog({ id: "market", value: settings.market }) }),
      settingRow({ label: "Market Complexity", description: "Unlock margin, shorting, or derivatives in staged order.", control: sel({ id: "marketComplexity", value: settings.marketComplexity || "basic", options: [["basic", "BASIC"], ["margin", "MARGIN"], ["shorting", "SHORTING"], ["derivatives", "DERIVATIVES"]] }) }),
      settingRow({ label: "Global Events", description: "Rare, escalating headlines. Timing and severity scale with the round.", control: tog({ id: "globalEvents", value: Boolean(settings.globalEvents) }) }),
    ];
    return lobbySection({ title: "Advanced Systems", rows });
  }

  function renderLobbyReadinessAndStart({ locked, hostLocked }: LobbyLockState) {
    const view = readinessView(state.players, state);
    const copy = renderLobbyReadiness(host.getDocument(), view, locked);
    const waitingOnGuests = view.isHost && copy.startBlocked;
    const startBtn = $<HTMLButtonElement>("#lobby-start-btn");
    if (startBtn) {
      startBtn.disabled = locked || hostLocked || waitingOnGuests;
      const label = startBtn.querySelector(".cta-text");
      if (label) {
        label.textContent = locked ? "Finish Setup First" : hostLocked ? "Host Starts Round" : (copy.startLabel || "Start Round");
      }
    }
  }

  function renderLobbyRailContent({ settings, locked, hostLocked }: LobbyRailState) {
    const body = $("#lobby-settings-body");
    const sections = [lobbyTableRules(settings), lobbyEconomy(settings), lobbyAdvancedSystems(settings)];
    const rendered = renderClientSlot("lobbySettings", body, {
      sections,
      setupLocked: locked,
      hostLocked,
      onToggle: toggleLobbySetting,
      onStep: (key, direction) => stepLobbySetting({ key, direction }),
      onSelect: (key, value) => applyLobbySetting({ key, value, checked: undefined, inputType: "value" }),
    });
    renderLobbyReadinessAndStart({ locked, hostLocked });
    if (rendered || !body) return;
    body.innerHTML = lobbySetupNotice({ locked, hostLocked }) + sections.map(legacySection).join("");
    body.querySelectorAll<HTMLButtonElement | HTMLInputElement | HTMLSelectElement>("[data-setting], [data-step]").forEach(control => {
      control.disabled = locked || hostLocked;
      if (control.disabled) control.setAttribute("aria-disabled", "true");
    });
  }

  // Removes one computer seat through the same server setting the Bots stepper uses.
  function removeComputerPlayer() {
    if ((Number(state.settings.bots) || 0) <= 0) return;
    state.settings.bots = Math.max(0, (Number(state.settings.bots) || 0) - 1);
    host.updateServerSetting("bots", state.settings.bots);
    renderLobbyRail();
  }

  // Adds one computer seat through the same server setting the Bots stepper uses.
  function addComputerPlayer() {
    const [, max] = stepperLimits("bots");
    if ((Number(state.settings.bots) || 0) >= max) return;
    state.settings.bots = clamp({ value: (Number(state.settings.bots) || 0) + 1, min: 0, max });
    host.updateServerSetting("bots", state.settings.bots);
    renderLobbyRail();
  }

  function onLobbySettingsClick(e: Event) {
    if (!(e.target instanceof Element)) return;
    const togBtn = e.target.closest<HTMLButtonElement>("[data-setting]");
    if (togBtn?.classList.contains("tog")) {
      onToggleSetting(togBtn);
      return;
    }
    const stepBtn = e.target.closest<HTMLButtonElement>("[data-step]");
    if (isStepperEnabled(stepBtn)) onStepperSetting(stepBtn);
  }

  function lobbyControlsLocked() {
    return state.phase !== "lobby" || !state.players[0]?.isHost;
  }

  function toggleLobbySetting(key: string) {
    if (lobbyControlsLocked()) return;
    state.settings[key] = !state.settings[key];
    host.updateServerSetting(key, state.settings[key]);
    renderLobbyRail();
  }

  function onToggleSetting(togBtn: HTMLButtonElement) {
    if (!togBtn.disabled && togBtn.dataset.setting) toggleLobbySetting(togBtn.dataset.setting);
  }

  function stepLobbySetting({ key, direction }: StepUpdate) {
    if (lobbyControlsLocked()) return;
    const [mn, mx] = stepperLimits(key);
    state.settings[key] = clamp({ value: (Number(state.settings[key]) || 0) + direction, min: mn, max: mx });
    if (key === "maxPlayers") clampLobbyBots(state.settings);
    host.updateServerSetting(key, state.settings[key]);
    renderLobbyRail();
  }

  function onStepperSetting(stepBtn: HTMLButtonElement) {
    if (stepBtn.dataset.step) stepLobbySetting({ key: stepBtn.dataset.step, direction: Number(stepBtn.dataset.dir) });
  }

  function applyLobbySetting({ key, value, checked, inputType }: AppliedSettingInput) {
    if (lobbyControlsLocked()) return;
    const setting = normalizeSettingValue({ key, value, checked, inputType });
    if (!setting.valid) return;
    state.settings[key] = setting.value;
    host.updateServerSetting(key, state.settings[key]);
    renderLobbyRail();
  }

  function applySettingField(e: Event) {
    if (!(e.target instanceof Element)) return;
    const sel = e.target.closest("[data-setting]");
    if (!isSettingField(sel) || sel.disabled || !sel.dataset.setting) return;
    const checkbox = sel.tagName === "INPUT" && (sel as HTMLInputElement).type === "checkbox";
    applyLobbySetting({ key: sel.dataset.setting, value: sel.value, checked: checkbox ? (sel as HTMLInputElement).checked : undefined, inputType: checkbox ? "checkbox" : "value" });
  }

  function bindLobbySettingsControls() {
    if (host.hasClientRenderer("lobbySettings")) return;
    const root = $("#lobby-settings-body");
    root?.addEventListener("click", onLobbySettingsClick);
    root?.addEventListener("change", applySettingField);
  }

  return { renderLobbyRail, bindLobbySettingsControls, addComputerPlayer, removeComputerPlayer };
}

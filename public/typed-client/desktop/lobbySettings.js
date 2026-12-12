// Strict shared lobby settings presentation and action intent. The browser
// applies an existing optimistic setting and delegates the request to the
// authoritative server path; entry, acknowledgements and gameplay stay outside.
import { readinessView, renderLobbyReadiness } from "./lobbyReadiness.js";
function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
}
const NUMERIC_SETTING_KEYS = ["startingCash"];
function numericSettingValue(value) {
    if (typeof value !== "string" || value.trim() === "")
        return { valid: false };
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed < 0)
        return { valid: false };
    return { valid: true, value: Math.floor(parsed) };
}
export function normalizeSettingValue({ key = "", value, checked, inputType } = {}) {
    if (key === "houseLimit" || key === "hotelLimit")
        return { valid: false };
    if (NUMERIC_SETTING_KEYS.includes(key))
        return numericSettingValue(value);
    return { valid: true, value: inputType === "checkbox" ? checked : value };
}
export function stepperLimitsFor(settings, key) {
    if (key === "maxPlayers")
        return [2, settings.boardVariant === "metro-52" ? 6 : 4];
    if (key === "bots")
        return [0, Math.max(0, Number(settings.maxPlayers) - 1)];
    return [0, 999];
}
export function clampLobbyBots(settings) {
    settings.bots = clamp(Number(settings.bots) || 0, 0, Math.max(0, settings.maxPlayers - 1));
}
export function isStepperEnabled(button) {
    return Boolean(button && !button.disabled);
}
export function isSettingField(element) {
    return Boolean(element && (element.tagName === "SELECT" || element.matches("input[data-setting]")));
}
export function createLobbySettingsController(host) {
    const { state, escape: esc, renderClientSlot } = host;
    const $ = (selector) => host.getDocument().querySelector(selector);
    const stepperLimits = (key) => stepperLimitsFor(state.settings, key);
    function tog(id, value) {
        return { kind: "toggle", id, value: Boolean(value) };
    }
    function stepper(id, value, min, max) {
        return { kind: "stepper", id, value, min, max };
    }
    function sel(id, value, options) {
        return { kind: "select", id, value: String(value), options };
    }
    function settingRow(label, description, control) {
        return { label, description, ...control };
    }
    function settingRowNum(label, description, control) {
        return { ...settingRow(label, description, control), numeric: true };
    }
    function lobbySection(title, rows) {
        return { title, rows };
    }
    function legacyToggle(id, value) {
        const label = id.replace(/([A-Z])/g, " $1").replace(/^./, c => c.toUpperCase());
        return `<button class="tog${value ? " is-on" : ""}" data-setting="${id}" aria-label="${label}" aria-pressed="${value}" title="${label}"></button>`;
    }
    function legacyStepper({ id, value, min, max }) {
        return `<div class="stepper">
      <button class="stepper-btn" data-step="${id}" data-dir="-1" ${value <= min ? "disabled" : ""}>−</button>
      <div class="stepper-val">${value}</div>
      <button class="stepper-btn" data-step="${id}" data-dir="1" ${value >= max ? "disabled" : ""}>+</button>
    </div>`;
    }
    function legacySelect({ id, value, options }) {
        const label = id === "rulesProfile" ? "Starting Preset" : id.replace(/([A-Z])/g, " $1").replace(/^./, letter => letter.toUpperCase());
        return `<select class="setting-select" data-setting="${id}" aria-label="${esc(label)}">
      ${options.map(([v, l]) => `<option value="${v}" ${v === value ? "selected" : ""}>${l}</option>`).join("")}
    </select>`;
    }
    function legacyControl(row) {
        if (row.kind === "toggle")
            return legacyToggle(row.id, row.value);
        if (row.kind === "stepper")
            return legacyStepper(row);
        if (row.kind === "brain")
            return legacyBotBrain(row);
        return legacySelect(row);
    }
    function legacySection({ title, rows }) {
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
    function lobbySetupNotice(locked, hostLocked) {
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
    function botBrainControl(settings) {
        return {
            kind: "brain",
            id: "botBrain",
            exhausted: state.botProviderStatus?.state === "quota-exhausted",
            value: String(settings.botBrain || "ai").toLowerCase() === "no-ai" ? "no-ai" : "ai",
        };
    }
    function legacyBotBrain({ exhausted, value: selected }) {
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
        if (!preGame)
            return;
        return renderLobbyRailContent(state.settings, state.phase === "setup", state.phase === "lobby" && !readinessView(state.players, state).isHost);
    }
    function lobbyTableRules(s) {
        return lobbySection("Table Rules", [
            settingRow("Starting Preset", "Choose a starting point, then customize every rule below.", sel("rulesProfile", s.rulesProfile || "standard", [["standard", "STANDARD"], ["advanced", "ADVANCED"]])),
            settingRow("Board Variant", "Standard: 40 spaces. Metro: 52 spaces, up to 6 players.", sel("boardVariant", s.boardVariant || "standard-40", [["standard-40", "STANDARD · 40"], ["metro-52", "METRO · 52 / 6 SEATS"]])),
            settingRowNum("Max Players", "Seats at the table.", stepper("maxPlayers", s.maxPlayers, 2, s.boardVariant === "metro-52" ? 6 : 4)),
            settingRowNum("Computer players", "Add computer players to fill empty seats.", stepper("bots", s.bots, 0, Math.max(0, s.maxPlayers - 1))),
            settingRow("Computer Brain", "AI when available, offline otherwise.", botBrainControl(s)),
            settingRow("Computer Difficulty", "How hard computer players think.", sel("botDifficulty", s.botDifficulty, [["house", "HOUSE"], ["table", "TABLE"], ["expert", "EXPERT"]])),
            settingRowNum("Starting Cash", "Bank hands this to each player at start.", sel("startingCash", s.startingCash, [["500", "$500"], ["1000", "$1,000"], ["1500", "$1,500"], ["2000", "$2,000"], ["2500", "$2,500"], ["3000", "$3,000"]])),
            settingRow("Vacation Pool", "Taxes fill free parking. First to land claims it.", tog("vacationPool", s.vacationPool)),
            settingRow("Double GO", "Landing exactly on GO pays $400 instead of $200.", tog("doubleGo", s.doubleGo)),
        ]);
    }
    function lobbyEconomy(s) {
        return lobbySection("Economy", [
            settingRow("Trading", "Players may propose trades.", tog("trading", s.trading)),
            settingRow("Auction", "Unowned deeds go to auction if buyer passes.", tog("auction", s.auction)),
            settingRow("No Rent In Jail", "Owner in jail can't collect rent that turn.", tog("noRentInJail", s.noRentInJail)),
        ]);
    }
    // Optional systems start off. They always show as their own section below the core rules.
    function lobbyAdvancedSystems(s) {
        const rows = [
            settingRow("Player Finance", "Player loans, temporary rent shares, and purchase funding.", tog("playerFinance", s.playerFinance)),
            settingRow("Bank Loans", "Emergency credit with collateral and a hard maturity.", tog("bankLoans", s.bankLoans)),
            settingRow("Loan Severity", "Premium applied to emergency bank credit.", sel("bankLoanSeverity", s.bankLoanSeverity, [["fair", "FAIR"], ["predatory", "PREDATORY"], ["extreme", "EXTREME"]])),
            settingRow("Casino Access", "Virtual-money European roulette. No cash-out or loan-funded bets.", tog("casino", s.casino)),
            settingRow("Airport Flights", "Fly airport to airport. Airport owners set the departure and arrival fees.", tog("flights", s.flights)),
            settingRow("Bank Accounts", "Buy a tier in the wallet. Higher tiers rebate fees on market orders and flights.", tog("bankAccountUpgrades", s.bankAccountUpgrades)),
            settingRow("Item Rewards", "Surprise and Treasure can award bonds and keepsakes. Manage them in Wallet & Items.", tog("itemRewards", s.itemRewards)),
            settingRow("Market Access", "Fictional indexes with visible prices and a small trading fee.", tog("market", s.market)),
            settingRow("Market Complexity", "Unlock margin, shorting, or derivatives in staged order.", sel("marketComplexity", s.marketComplexity || "basic", [["basic", "BASIC"], ["margin", "MARGIN"], ["shorting", "SHORTING"], ["derivatives", "DERIVATIVES"]])),
            settingRow("Global Events", "Rare, escalating headlines. Timing and severity scale with the round.", tog("globalEvents", Boolean(s.globalEvents))),
        ];
        return lobbySection("Advanced Systems", rows);
    }
    function renderLobbyReadinessAndStart(locked, hostLocked) {
        const view = readinessView(state.players, state);
        const copy = renderLobbyReadiness(host.getDocument(), view, locked);
        const waitingOnGuests = view.isHost && copy.startBlocked;
        const startBtn = $("#lobby-start-btn");
        if (startBtn) {
            startBtn.disabled = locked || hostLocked || waitingOnGuests;
            const label = startBtn.querySelector(".cta-text");
            if (label) {
                label.textContent = locked ? "Finish Setup First" : hostLocked ? "Host Starts Round" : (copy.startLabel || "Start Round");
            }
        }
    }
    function renderLobbyRailContent(settings, locked, hostLocked) {
        const body = $("#lobby-settings-body");
        const sections = [lobbyTableRules(settings), lobbyEconomy(settings), lobbyAdvancedSystems(settings)];
        const rendered = renderClientSlot("lobbySettings", body, {
            sections,
            setupLocked: locked,
            hostLocked,
            onToggle: toggleLobbySetting,
            onStep: stepLobbySetting,
            onSelect: (key, value) => applyLobbySetting(key, value, undefined, "value"),
        });
        renderLobbyReadinessAndStart(locked, hostLocked);
        if (rendered || !body)
            return;
        body.innerHTML = lobbySetupNotice(locked, hostLocked) + sections.map(legacySection).join("");
        body.querySelectorAll("[data-setting], [data-step]").forEach(control => {
            control.disabled = locked || hostLocked;
            if (control.disabled)
                control.setAttribute("aria-disabled", "true");
        });
    }
    // Removes one computer seat through the same server setting the Bots stepper uses.
    function removeComputerPlayer() {
        if ((Number(state.settings.bots) || 0) <= 0)
            return;
        state.settings.bots = Math.max(0, (Number(state.settings.bots) || 0) - 1);
        host.updateServerSetting("bots", state.settings.bots);
        renderLobbyRail();
    }
    // Adds one computer seat through the same server setting the Bots stepper uses.
    function addComputerPlayer() {
        const [, max] = stepperLimits("bots");
        if ((Number(state.settings.bots) || 0) >= max)
            return;
        state.settings.bots = clamp((Number(state.settings.bots) || 0) + 1, 0, max);
        host.updateServerSetting("bots", state.settings.bots);
        renderLobbyRail();
    }
    function onLobbySettingsClick(e) {
        if (!(e.target instanceof Element))
            return;
        const togBtn = e.target.closest("[data-setting]");
        if (togBtn?.classList.contains("tog")) {
            onToggleSetting(togBtn);
            return;
        }
        const stepBtn = e.target.closest("[data-step]");
        if (isStepperEnabled(stepBtn))
            onStepperSetting(stepBtn);
    }
    function lobbyControlsLocked() {
        return state.phase !== "lobby" || !state.players[0]?.isHost;
    }
    function toggleLobbySetting(key) {
        if (lobbyControlsLocked())
            return;
        state.settings[key] = !state.settings[key];
        host.updateServerSetting(key, state.settings[key]);
        renderLobbyRail();
    }
    function onToggleSetting(togBtn) {
        if (!togBtn.disabled && togBtn.dataset.setting)
            toggleLobbySetting(togBtn.dataset.setting);
    }
    function stepLobbySetting(key, dir) {
        if (lobbyControlsLocked())
            return;
        const [mn, mx] = stepperLimits(key);
        state.settings[key] = clamp((Number(state.settings[key]) || 0) + dir, mn, mx);
        if (key === "maxPlayers")
            clampLobbyBots(state.settings);
        host.updateServerSetting(key, state.settings[key]);
        renderLobbyRail();
    }
    function onStepperSetting(stepBtn) {
        if (stepBtn.dataset.step)
            stepLobbySetting(stepBtn.dataset.step, Number(stepBtn.dataset.dir));
    }
    function applyLobbySetting(key, value, checked, inputType) {
        if (lobbyControlsLocked())
            return;
        const setting = normalizeSettingValue({ key, value, checked, inputType });
        if (!setting.valid)
            return;
        state.settings[key] = setting.value;
        host.updateServerSetting(key, state.settings[key]);
        renderLobbyRail();
    }
    function applySettingField(e) {
        if (!(e.target instanceof Element))
            return;
        const sel = e.target.closest("[data-setting]");
        if (!isSettingField(sel) || sel.disabled || !sel.dataset.setting)
            return;
        const checkbox = sel.tagName === "INPUT" && sel.type === "checkbox";
        applyLobbySetting(sel.dataset.setting, sel.value, checkbox ? sel.checked : undefined, checkbox ? "checkbox" : "value");
    }
    function bindLobbySettingsControls() {
        if (host.hasClientRenderer("lobbySettings"))
            return;
        const root = $("#lobby-settings-body");
        root?.addEventListener("click", onLobbySettingsClick);
        root?.addEventListener("change", applySettingField);
    }
    return { renderLobbyRail, bindLobbySettingsControls, addComputerPlayer, removeComputerPlayer };
}

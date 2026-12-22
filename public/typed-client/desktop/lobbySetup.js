function focusSetupEntry(focusSurface) {
    focusSurface('#setup-wrap', '#setup-start-btn');
}
function bindSetupTabs({ query, state, renderSetup }) {
    query('#setup-tabs')?.addEventListener('click', event => {
        if (!(event.target instanceof Element))
            return;
        const tab = event.target.closest('[data-su-tab]')?.dataset.suTab;
        if (tab !== 'preset' && tab !== 'custom')
            return;
        state.setupTab = tab;
        renderSetup();
    });
}
function bindSetupReset({ query, clearTableAppearanceOverride, focusSurface }) {
    query('#setup-reset-btn')?.addEventListener('click', () => {
        clearTableAppearanceOverride();
        focusSetupEntry(focusSurface);
    });
}
function bindSetupActiveDesign({ query, activeAppearance, state, saveActiveDesignId, updateAccountViews, renderSetup, renderLobbyRail, syncServerAppearance, focusSurface }) {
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
function bindLegacySetupGrid({ query, setTableAppearanceOverride }) {
    query('#setup-grid')?.addEventListener('click', event => {
        if (!(event.target instanceof Element))
            return;
        const button = event.target.closest('[data-app]');
        if (!button || button.disabled)
            return;
        const raw = button.dataset.app;
        if (raw === undefined)
            return;
        // Presets are numbers; custom profile IDs are permanent strings.
        setTableAppearanceOverride(/^\d+$/.test(raw) ? Number(raw) : raw);
    });
}
export function createLobbySetup(host) {
    const { state, activeAppearance, getAppearanceMeta, getProfileById, profileDesignName, escape: esc, avatarFaceView, avatarHTML, hasClientRenderer, renderClientSlot, presets: APPEARANCES, maxProfiles: MAX_PROFILES, } = host;
    const $ = (selector) => host.getDocument().querySelector(selector);
    let onSelectDesign = () => { };
    let activeDesignRevision = 0;
    function configureSetupRenderer(onSelect) {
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
        if (localColor && localColor === seatColor)
            return local;
        // Server-authoritative fallback: the table assigned a color the local
        // design does not explain, so the seat color shows as the active row.
        const seatPreset = APPEARANCES.findIndex((a) => String(a.color).toLowerCase() === seatColor);
        if (seatPreset >= 0)
            return seatPreset;
        return local;
    }
    // Taken-ness is identity (color plus face), mirroring faceSignature in
    // server/appearanceApi.js: same color with a different face is a different
    // icon, so only an exact duplicate greys a preset out.
    function setupFaceSignature(avatarGrid) {
        if (!Array.isArray(avatarGrid))
            return "generic";
        const inked = avatarGrid.some((row) => Array.isArray(row) && row.some((cell) => Boolean(cell)));
        if (!inked)
            return "generic";
        return JSON.stringify(avatarGrid, (_key, value) => (typeof value === "string" ? value.toLowerCase() : value));
    }
    function setupIdentityKey(color, avatarGrid) {
        return `${String(color || "").toLowerCase()}|${setupFaceSignature(avatarGrid)}`;
    }
    function setupTakenIdentities() {
        const seated = state.players
            .filter((p) => p.clientId !== state.clientId)
            .filter((p) => p.online !== false)
            .filter((p) => !p.bankrupt);
        return new Set(seated.map((p) => setupIdentityKey(p.color, p.avatarGrid)));
    }
    function selectedDesignName(choice, meta) {
        if (typeof choice !== "string")
            return meta.label;
        const selectedProfile = getProfileById(choice);
        if (!selectedProfile)
            return meta.label;
        return profileDesignName(selectedProfile);
    }
    function activeDesignName() {
        if (typeof state.appearance !== "string")
            return getAppearanceMeta(state.appearance).label;
        const activeProfile = getProfileById(state.appearance);
        if (!activeProfile)
            return getAppearanceMeta(state.appearance).label;
        return profileDesignName(activeProfile);
    }
    function tableAppearanceIsDifferent() {
        const override = state.tableAppearanceOverride;
        if (override == null)
            return false;
        return override !== state.appearance;
    }
    function paintSetupIdentity(choice, meta) {
        // The active design is the default. The chooser is opt-in, so joining a table
        // never asks the player to make the same identity decision twice.
        const selectedName = selectedDesignName(choice, meta);
        const sourceLabel = state.tableAppearanceOverride == null ? "ACTIVE DESIGN" : "THIS TABLE ONLY";
        const activeName = activeDesignName();
        const activeIsDifferent = tableAppearanceIsDifferent();
        const view = {
            different: activeIsDifferent, sourceLabel, textColor: meta.textColor, name: selectedName,
            note: activeIsDifferent ? `ACTIVE DESIGN · ${activeName}` : "READY TO ENTER THE PARLOR",
        };
        const activeCard = $("#setup-active-card");
        if (activeCard)
            paintActiveDesign(activeCard, view, meta);
        toggleSetupOverrideButtons(!activeIsDifferent);
        $("#setup-chooser")?.classList.remove("is-hidden");
    }
    function paintActiveDesign(card, view, meta) {
        const entity = { color: meta.color, avatarGrid: meta.avatarGrid };
        if (hasClientRenderer("setupActiveDesign")) {
            renderClientSlot("setupActiveDesign", card, { ...view, avatar: avatarFaceView(entity, 4, 0), revision: ++activeDesignRevision });
            return;
        }
        card.innerHTML = `<div class="setup-active-avatar">${avatarHTML(entity, 4, 0)}</div><div class="setup-active-copy"><span class="t-micro ${view.different ? "g400" : "green"}">${view.sourceLabel}</span><strong class="t-label f14 setup-active-name" style="color:${view.textColor}">${esc(view.name)}</strong><span class="t-micro ink-3">${esc(view.note)}</span></div>`;
    }
    function toggleSetupOverrideButtons(hidden) {
        $("#setup-active-actions")?.classList.toggle("is-hidden", hidden);
        $("#setup-reset-btn")?.classList.toggle("is-hidden", hidden);
        $("#setup-make-active-btn")?.classList.toggle("is-hidden", hidden);
    }
    function paintSetupTabs() {
        host.getDocument().querySelectorAll(".setup-tab").forEach((btn) => {
            btn.classList.toggle("is-active", btn.dataset.suTab === state.setupTab);
            btn.setAttribute("aria-selected", String(btn.dataset.suTab === state.setupTab));
        });
        const count = $("#setup-custom-count");
        if (count)
            count.textContent = `${state.profiles.length}/${MAX_PROFILES}`;
        $("#setup-grid")?.setAttribute("aria-labelledby", `su-tab-${state.setupTab}`);
    }
    function paintSetupGrid(choice) {
        const grid = $("#setup-grid");
        const isCustom = state.setupTab === "custom";
        if (hasClientRenderer("setupGrid")) {
            renderClientSlot("setupGrid", grid, {
                choices: isCustom ? customDesignViews(choice) : presetDesignViews(choice),
                onSelect: onSelectDesign,
            });
            return;
        }
        if (grid)
            grid.innerHTML = isCustom ? customDesignsHTML(choice) : presetDesignsHTML(choice);
    }
    function customDesignViews(choice) {
        return state.profiles.map((profile, index) => {
            const active = choice === profile.id;
            return {
                id: profile.id, custom: true, active, taken: false,
                name: profileDesignName(profile), color: profile.color,
                avatar: avatarFaceView(profile, 5, index), status: customStatusText(active, profile.id),
            };
        });
    }
    function presetDesignViews(choice) {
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
    function customDesignsHTML(choice) {
        if (!state.profiles.length) {
            return `<p class="setup-empty-custom">No custom designs yet. Create one from the home screen, then pick it here.</p>`;
        }
        return state.profiles
            .map((p, i) => customDesignCardHTML(p, choice === p.id, i))
            .join("");
    }
    function customStatusText(active, id) {
        if (active)
            return tableOrActiveDesign();
        if (id === state.appearance)
            return "ACTIVE DESIGN";
        return "AVAILABLE";
    }
    function presetStatusText(active, taken, index) {
        if (active)
            return tableOrActiveDesign();
        if (taken)
            return "TAKEN";
        if (state.appearance === index)
            return "ACTIVE DESIGN";
        return "AVAILABLE";
    }
    function tableOrActiveDesign() {
        if (tableAppearanceIsDifferent())
            return "THIS TABLE";
        return "ACTIVE DESIGN";
    }
    function customDesignCardHTML(p, active, i) {
        const status = customStatusText(active, p.id);
        return `<button type="button" class="setup-option setup-option-profile${active ? " is-active" : ""}" data-app="${esc(p.id)}">
                <div class="setup-avatar">${avatarHTML(p, 5, i)}</div>
                <div>
                <div class="t-label f13" style="color:${p.color}">${esc(profileDesignName(p))}</div>
                  <div class="t-micro ink-3 setup-state">${status}</div>
                </div>
              </button>`;
    }
    function presetDesignsHTML(choice) {
        const taken = setupTakenIdentities();
        return APPEARANCES.map((a, i) => presetDesignCardHTML(a, i, choice, taken)).join("");
    }
    function presetDesignCardHTML(a, i, choice, takenIdentities) {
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
        if (state.phase !== "setup")
            return;
        const entryButton = $("#setup-start-btn");
        if (entryButton) {
            entryButton.disabled = Boolean(state.roomEntryPending);
            const label = entryButton.querySelector(".cta-text");
            if (label)
                label.textContent = state.roomEntryPending ? "Connecting…" : "Enter Parlor";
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
    function bindSetupControls(actions) {
        configureSetupRenderer(actions.setTableAppearanceOverride);
        const bindings = { ...actions, state, activeAppearance, hasClientRenderer, query: $, renderSetup };
        bindSetupTabs(bindings);
        bindSetupReset(bindings);
        bindSetupActiveDesign(bindings);
        if (!hasClientRenderer('setupGrid'))
            bindLegacySetupGrid(bindings);
        $('#setup-start-btn')?.addEventListener('click', actions.enterLobby);
        $('#setup-close')?.addEventListener('click', actions.goHome);
        $('#setup-wrap .setup-scrim')?.addEventListener('click', actions.goHome);
    }
    return { configureSetupRenderer, renderSetup, bindSetupControls };
}

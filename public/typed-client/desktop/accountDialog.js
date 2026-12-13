const ACCOUNT_USERNAME_RE = /^[A-Za-z0-9_]{3,16}$/;
function accountModalTitle(edit, register) {
    if (edit)
        return "Edit Account";
    if (register)
        return "Create account";
    return "Sign in";
}
function accountModalDescription(edit, register) {
    if (edit)
        return "Update the account display name used at every table. Your saved designs keep their own names.";
    if (register)
        return "Choose a unique username friends can find, then save your player identity and stats across rooms.";
    return "Sign in to load your saved display name, face, color, and game record.";
}
function accountSubmitLabel(edit, register) {
    if (edit)
        return "Save Account";
    if (register)
        return "Create Account";
    return "Sign In";
}
function accountTabsHTML(edit, register) {
    if (edit)
        return "";
    return `<div class="account-modal-tabs" role="toolbar" aria-label="Account actions"><button class="rooms-tab${register ? " is-active" : ""}" id="account-tab-register" type="button" aria-pressed="${register}"><span class="t-label f12">CREATE ACCOUNT</span></button><button class="rooms-tab${register ? "" : " is-active"}" id="account-tab-login" type="button" aria-pressed="${!register}"><span class="t-label f12">SIGN IN</span></button></div>`;
}
function accountUsernameFieldHTML(edit, register, account, esc) {
    if (edit)
        return `<label class="account-field"><span class="t-label f12 g-muted">Username</span><input class="field" id="account-username-input" value="${esc(account?.username || "")}" readonly aria-readonly="true" /></label>`;
    return `<label class="account-field" id="account-username-field"><span class="t-label f12 g-muted">Username</span><input class="field" id="account-username-input" name="username" maxlength="16" minlength="3" pattern="[A-Za-z0-9_]{3,16}" autocomplete="username"${register ? ` aria-describedby="account-username-status"` : ""} required placeholder="night_player" />${register ? `<span class="account-username-status t-micro ink-3" id="account-username-status" role="status" aria-live="polite">3–16 letters, numbers, or underscores</span>` : ""}</label>`;
}
function accountDisplayNameFieldHTML(register, edit, account, esc) {
    if (!register && !edit)
        return "";
    return `<label class="account-field"><span class="t-label f12 g-muted">Display Name</span><input class="field" id="account-display-input" name="displayName" maxlength="18" autocomplete="nickname" required placeholder="Marlowe" value="${edit ? esc(account?.displayName || "") : ""}" /></label>`;
}
const PRIVACY_FIELDS = [
    { key: "history", name: "historyVisibility", title: "Match History", fallback: "friends",
        choices: [["public", "PUBLIC"], ["friends", "FRIENDS"], ["private", "PRIVATE"]] },
    { key: "achievements", name: "achievementsVisibility", title: "Achievements", fallback: "friends",
        choices: [["friends", "FRIENDS"], ["private", "PRIVATE"]] },
    { key: "friendRequests", name: "friendRequestsVisibility", title: "Friend Requests", fallback: "everyone",
        choices: [["everyone", "EVERYONE"], ["friends", "FRIENDS OF FRIENDS"], ["nobody", "NOBODY"]] },
    { key: "roomInvites", name: "roomInvitesVisibility", title: "Room Invites", fallback: "friends",
        choices: [["friends", "FRIENDS"], ["nobody", "NOBODY"]] },
];
function privacyFieldHTML(field, value) {
    const selected = field.choices.find(([choice]) => choice === value)?.[0] ?? field.fallback;
    const options = field.choices.map(([choice, label]) => `<option value="${choice}" ${selected === choice ? "selected" : ""}>${label}</option>`).join("");
    return `<label class="account-field"><span class="t-label f12 g-muted">${field.title}</span><select class="setting-select" name="${field.name}">${options}</select></label>`;
}
function accountPrivacyHTML(edit, account) {
    if (!edit)
        return "";
    const privacy = account?.privacy ?? {};
    return `<div class="account-privacy-grid">${PRIVACY_FIELDS.map(field => privacyFieldHTML(field, privacy[field.key])).join("")}</div>`;
}
function accountPasswordFieldHTML(edit, register) {
    if (edit)
        return "";
    return `<label class="account-field"><span class="t-label f12 g-muted">Password</span><input class="field" id="account-password-input" name="password" type="password" minlength="8" maxlength="72" autocomplete="${register ? "new-password" : "current-password"}" required placeholder="8 characters minimum" /></label>`;
}
function accountModalHTML(mode, account, { esc, closeButtonHTML }) {
    const register = mode === "register";
    const edit = mode === "edit";
    const title = accountModalTitle(edit, register);
    const description = accountModalDescription(edit, register);
    return `
    <div class="account-modal-body">
      <div class="account-modal-head">
        <div>
          <div class="t-micro g400">POORUP IDENTITY</div>
          <h2 class="t-section g100" id="account-modal-title">${title}</h2>
        </div>
        ${closeButtonHTML({ id: "account-modal-close", label: "Close account dialog" })}
      </div>
      <p class="t-body ink-2" id="account-modal-description">${description}</p>
      ${accountTabsHTML(edit, register)}
      <form class="account-form" id="account-form">
        ${accountUsernameFieldHTML(edit, register, account, esc)}
       ${accountDisplayNameFieldHTML(register, edit, account, esc)}
        ${accountPrivacyHTML(edit, account)}
        ${accountPasswordFieldHTML(edit, register)}
        <p class="account-form-error" id="account-form-error" aria-live="off"></p>
        <button class="cta-red account-submit" type="submit"><span class="cta-text cta-text-sm">${accountSubmitLabel(edit, register)}</span></button>
      </form>
      <p class="t-micro ink-3 account-modal-foot">Guest play remains available without an account. Passwords are never shown in the game UI.</p>
    </div>`;
}
function accountFocusTarget(mode) {
    if (mode === "edit")
        return "#account-display-input";
    return "#account-username-input";
}
function accountSubmitEventName(mode) {
    if (mode === "register")
        return "account-register";
    if (mode === "edit")
        return "account-update";
    return "account-login";
}
function updateUsernameStatus(input, status, kind, message) {
    if (!status)
        return;
    status.classList.remove("is-checking", "is-available", "is-taken", "is-invalid");
    status.classList.add(`is-${kind}`);
    status.textContent = message;
    input?.setAttribute("aria-invalid", String(kind === "taken" || kind === "invalid"));
    input?.setAttribute("aria-busy", String(kind === "checking"));
}
function interpretUsernameCheck(response) {
    if (!response?.success)
        return {
            kind: "checking", message: "[·] Could not check now. The server will verify it on submit.", available: null,
        };
    if (response.available)
        return {
            kind: "available", message: "[OK] Username is available.", available: response.available === true,
        };
    return {
        kind: response.reason === "invalid" ? "invalid" : "taken",
        message: `[X] ${response.message || "That username is already taken."}`, available: false,
    };
}
function usernameInputError(value) {
    if (!value)
        return "[!] Enter a username to check.";
    if (!ACCOUNT_USERNAME_RE.test(value))
        return "[!] Use 3–16 letters, numbers, or underscores.";
    return null;
}
function createAvailabilityCheck({ input, status, mode, emit, onReadingChanged }) {
    let timer;
    let epoch = 0;
    let available = mode !== "register";
    let pending = false;
    function show(reading) {
        available = reading.available;
        updateUsernameStatus(input, status, reading.kind, reading.message);
    }
    function settle(response, value, version) {
        if (version !== epoch || input?.value.trim() !== value)
            return;
        pending = false;
        show(interpretUsernameCheck(response));
        onReadingChanged();
    }
    function clearCheck() {
        clearTimeout(timer);
        epoch += 1;
    }
    function check() {
        if (mode !== "register" || !input || !status)
            return;
        clearCheck();
        const value = input.value.trim();
        const version = epoch;
        const invalid = usernameInputError(value);
        if (invalid) {
            pending = false;
            show({ kind: "invalid", message: invalid, available: false });
            onReadingChanged();
            return;
        }
        pending = true;
        show({ kind: "checking", message: "[·] Checking username availability…", available: null });
        onReadingChanged();
        timer = window.setTimeout(() => {
            emit("check-username", { username: value }, response => settle(response, value, version));
        }, 180);
    }
    return {
        availability: () => available,
        pending: () => pending,
        cancelCheck: clearCheck,
        markUsernameTaken: () => show({ kind: "taken", message: "[X] That username is already taken.", available: false }),
        installCheck: () => { input?.addEventListener("input", check); check(); },
    };
}
function registrationCheckBlocksSubmit(mode, checks) {
    if (mode !== 'register')
        return false;
    if (checks.pending())
        return true;
    return checks.availability() === false;
}
function syncUsernameGateSubmit(context) {
    if (!context.preview) {
        if (context.mode !== 'register')
            return;
    }
    const entryPending = context.preview && context.entryPending;
    context.setDisabled(entryPending || registrationCheckBlocksSubmit(context.mode, context.checks));
}
function restoreUsernameGateSubmit(context) {
    if (context.preview) {
        syncUsernameGateSubmit(context);
        return;
    }
    context.setDisabled(registrationCheckBlocksSubmit(context.currentMode, context.checks));
}
function createUsernameGate(request) {
    const { mode, preview, query, emit } = request;
    const usernameInput = query('#account-username-input');
    const usernameStatus = query('#account-username-status');
    const accountForm = query('#account-form');
    const submit = accountForm?.querySelector('button[type=submit]');
    const setSubmitDisabled = (disabled) => { if (submit)
        submit.disabled = disabled; };
    let checks;
    const syncSubmit = () => syncUsernameGateSubmit({ mode, preview, currentMode: request.currentMode(), entryPending: request.entryPending(), checks, setDisabled: setSubmitDisabled });
    checks = createAvailabilityCheck({
        input: usernameInput, status: usernameStatus, mode, emit, onReadingChanged: syncSubmit,
    });
    const restoreSubmitDisabled = () => restoreUsernameGateSubmit({ mode, preview, currentMode: request.currentMode(), entryPending: request.entryPending(), checks, setDisabled: setSubmitDisabled });
    return {
        ...checks,
        preview,
        mode,
        syncSubmit,
        setSubmitDisabled,
        restoreSubmitDisabled,
        setError(message) {
            const error = query('#account-form-error');
            if (error)
                error.textContent = message;
        },
        focusUsername: () => usernameInput?.focus({ preventScroll: true }),
        installSubmit: onSubmit => accountForm?.addEventListener('submit', onSubmit),
    };
}
export function createAccountDialog(host) {
    const { hasClientRenderer, renderClientSlot, openSurface, closeSurface, focusSurface, setSurfaceReturnFocus, emitAccountRequest, beginAccountAuthTransition, getAccountAuthGeneration, updateAccountFromResponse, } = host;
    const $ = (selector) => document.querySelector(selector);
    let accountModalMode = "register";
    function accountSubmitSuccessMessage(mode = accountModalMode) {
        if (mode === "register")
            return "Account created. Your identity is saved.";
        if (mode === "edit")
            return "Account name updated.";
        return "Signed in. Your identity is ready.";
    }
    function editPrivacyPayload(fields) {
        const { historyVisibility: history, achievementsVisibility: achievements, friendRequestsVisibility: friendRequests, roomInvitesVisibility: roomInvites, ...rest } = fields;
        return { ...rest, privacy: { history, achievements, friendRequests, roomInvites } };
    }
    // Only the opt-in form shares this one pending submit across its native
    // remounts. The stock renderer keeps its existing submit/focus contract.
    let accountEntryView = null;
    let accountEntryRequestPending = false;
    function currentAccountEntry(gate) {
        return accountEntryView?.active && accountEntryView.gate === gate && accountEntryView.target.isConnected;
    }
    function markTakenIfRejected(response, gate, mode) {
        if (mode !== "register")
            return;
        const error = String(response?.error || "");
        if (!/already taken/i.test(error))
            return;
        gate.markUsernameTaken();
    }
    function accountSubmitFailure(response, gate, mode) {
        const message = response?.error || "Account action failed.";
        gate.setError(message);
        markTakenIfRejected(response, gate, mode);
        host.announceActionStatus(message, $("#account-form-error"));
        gate.restoreSubmitDisabled();
    }
    function accountSubmitAck(response, gate, mode = accountModalMode) {
        if (!response?.success) {
            accountSubmitFailure(response, gate, mode);
            return;
        }
        updateAccountFromResponse(response);
        closeAccountModal();
        if (gate.preview)
            host.notice("ACCOUNT", accountSubmitSuccessMessage(mode));
        else
            host.notice("ACCOUNT", accountSubmitSuccessMessage());
    }
    function registrationBlocked(gate, mode) {
        if (mode !== "register")
            return false;
        const unavailable = gate.availability() === false;
        if (!unavailable && !gate.pending())
            return false;
        const message = unavailable
            ? "Choose an available username before creating your account."
            : "Wait for the username availability check to finish.";
        gate.setError(message);
        host.announceActionStatus(message, $("#account-form-error"));
        if (unavailable)
            gate.focusUsername();
        return true;
    }
    function unlockAccountEntry() {
        accountEntryRequestPending = false;
        accountEntryView?.gate.syncSubmit();
    }
    function submitAccountEntry(eventName, payload, gate, generation) {
        accountEntryRequestPending = true;
        emitAccountRequest(eventName, payload, response => {
            unlockAccountEntry();
            // A reply may authenticate the user normally, but an error from a form
            // they left must not overwrite the error box of the newly opened form.
            if (response?.success || currentAccountEntry(gate))
                accountSubmitAck(response, gate, gate.mode);
        }, generation, unlockAccountEntry);
    }
    function accountFormSubmit(event, gate) {
        event.preventDefault();
        if (gate.preview && (accountEntryRequestPending || !currentAccountEntry(gate)))
            return;
        const form = event.currentTarget;
        if (!(form instanceof HTMLFormElement))
            return;
        const mode = gate.preview ? gate.mode : accountModalMode;
        const fields = Object.fromEntries(new FormData(form).entries());
        const payload = mode === "edit" ? editPrivacyPayload(fields) : fields;
        gate.setError("");
        if (registrationBlocked(gate, mode))
            return;
        const eventName = accountSubmitEventName(mode);
        gate.setSubmitDisabled(true);
        const generation = mode === "edit" ? getAccountAuthGeneration() : beginAccountAuthTransition();
        if (gate.preview)
            submitAccountEntry(eventName, payload, gate, generation);
        else
            emitAccountRequest(eventName, payload, response => accountSubmitAck(response, gate), generation, () => gate.restoreSubmitDisabled());
    }
    let editFieldRoots = [];
    function releaseAccountEditFields() {
        for (const root of editFieldRoots)
            renderClientSlot("accountEditField", root, null);
        editFieldRoots = [];
    }
    function renderAccountEditFields(card) {
        if (!hasClientRenderer("accountEditField"))
            return;
        const account = host.getAccount();
        for (const [kind, selector] of [["username", "#account-username-input"], ["displayName", "#account-display-input"]]) {
            const target = card.querySelector(selector)?.closest("label");
            if (target && renderClientSlot("accountEditField", target, { kind, value: account?.[kind] || "" }))
                editFieldRoots.push(target);
        }
    }
    function releaseAccountEntry(view = accountEntryView) {
        if (!view)
            return;
        if (accountEntryView === view)
            accountEntryView = null;
        if (view.releaseTimer !== null)
            clearTimeout(view.releaseTimer);
        view.gate.cancelCheck();
        renderClientSlot("accountEntry", view.target, null);
    }
    function mountAccountEntry(card, mode) {
        if ((mode !== "register" && mode !== "login") || !hasClientRenderer("accountEntry"))
            return null;
        const register = mode === "register";
        // A root on this exact existing body keeps its markup and CSS hierarchy,
        // and lets the separate Edit/Account Data Desk continue to own the card.
        const body = document.createElement("div");
        body.className = "account-modal-body";
        card.replaceChildren(body);
        renderClientSlot("accountEntry", body, {
            mode,
            title: accountModalTitle(false, register),
            description: accountModalDescription(false, register),
            submitLabel: accountSubmitLabel(false, register),
        });
        return body;
    }
    function openAccountModal(mode = "register", trigger = null) {
        accountModalMode = mode;
        const card = $("#account-card");
        if (!card)
            return;
        if (trigger instanceof HTMLElement && !trigger.closest("#account-modal"))
            setSurfaceReturnFocus(trigger);
        releaseAccountEditFields();
        releaseAccountEntry();
        const entryTarget = mountAccountEntry(card, mode);
        if (!entryTarget)
            card.innerHTML = accountModalHTML(mode, host.getAccount(), host);
        if (mode === "edit")
            renderAccountEditFields(card);
        openSurface("#account-modal", accountFocusTarget(mode));
        $("#account-modal-close")?.addEventListener("click", closeAccountModal);
        $("#account-tab-register")?.addEventListener("click", () => openAccountModal("register"));
        $("#account-tab-login")?.addEventListener("click", () => openAccountModal("login"));
        const gate = createUsernameGate({ mode, preview: Boolean(entryTarget), query: $, currentMode: () => accountModalMode, entryPending: () => accountEntryRequestPending, emit: emitAccountRequest });
        if (entryTarget)
            accountEntryView = { target: entryTarget, gate, active: true, releaseTimer: null };
        gate.installCheck();
        if (entryTarget)
            gate.syncSubmit();
        gate.installSubmit((event) => accountFormSubmit(event, gate));
        focusSurface("#account-modal", accountFocusTarget(mode));
    }
    function closeAccountModal() {
        closeSurface("#account-modal");
        const view = accountEntryView;
        if (!view?.active)
            return;
        view.active = false;
        view.gate.cancelCheck();
        const password = view.target.querySelector("#account-password-input");
        if (password)
            password.value = "";
        // Do not unmount the preview card during its existing exit animation.
        if ($("#account-modal")?.classList.contains("is-closing")) {
            view.releaseTimer = setTimeout(() => releaseAccountEntry(view), host.modalExitMs + 60);
        }
        else
            releaseAccountEntry(view);
    }
    return { openAccountModal, closeAccountModal };
}

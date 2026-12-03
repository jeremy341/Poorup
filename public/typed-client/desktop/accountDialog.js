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
function accountPrivacyHTML(edit, account) {
    if (!edit)
        return "";
    return `<div class="account-privacy-grid"><label class="account-field"><span class="t-label f12 g-muted">Match History</span><select class="setting-select" name="historyVisibility"><option value="public" ${account?.privacy?.history === "public" ? "selected" : ""}>PUBLIC</option><option value="friends" ${account?.privacy?.history !== "public" && account?.privacy?.history !== "private" ? "selected" : ""}>FRIENDS</option><option value="private" ${account?.privacy?.history === "private" ? "selected" : ""}>PRIVATE</option></select></label><label class="account-field"><span class="t-label f12 g-muted">Achievements</span><select class="setting-select" name="achievementsVisibility"><option value="friends" ${account?.privacy?.achievements !== "private" ? "selected" : ""}>FRIENDS</option><option value="private" ${account?.privacy?.achievements === "private" ? "selected" : ""}>PRIVATE</option></select></label><label class="account-field"><span class="t-label f12 g-muted">Friend Requests</span><select class="setting-select" name="friendRequestsVisibility"><option value="everyone" ${account?.privacy?.friendRequests !== "friends" && account?.privacy?.friendRequests !== "nobody" ? "selected" : ""}>EVERYONE</option><option value="friends" ${account?.privacy?.friendRequests === "friends" ? "selected" : ""}>FRIENDS OF FRIENDS</option><option value="nobody" ${account?.privacy?.friendRequests === "nobody" ? "selected" : ""}>NOBODY</option></select></label><label class="account-field"><span class="t-label f12 g-muted">Room Invites</span><select class="setting-select" name="roomInvitesVisibility"><option value="friends" ${account?.privacy?.roomInvites !== "nobody" ? "selected" : ""}>FRIENDS</option><option value="nobody" ${account?.privacy?.roomInvites === "nobody" ? "selected" : ""}>NOBODY</option></select></label></div>`;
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
    function createUsernameGate(mode, preview) {
        let checkTimer;
        let checkVersion = 0;
        let availability = mode !== "register";
        let pending = false;
        const usernameInput = $("#account-username-input");
        const usernameStatus = $("#account-username-status");
        const accountForm = $("#account-form");
        const submit = accountForm?.querySelector("button[type=submit]");
        const setError = (message) => {
            const error = $("#account-form-error");
            if (error)
                error.textContent = message;
        };
        const setUsernameStatus = (kind, message) => {
            if (!usernameStatus)
                return;
            usernameStatus.classList.remove("is-checking", "is-available", "is-taken", "is-invalid");
            if (kind)
                usernameStatus.classList.add(`is-${kind}`);
            usernameStatus.textContent = message;
            usernameInput?.setAttribute("aria-invalid", String(kind === "taken" || kind === "invalid"));
            usernameInput?.setAttribute("aria-busy", String(kind === "checking"));
        };
        const syncSubmit = () => {
            if (!submit || (!preview && mode !== "register"))
                return;
            submit.disabled = (preview && accountEntryRequestPending) || (mode === "register" && (pending || availability === false));
        };
        const markInvalid = (message) => {
            availability = false;
            pending = false;
            setUsernameStatus("invalid", message);
            syncSubmit();
        };
        const availableKind = (response) => {
            if (response.available)
                return "available";
            if (response.reason === "invalid")
                return "invalid";
            return "taken";
        };
        const availableMessage = (response) => {
            if (response.available)
                return "[OK] Username is available.";
            return `[X] ${response.message || "That username is already taken."}`;
        };
        const checkAck = (response, value, version) => {
            if (version !== checkVersion)
                return;
            if (usernameInput?.value.trim() !== value)
                return;
            pending = false;
            if (!response?.success) {
                availability = null;
                setUsernameStatus("checking", "[·] Could not check now. The server will verify it on submit.");
                syncSubmit();
                return;
            }
            availability = response.available === true;
            setUsernameStatus(availableKind(response), availableMessage(response));
            syncSubmit();
        };
        const check = () => {
            if (mode !== "register")
                return;
            if (!usernameInput || !usernameStatus)
                return;
            clearTimeout(checkTimer);
            const value = usernameInput.value.trim();
            const version = ++checkVersion;
            if (!value) {
                markInvalid("[!] Enter a username to check.");
                return;
            }
            if (!ACCOUNT_USERNAME_RE.test(value)) {
                markInvalid("[!] Use 3–16 letters, numbers, or underscores.");
                return;
            }
            availability = null;
            pending = true;
            setUsernameStatus("checking", "[·] Checking username availability…");
            syncSubmit();
            checkTimer = window.setTimeout(() => {
                emitAccountRequest("check-username", { username: value }, (response) => checkAck(response, value, version));
            }, 180);
        };
        return {
            preview,
            mode,
            syncSubmit,
            cancelCheck: () => {
                clearTimeout(checkTimer);
                checkVersion += 1;
            },
            availability: () => availability,
            pending: () => pending,
            setError,
            focusUsername: () => usernameInput?.focus({ preventScroll: true }),
            setSubmitDisabled: (off) => {
                if (submit)
                    submit.disabled = off;
            },
            restoreSubmitDisabled: () => {
                if (preview)
                    syncSubmit();
                else if (submit)
                    submit.disabled = accountModalMode === "register" && availability === false;
            },
            markUsernameTaken: () => {
                availability = false;
                setUsernameStatus("taken", "[X] That username is already taken.");
            },
            installCheck: () => {
                usernameInput?.addEventListener("input", check);
                check();
            },
            installSubmit: (onSubmit) => accountForm?.addEventListener("submit", onSubmit),
        };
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
    function accountFormSubmit(event, gate) {
        event.preventDefault();
        if (gate.preview && (accountEntryRequestPending || !currentAccountEntry(gate)))
            return;
        const mode = gate.preview ? gate.mode : accountModalMode;
        const form = event.currentTarget;
        if (!(form instanceof HTMLFormElement))
            return;
        const fields = Object.fromEntries(new FormData(form).entries());
        const payload = mode === "edit" ? editPrivacyPayload(fields) : fields;
        gate.setError("");
        if (mode === "register" && gate.availability() === false) {
            const message = "Choose an available username before creating your account.";
            gate.setError(message);
            host.announceActionStatus(message, $("#account-form-error"));
            gate.focusUsername();
            return;
        }
        if (mode === "register" && gate.pending()) {
            const message = "Wait for the username availability check to finish.";
            gate.setError(message);
            host.announceActionStatus(message, $("#account-form-error"));
            return;
        }
        const eventName = accountSubmitEventName(mode);
        gate.setSubmitDisabled(true);
        const generation = eventName === "account-login" || eventName === "account-register"
            ? beginAccountAuthTransition()
            : getAccountAuthGeneration();
        if (!gate.preview) {
            emitAccountRequest(eventName, payload, response => accountSubmitAck(response, gate), generation, () => gate.restoreSubmitDisabled());
            return;
        }
        accountEntryRequestPending = true;
        const unlock = () => {
            accountEntryRequestPending = false;
            accountEntryView?.gate.syncSubmit();
        };
        emitAccountRequest(eventName, payload, response => {
            unlock();
            // A reply may authenticate the user normally, but an error from a form
            // they left must not overwrite the error box of the newly opened form.
            if (response?.success || currentAccountEntry(gate))
                accountSubmitAck(response, gate, mode);
        }, generation, unlock);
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
        const gate = createUsernameGate(mode, Boolean(entryTarget));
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

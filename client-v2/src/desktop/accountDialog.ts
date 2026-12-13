// Own the account dialog, from rendering either desktop client through its
// guarded requests. The existing account authority supplies transport,
// generation checks, account updates, and persistence.
export type AccountDialogMode = "register" | "login" | "edit";
type AccountSubmitEvent = "account-register" | "account-login" | "account-update";
type AccountDialogEvent = AccountSubmitEvent | "check-username";
type AccountSummary = {
  username?: string;
  displayName?: string;
  privacy?: {
    history?: string;
    achievements?: string;
    friendRequests?: string;
    roomInvites?: string;
  };
};
type Ack = {
  success?: boolean;
  available?: boolean;
  reason?: string;
  message?: string;
  error?: string;
};
type FormFields = Record<string, FormDataEntryValue>;
type PrivacyFields = { [key in "history" | "achievements" | "friendRequests" | "roomInvites"]: FormDataEntryValue | undefined };
type AccountFormData = FormFields | (Record<string, FormDataEntryValue | PrivacyFields> & { privacy: PrivacyFields });
type AccountEditField = { kind: "username" | "displayName"; value: string };
type AccountEntryModel = { mode: "register" | "login"; title: string; description: string; submitLabel: string };
type AccountSlotModel = AccountEditField | AccountEntryModel | null;
type AccountSlot = "accountEditField" | "accountEntry";
type Timer = ReturnType<typeof setTimeout>;
interface AccountDialogHost {
  getAccount(): AccountSummary | null;
  hasClientRenderer(slot: AccountSlot): boolean;
  renderClientSlot(slot: AccountSlot, target: Element | null | undefined, model: AccountSlotModel): boolean;
  openSurface(selector: string, focusSelector: string): void;
  closeSurface(selector: string): void;
  focusSurface(selector: string, focusSelector: string): void;
  setSurfaceReturnFocus(trigger: HTMLElement): void;
  modalExitMs: number;
  emitAccountRequest(event: AccountDialogEvent, payload: AccountFormData, done: (response: Ack) => void, generation?: number, onStale?: (response: Ack) => void): void;
  beginAccountAuthTransition(): number;
  getAccountAuthGeneration(): number;
  updateAccountFromResponse(response: Ack): void;
  notice(title: string, message: string): void;
  announceActionStatus(message: string, statusNode: HTMLElement | null): void;
  esc(value: string): string;
  closeButtonHTML(options: { id: string; label: string }): string;
}
type EntryView = { target: HTMLElement; gate: UsernameGate; active: boolean; releaseTimer: Timer | null };
interface UsernameGate {
  mode: AccountDialogMode;
  preview: boolean;
  syncSubmit(): void;
  cancelCheck(): void;
  availability(): boolean | null;
  pending(): boolean;
  setError(message: string): void;
  focusUsername(): void;
  setSubmitDisabled(disabled: boolean): void;
  restoreSubmitDisabled(): void;
  markUsernameTaken(): void;
  installCheck(): void;
  installSubmit(onSubmit: (event: SubmitEvent) => void): void;
}

const ACCOUNT_USERNAME_RE = /^[A-Za-z0-9_]{3,16}$/;

function accountModalTitle(edit: boolean, register: boolean) {
  if (edit) return "Edit Account";
  if (register) return "Create account";
  return "Sign in";
}

function accountModalDescription(edit: boolean, register: boolean) {
  if (edit) return "Update the account display name used at every table. Your saved designs keep their own names.";
  if (register) return "Choose a unique username friends can find, then save your player identity and stats across rooms.";
  return "Sign in to load your saved display name, face, color, and game record.";
}

function accountSubmitLabel(edit: boolean, register: boolean) {
  if (edit) return "Save Account";
  if (register) return "Create Account";
  return "Sign In";
}

function accountTabsHTML(edit: boolean, register: boolean) {
  if (edit) return "";
  return `<div class="account-modal-tabs" role="toolbar" aria-label="Account actions"><button class="rooms-tab${register ? " is-active" : ""}" id="account-tab-register" type="button" aria-pressed="${register}"><span class="t-label f12">CREATE ACCOUNT</span></button><button class="rooms-tab${register ? "" : " is-active"}" id="account-tab-login" type="button" aria-pressed="${!register}"><span class="t-label f12">SIGN IN</span></button></div>`;
}

function accountUsernameFieldHTML(edit: boolean, register: boolean, account: AccountSummary | null, esc: AccountDialogHost["esc"]) {
  if (edit) return `<label class="account-field"><span class="t-label f12 g-muted">Username</span><input class="field" id="account-username-input" value="${esc(account?.username || "")}" readonly aria-readonly="true" /></label>`;
  return `<label class="account-field" id="account-username-field"><span class="t-label f12 g-muted">Username</span><input class="field" id="account-username-input" name="username" maxlength="16" minlength="3" pattern="[A-Za-z0-9_]{3,16}" autocomplete="username"${register ? ` aria-describedby="account-username-status"` : ""} required placeholder="night_player" />${register ? `<span class="account-username-status t-micro ink-3" id="account-username-status" role="status" aria-live="polite">3–16 letters, numbers, or underscores</span>` : ""}</label>`;
}

function accountDisplayNameFieldHTML(register: boolean, edit: boolean, account: AccountSummary | null, esc: AccountDialogHost["esc"]) {
  if (!register && !edit) return "";
  return `<label class="account-field"><span class="t-label f12 g-muted">Display Name</span><input class="field" id="account-display-input" name="displayName" maxlength="18" autocomplete="nickname" required placeholder="Marlowe" value="${edit ? esc(account?.displayName || "") : ""}" /></label>`;
}

type PrivacyKey = keyof NonNullable<AccountSummary["privacy"]>;
interface PrivacyField {
  key: PrivacyKey;
  name: string;
  title: string;
  fallback: string;
  choices: ReadonlyArray<readonly [string, string]>;
}

const PRIVACY_FIELDS: readonly PrivacyField[] = [
  { key: "history", name: "historyVisibility", title: "Match History", fallback: "friends",
    choices: [["public", "PUBLIC"], ["friends", "FRIENDS"], ["private", "PRIVATE"]] },
  { key: "achievements", name: "achievementsVisibility", title: "Achievements", fallback: "friends",
    choices: [["friends", "FRIENDS"], ["private", "PRIVATE"]] },
  { key: "friendRequests", name: "friendRequestsVisibility", title: "Friend Requests", fallback: "everyone",
    choices: [["everyone", "EVERYONE"], ["friends", "FRIENDS OF FRIENDS"], ["nobody", "NOBODY"]] },
  { key: "roomInvites", name: "roomInvitesVisibility", title: "Room Invites", fallback: "friends",
    choices: [["friends", "FRIENDS"], ["nobody", "NOBODY"]] },
];

function privacyFieldHTML(field: PrivacyField, value: string | undefined): string {
  const selected = field.choices.find(([choice]) => choice === value)?.[0] ?? field.fallback;
  const options = field.choices.map(([choice, label]) => `<option value="${choice}" ${selected === choice ? "selected" : ""}>${label}</option>`).join("");
  return `<label class="account-field"><span class="t-label f12 g-muted">${field.title}</span><select class="setting-select" name="${field.name}">${options}</select></label>`;
}

function accountPrivacyHTML(edit: boolean, account: AccountSummary | null) {
  if (!edit) return "";
  const privacy = account?.privacy ?? {};
  return `<div class="account-privacy-grid">${PRIVACY_FIELDS.map(field => privacyFieldHTML(field, privacy[field.key])).join("")}</div>`;
}

function accountPasswordFieldHTML(edit: boolean, register: boolean) {
  if (edit) return "";
  return `<label class="account-field"><span class="t-label f12 g-muted">Password</span><input class="field" id="account-password-input" name="password" type="password" minlength="8" maxlength="72" autocomplete="${register ? "new-password" : "current-password"}" required placeholder="8 characters minimum" /></label>`;
}

function accountModalHTML(mode: AccountDialogMode, account: AccountSummary | null, { esc, closeButtonHTML }: AccountDialogHost) {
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

function accountFocusTarget(mode: AccountDialogMode) {
  if (mode === "edit") return "#account-display-input";
  return "#account-username-input";
}

function accountSubmitEventName(mode: AccountDialogMode): AccountSubmitEvent {
  if (mode === "register") return "account-register";
  if (mode === "edit") return "account-update";
  return "account-login";
}

type UsernameStatus = "available" | "taken" | "invalid" | "checking";

function updateUsernameStatus(
  input: HTMLInputElement | null, status: HTMLElement | null, kind: UsernameStatus, message: string,
) {
  if (!status) return;
  status.classList.remove("is-checking", "is-available", "is-taken", "is-invalid");
  status.classList.add(`is-${kind}`);
  status.textContent = message;
  input?.setAttribute("aria-invalid", String(kind === "taken" || kind === "invalid"));
  input?.setAttribute("aria-busy", String(kind === "checking"));
}

type UsernameReading = { kind: UsernameStatus; message: string; available: boolean | null };

function interpretUsernameCheck(response: Ack): UsernameReading {
  if (!response?.success) return {
    kind: "checking", message: "[·] Could not check now. The server will verify it on submit.", available: null,
  };
  if (response.available) return {
    kind: "available", message: "[OK] Username is available.", available: response.available === true,
  };
  return {
    kind: response.reason === "invalid" ? "invalid" : "taken",
    message: `[X] ${response.message || "That username is already taken."}`, available: false,
  };
}

function usernameInputError(value: string): string | null {
  if (!value) return "[!] Enter a username to check.";
  if (!ACCOUNT_USERNAME_RE.test(value)) return "[!] Use 3–16 letters, numbers, or underscores.";
  return null;
}

interface UsernameAvailabilityOptions {
  input: HTMLInputElement | null;
  status: HTMLElement | null;
  mode: AccountDialogMode;
  emit: AccountDialogHost["emitAccountRequest"];
  onReadingChanged(): void;
}

function createAvailabilityCheck({ input, status, mode, emit, onReadingChanged }: UsernameAvailabilityOptions) {
  let timer: number | undefined;
  let epoch = 0;
  let available: boolean | null = mode !== "register";
  let pending = false;

  function show(reading: UsernameReading) {
    available = reading.available;
    updateUsernameStatus(input, status, reading.kind, reading.message);
  }

  function settle(response: Ack, value: string, version: number) {
    if (version !== epoch || input?.value.trim() !== value) return;
    pending = false;
    show(interpretUsernameCheck(response));
    onReadingChanged();
  }

  function clearCheck() {
    clearTimeout(timer);
    epoch += 1;
  }

  function check() {
    if (mode !== "register" || !input || !status) return;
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

type UsernameGateRequest = {
  readonly mode: AccountDialogMode;
  readonly preview: boolean;
  readonly query: <T extends HTMLElement = HTMLElement>(selector: string) => T | null;
  readonly currentMode: () => AccountDialogMode;
  readonly entryPending: () => boolean;
  readonly emit: AccountDialogHost['emitAccountRequest'];
};
type UsernameSubmitContext = {
  readonly mode: AccountDialogMode;
  readonly preview: boolean;
  readonly currentMode: AccountDialogMode;
  readonly entryPending: boolean;
  readonly checks: ReturnType<typeof createAvailabilityCheck>;
  readonly setDisabled: (disabled: boolean) => void;
};

function registrationCheckBlocksSubmit(mode: AccountDialogMode, checks: ReturnType<typeof createAvailabilityCheck>) {
  if (mode !== 'register') return false;
  if (checks.pending()) return true;
  return checks.availability() === false;
}

function syncUsernameGateSubmit(context: UsernameSubmitContext) {
  if (!context.preview) {
    if (context.mode !== 'register') return;
  }
  const entryPending = context.preview && context.entryPending;
  context.setDisabled(entryPending || registrationCheckBlocksSubmit(context.mode, context.checks));
}

function restoreUsernameGateSubmit(context: UsernameSubmitContext) {
  if (context.preview) {
    syncUsernameGateSubmit(context);
    return;
  }
  context.setDisabled(registrationCheckBlocksSubmit(context.currentMode, context.checks));
}

function createUsernameGate(request: UsernameGateRequest): UsernameGate {
  const { mode, preview, query, emit } = request;
  const usernameInput = query<HTMLInputElement>('#account-username-input');
  const usernameStatus = query('#account-username-status');
  const accountForm = query<HTMLFormElement>('#account-form');
  const submit = accountForm?.querySelector<HTMLButtonElement>('button[type=submit]');
  const setSubmitDisabled = (disabled: boolean) => { if (submit) submit.disabled = disabled; };
  let checks!: ReturnType<typeof createAvailabilityCheck>;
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
      if (error) error.textContent = message;
    },
    focusUsername: () => usernameInput?.focus({ preventScroll: true }),
    installSubmit: onSubmit => accountForm?.addEventListener('submit', onSubmit),
  };
}

export function createAccountDialog(host: AccountDialogHost) {
  const {
    hasClientRenderer, renderClientSlot, openSurface, closeSurface, focusSurface, setSurfaceReturnFocus,
    emitAccountRequest, beginAccountAuthTransition, getAccountAuthGeneration, updateAccountFromResponse,
  } = host;
  const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector);
  let accountModalMode: AccountDialogMode = "register";

  function accountSubmitSuccessMessage(mode: AccountDialogMode = accountModalMode) {
    if (mode === "register") return "Account created. Your identity is saved.";
    if (mode === "edit") return "Account name updated.";
    return "Signed in. Your identity is ready.";
  }

  function editPrivacyPayload(fields: FormFields): AccountFormData {
    const { historyVisibility: history, achievementsVisibility: achievements, friendRequestsVisibility: friendRequests, roomInvitesVisibility: roomInvites, ...rest } = fields;
    return { ...rest, privacy: { history, achievements, friendRequests, roomInvites } };
  }

  // Only the opt-in form shares this one pending submit across its native
  // remounts. The stock renderer keeps its existing submit/focus contract.
  let accountEntryView: EntryView | null = null;
  let accountEntryRequestPending = false;

  function currentAccountEntry(gate: UsernameGate) {
    return accountEntryView?.active && accountEntryView.gate === gate && accountEntryView.target.isConnected;
  }



  function markTakenIfRejected(response: Ack, gate: UsernameGate, mode: AccountDialogMode) {
    if (mode !== "register") return;
    const error = String(response?.error || "");
    if (!/already taken/i.test(error)) return;
    gate.markUsernameTaken();
  }

  function accountSubmitFailure(response: Ack, gate: UsernameGate, mode: AccountDialogMode) {
    const message = response?.error || "Account action failed.";
    gate.setError(message);
    markTakenIfRejected(response, gate, mode);
    host.announceActionStatus(message, $("#account-form-error"));
    gate.restoreSubmitDisabled();
  }

  function accountSubmitAck(response: Ack, gate: UsernameGate, mode: AccountDialogMode = accountModalMode) {
    if (!response?.success) {
      accountSubmitFailure(response, gate, mode);
      return;
    }
    updateAccountFromResponse(response);
    closeAccountModal();
    if (gate.preview) host.notice("ACCOUNT", accountSubmitSuccessMessage(mode));
    else host.notice("ACCOUNT", accountSubmitSuccessMessage());
  }

  function registrationBlocked(gate: UsernameGate, mode: AccountDialogMode): boolean {
    if (mode !== "register") return false;
    const unavailable = gate.availability() === false;
    if (!unavailable && !gate.pending()) return false;
    const message = unavailable
      ? "Choose an available username before creating your account."
      : "Wait for the username availability check to finish.";
    gate.setError(message);
    host.announceActionStatus(message, $("#account-form-error"));
    if (unavailable) gate.focusUsername();
    return true;
  }

  function unlockAccountEntry() {
    accountEntryRequestPending = false;
    accountEntryView?.gate.syncSubmit();
  }

  function submitAccountEntry(eventName: AccountSubmitEvent, payload: AccountFormData, gate: UsernameGate, generation: number) {
    accountEntryRequestPending = true;
    emitAccountRequest(eventName, payload, response => {
      unlockAccountEntry();
      // A reply may authenticate the user normally, but an error from a form
      // they left must not overwrite the error box of the newly opened form.
      if (response?.success || currentAccountEntry(gate)) accountSubmitAck(response, gate, gate.mode);
    }, generation, unlockAccountEntry);
  }

  function accountFormSubmit(event: SubmitEvent, gate: UsernameGate) {
    event.preventDefault();
    if (gate.preview && (accountEntryRequestPending || !currentAccountEntry(gate))) return;
    const form = event.currentTarget;
    if (!(form instanceof HTMLFormElement)) return;
    const mode = gate.preview ? gate.mode : accountModalMode;
    const fields = Object.fromEntries(new FormData(form).entries());
    const payload = mode === "edit" ? editPrivacyPayload(fields) : fields;
    gate.setError("");
    if (registrationBlocked(gate, mode)) return;

    const eventName = accountSubmitEventName(mode);
    gate.setSubmitDisabled(true);
    const generation = mode === "edit" ? getAccountAuthGeneration() : beginAccountAuthTransition();
    if (gate.preview) submitAccountEntry(eventName, payload, gate, generation);
    else emitAccountRequest(eventName, payload, response => accountSubmitAck(response, gate), generation, () => gate.restoreSubmitDisabled());
  }

  let editFieldRoots: Element[] = [];

  function releaseAccountEditFields() {
    for (const root of editFieldRoots) renderClientSlot("accountEditField", root, null);
    editFieldRoots = [];
  }

  function renderAccountEditFields(card: HTMLElement) {
    if (!hasClientRenderer("accountEditField")) return;
    const account = host.getAccount();
    for (const [kind, selector] of [["username", "#account-username-input"], ["displayName", "#account-display-input"]] as const) {
      const target = card.querySelector(selector)?.closest("label");
      if (target && renderClientSlot("accountEditField", target, { kind, value: account?.[kind] || "" })) editFieldRoots.push(target);
    }
  }

  function releaseAccountEntry(view = accountEntryView) {
    if (!view) return;
    if (accountEntryView === view) accountEntryView = null;
    if (view.releaseTimer !== null) clearTimeout(view.releaseTimer);
    view.gate.cancelCheck();
    renderClientSlot("accountEntry", view.target, null);
  }

  function mountAccountEntry(card: HTMLElement, mode: AccountDialogMode) {
    if ((mode !== "register" && mode !== "login") || !hasClientRenderer("accountEntry")) return null;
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

  function openAccountModal(mode: AccountDialogMode = "register", trigger: HTMLElement | null = null) {
    accountModalMode = mode;
    const card = $("#account-card");
    if (!card) return;
    if (trigger instanceof HTMLElement && !trigger.closest("#account-modal")) setSurfaceReturnFocus(trigger);
    releaseAccountEditFields();
    releaseAccountEntry();
    const entryTarget = mountAccountEntry(card, mode);
    if (!entryTarget) card.innerHTML = accountModalHTML(mode, host.getAccount(), host);
    if (mode === "edit") renderAccountEditFields(card);
    openSurface("#account-modal", accountFocusTarget(mode));
    $("#account-modal-close")?.addEventListener("click", closeAccountModal);
    $("#account-tab-register")?.addEventListener("click", () => openAccountModal("register"));
    $("#account-tab-login")?.addEventListener("click", () => openAccountModal("login"));
    const gate = createUsernameGate({ mode, preview: Boolean(entryTarget), query: $, currentMode: () => accountModalMode, entryPending: () => accountEntryRequestPending, emit: emitAccountRequest });
    if (entryTarget) accountEntryView = { target: entryTarget, gate, active: true, releaseTimer: null };
    gate.installCheck();
    if (entryTarget) gate.syncSubmit();
    gate.installSubmit((event) => accountFormSubmit(event, gate));
    focusSurface("#account-modal", accountFocusTarget(mode));
  }

  function closeAccountModal() {
    closeSurface("#account-modal");
    const view = accountEntryView;
    if (!view?.active) return;
    view.active = false;
    view.gate.cancelCheck();
    const password = view.target.querySelector<HTMLInputElement>("#account-password-input");
    if (password) password.value = "";
    // Do not unmount the preview card during its existing exit animation.
    if ($("#account-modal")?.classList.contains("is-closing")) {
      view.releaseTimer = setTimeout(() => releaseAccountEntry(view), host.modalExitMs + 60);
    } else releaseAccountEntry(view);
  }

  return { openAccountModal, closeAccountModal };
}

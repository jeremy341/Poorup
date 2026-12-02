// HOME ENTRY BINDINGS: the join-a-table form, room-code and nickname sanitising inputs, and the
// guest-alias editor. They only mutate state.alias via the shared profile helpers. Opening the
// parlor and closing the rooms modal are injected by the entry module (they live in the rooms/lobby cluster).
import { $ } from "./clientDom.js";
import { hasClientRenderer } from "./clientRenderer.js";
import { configureRoomJoinView, updateRoomJoinView } from "./clientRoomJoinView.js";
import { state } from "./clientState.js";
import { saveGuestAlias } from "./clientSanitize.js";
import { applyProfileToHomeUI, renderGuestAliasField } from "./clientProfileRender.js";

let host = { closeRoomsModal: noop, enterParlor: noop };

function noop() {}

function setJoinError(message) {
  if (updateRoomJoinView({ error: message })) return;
  const error = $("#join-form-error");
  if (error) error.textContent = message;
}

function joinNicknameValue(nickname) {
  const display = state.account?.account?.displayName || nickname || "";
  return String(display).trim().toUpperCase().replace(/[^A-Z0-9 _-]/g, "").slice(0, 12);
}

function resolveJoinCode(value) {
  const codeInput = $("#room-join");
  const code = String(value || "").trim().toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(code)) {
    setJoinError("ENTER A 6-CHARACTER ROOM CODE.");
    codeInput?.focus({ preventScroll: true });
    return null;
  }
  return code;
}

function resolveJoinNickname(value) {
  const nicknameInput = $("#join-nickname");
  const nickname = joinNicknameValue(value);
  if (!nickname) {
    setJoinError("ENTER THE PLAYER NAME FOR THIS ROOM.");
    nicknameInput?.focus({ preventScroll: true });
    return null;
  }
  return nickname;
}

function commitJoinAlias(nickname) {
  if (state.account?.account) state.alias = state.account.account.displayName;
  else state.alias = saveGuestAlias(nickname);
  applyProfileToHomeUI();
}

function submitRoomJoin(roomCode, playerName) {
  const code = resolveJoinCode(roomCode);
  if (!code) return;
  const nickname = resolveJoinNickname(playerName);
  if (!nickname) return;
  setJoinError("");
  commitJoinAlias(nickname);
  // The modal stays open through the server ack: a failed join keeps the
  // entered code and name in place, with focus held near the error. The
  // success path leaves the home view (and the modal) behind.
  host.enterParlor(code);
}

function onJoinFormSubmit(event) {
  event.preventDefault();
  submitRoomJoin($("#room-join")?.value, $("#join-nickname")?.value);
}

function onRoomJoinInput(event) {
  const cleaned = String(event.target.value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  event.target.value = cleaned.slice(0, 6);
  const error = $("#join-form-error");
  if (!error) return;
  if (cleaned.length > 6) {
    error.textContent = "PASTED ROOM CODE MUST BE 6 CHARACTERS. EXTRA CHARACTERS REMOVED.";
    return;
  }
  if (error.textContent) {
    error.textContent = "";
    event.target.removeAttribute("aria-invalid");
  }
}

function onJoinNicknameInput(event) {
  event.target.value = event.target.value.toUpperCase().replace(/[^A-Z0-9 _-]/g, "").slice(0, 12);
  const error = $("#join-form-error");
  if (error) error.textContent = "";
}

function onHomeAliasSubmit(event) {
  event.preventDefault();
  const input = $("#home-alias");
  state.alias = saveGuestAlias(input?.value || "");
  renderGuestAliasField(state.alias ? "" : "CREATE AN ALIAS BEFORE JOINING A TABLE.");
  if (state.alias) $("#open-join-btn")?.focus({ preventScroll: true });
}

function onHomeAliasInput(event) {
  state.alias = String(event.target.value || "").toUpperCase().replace(/[^A-Z0-9 _-]/g, "").slice(0, 12);
  event.target.value = state.alias;
  saveGuestAlias(state.alias);
  renderGuestAliasField("");
  applyProfileToHomeUI();
}

export function bindHomeEntry(hooks) {
  host = { ...host, ...hooks };
  if (hasClientRenderer("roomJoin")) configureRoomJoinView(submitRoomJoin);
  else {
    $("#join-form")?.addEventListener("submit", onJoinFormSubmit);
    $("#room-join")?.addEventListener("input", onRoomJoinInput);
    $("#join-nickname")?.addEventListener("input", onJoinNicknameInput);
  }
  $("#home-alias-form")?.addEventListener("submit", onHomeAliasSubmit);
  $("#home-alias")?.addEventListener("input", onHomeAliasInput);
}

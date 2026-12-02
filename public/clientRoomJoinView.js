// View-only form projection. Server entry and retry semantics stay in the
// existing lobby controller. The React renderer alone writes form children.
import { $ } from "./clientDom.js";
import { hasClientRenderer, renderClientSlot } from "./clientRenderer.js";

let model = {
  code: "",
  nickname: "",
  signedIn: false,
  pending: false,
  buttonText: "Join Room",
  error: "",
  invalidCode: false,
};
let submitJoin = () => {};

export function configureRoomJoinView(submit) {
  submitJoin = submit;
}

function codeCharacters(text) {
  return String(text || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function onCode(text) {
  const clean = codeCharacters(text);
  updateRoomJoinView({
    code: clean.slice(0, 6),
    ...(clean.length > 6 ? { error: "PASTED ROOM CODE MUST BE 6 CHARACTERS. EXTRA CHARACTERS REMOVED." }
      : model.error ? { error: "", invalidCode: false } : {}),
  });
}

function onNickname(text) {
  updateRoomJoinView({
    nickname: text.toUpperCase().replace(/[^A-Z0-9 _-]/g, "").slice(0, 12),
    error: "",
  });
}

export function paintReactJoinPanel(account, alias) {
  if (!hasClientRenderer("roomJoin")) return false;
  return updateRoomJoinView({
    code: codeCharacters(model.code).slice(0, 6),
    nickname: account ? account.displayName : model.nickname || alias || "",
    signedIn: Boolean(account),
    error: "",
  });
}

export function updateRoomJoinView(changes) {
  if (!hasClientRenderer("roomJoin")) return false;
  model = { ...model, ...changes };
  return renderClientSlot("roomJoin", $("#rooms-panel-join"), {
    ...model, onCode, onNickname, onSubmit: submitJoin,
  });
}

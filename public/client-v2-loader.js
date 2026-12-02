import { mountDesktopHeaders } from "./clientDesktopShell.js";
import { installClientRenderers } from "./clientRenderer.js";
import { roomIngress } from "./clientRoomProjection.js";

const STORAGE_KEY = "poorup.client.preview";
const LOOPBACK = /^(?:localhost|(?:127(?:\.\d{1,3}){3})|\[::1\]|::1)$/;

function rememberPreview() {
  const choice = new URLSearchParams(location.search).get("client");
  let value = choice;
  try {
    if (choice === "react" || choice === "legacy") window.sessionStorage.setItem(STORAGE_KEY, choice);
    else value = window.sessionStorage.getItem(STORAGE_KEY);
  } catch {
    // The explicit query still works if Safari/private mode denies storage.
  }
  return value === "react";
}

async function start() {
  let renderer = "legacy";
  if (LOOPBACK.test(location.hostname) && rememberPreview()) {
    try {
      const { clientRenderers, createRoomProjectionDispatch, sendCoreGameCommand } = await import("./client-v2-dist/entry.js");
      installClientRenderers(clientRenderers);
      mountDesktopHeaders();
      // An older cached preview bundle still has the original raw receiver.
      if (createRoomProjectionDispatch) roomIngress.install(createRoomProjectionDispatch, sendCoreGameCommand);
      renderer = "react";
    } catch (error) {
      // A stale local preview or missing bundle must not strand the game.
      console.warn("Poorup React preview could not start; using the original client.", error);
    }
  }
  await import("./main.js");
  document.documentElement.dataset.poorupClient = renderer;
}

// Module imports are asynchronous here. Keep the unbound shell from accepting
// a first click before its transport and form handlers exist.
const shell = document.body;
shell.inert = true;
try {
  await start();
} finally {
  shell.inert = false;
}

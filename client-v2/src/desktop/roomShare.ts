// Copies the private room code via the async clipboard, or the existing
// hidden-textarea fallback, without involving navigation or the room server.
interface RoomShareHost {
  readonly state: { readonly roomVisibility?: string; readonly roomCode?: unknown };
  getDocument(): Pick<Document, "createElement" | "body" | "execCommand">;
  getClipboard(): Pick<Clipboard, "writeText"> | undefined;
  getBadge(): HTMLElement | null;
  announceSystemLine(text: string): void;
  schedule(run: () => void, delay: number): void;
}

export function createRoomShare({ state, getDocument, getClipboard, getBadge, announceSystemLine, schedule }: RoomShareHost) {
  function legacyCopy(code: string) {
    const document = getDocument();
    const helper = document.createElement("textarea");
    helper.value = code;
    helper.setAttribute("readonly", "");
    helper.style.position = "fixed";
    helper.style.opacity = "0";
    document.body.appendChild(helper);
    helper.select();
    try { return document.execCommand("copy"); } catch { return false; } finally { helper.remove(); }
  }

  async function clipboardCopy(code: string) {
    const clipboard = getClipboard();
    if (!clipboard?.writeText) return false;
    try {
      await clipboard.writeText(code);
      return true;
    } catch {
      return false;
    }
  }

  function announceRoomCopy(code: string, copied: boolean) {
    const badge = getBadge();
    if (!copied) {
      announceSystemLine("ROOM CODE COULD NOT BE COPIED");
      return;
    }
    announceSystemLine(`ROOM CODE ${code} COPIED`);
    badge?.classList.add("is-copied");
    schedule(() => badge?.classList.remove("is-copied"), 1000);
  }

  return async function copyRoomCode() {
    if (state.roomVisibility === "public") return;
    const code = String(state.roomCode || "").trim().toUpperCase();
    if (!code) return;
    const copied = (await clipboardCopy(code)) || legacyCopy(code);
    announceRoomCopy(code, copied);
  };
}

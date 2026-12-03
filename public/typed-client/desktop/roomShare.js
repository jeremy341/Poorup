export function createRoomShare({ state, getDocument, getClipboard, getBadge, announceSystemLine, schedule }) {
    function legacyCopy(code) {
        const document = getDocument();
        const helper = document.createElement("textarea");
        helper.value = code;
        helper.setAttribute("readonly", "");
        helper.style.position = "fixed";
        helper.style.opacity = "0";
        document.body.appendChild(helper);
        helper.select();
        try {
            return document.execCommand("copy");
        }
        catch {
            return false;
        }
        finally {
            helper.remove();
        }
    }
    async function clipboardCopy(code) {
        const clipboard = getClipboard();
        if (!clipboard?.writeText)
            return false;
        try {
            await clipboard.writeText(code);
            return true;
        }
        catch {
            return false;
        }
    }
    function announceRoomCopy(code, copied) {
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
        if (state.roomVisibility === "public")
            return;
        const code = String(state.roomCode || "").trim().toUpperCase();
        if (!code)
            return;
        const copied = (await clipboardCopy(code)) || legacyCopy(code);
        announceRoomCopy(code, copied);
    };
}

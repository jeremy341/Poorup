// Generated from client-ts/client-v2-loader.ts. Do not edit directly.
import { installClientRenderers } from "./clientRenderer.js";
import { roomIngress } from "./clientRoomProjection.js";
import { bootDesktop, desktopRenderer, startLocalPreviews } from "./typed-client/desktop/boot.js";
import { mountDesktopHeaders } from "./typed-client/desktop/headers.js";
const page = document.documentElement;
const warn = (message, error) => console.warn(message, error);
const renderer = await bootDesktop({
    shell: document.body,
    chooseRenderer: () => desktopRenderer({
        hostname: location.hostname,
        search: location.search,
        pageDefault: page.dataset.poorupClientDefault,
        getSessionStorage: () => window.sessionStorage,
    }),
    activateReact: async () => {
        const { clientRenderers, createRoomProjectionDispatch, sendCoreGameCommand } = await import("./client-v2-dist/entry.js");
        if (typeof clientRenderers?.pageHeader !== "function" || typeof clientRenderers.gameRoomHeader !== "function") {
            throw new TypeError("React bundle is missing the desktop renderer contract");
        }
        // A cached preview may provide the original receiver only. Reject a bad
        // partial export before changing anything in the document or registry.
        if (createRoomProjectionDispatch != null && typeof createRoomProjectionDispatch !== "function") {
            throw new TypeError("React bundle is missing the room projection contract");
        }
        mountDesktopHeaders(document, clientRenderers);
        installClientRenderers(clientRenderers);
        if (createRoomProjectionDispatch) {
            // The generated JS facade infers only the default null from install's
            // optional argument. Use the same typed decoder and command contracts
            // the bundle exports, while retaining the existing singleton.
            roomIngress.install(createRoomProjectionDispatch, sendCoreGameCommand);
        }
    },
    bindApplication: async () => { await import("./main.js"); },
    markReady: (actual) => { page.dataset.poorupClient = actual; },
    warn,
});
void startLocalPreviews(renderer, {
    hostname: location.hostname,
    search: location.search,
    activateParlor: async () => {
        const { activateLocalParlorPreview } = await import("./design-v2/preview-loader.js");
        return activateLocalParlorPreview();
    },
    activateDice: async () => {
        const { mountLocalDicePreview } = await import("./dice/legacy-preview.js");
        mountLocalDicePreview({ replaceHud: true });
    },
    warn,
});

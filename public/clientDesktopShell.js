// Generated from client-entry/clientDesktopShell.ts. Run npm run build:typed-clients.
// Browser composition for the established desktop page-header slot.
import { hasClientRenderer, renderClientSlot } from "./clientRenderer.js";
import { createHeaderNavigation } from "./typed-client/desktop/headers.js";
export const { updateDesktopNavigation, updateDesktopHomeTab } = createHeaderNavigation({
    getDocument: () => document,
    isRendered: () => hasClientRenderer('pageHeader'),
    paintHeader: (node, model) => renderClientSlot('pageHeader', node, model),
});

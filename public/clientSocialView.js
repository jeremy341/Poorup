// Browser composition for both checked Social renderers.
import { esc } from "./clientDom.js";
import { hasClientRenderer, renderClientSlot } from "./clientRenderer.js";
import { state } from "./clientState.js";
import { friendRequestPending } from "./clientSocialRuntime.js";
import { surfaceCard, tableReturnBarHTML, socialFriendRowView, socialPlayerRowHTML } from "./clientSharedSurfaceBits.js";
import { createSocialView } from "./typed-client/desktop/socialView.js";

export { socialGuestGateHTML } from "./typed-client/desktop/socialView.js";
export const { renderSocialSurface, socialSnapshotHasRows } = createSocialView({
  state,
  getDocument: () => document,
  escape: esc,
  surfaceCard,
  tableReturnBarHTML,
  friendRequestPending,
  socialFriendRowView,
  socialPlayerRowHTML,
  hasSurfaceRenderer: () => hasClientRenderer("socialSurface"),
  renderSurface: (card, model) => renderClientSlot("socialSurface", card, model),
});

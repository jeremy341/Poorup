// Generated from client-entry/clientRankingsView.ts. Run npm run build:typed-clients.
// Browser composition for the checked Rankings presentation.
import { esc } from "./clientDom.js";
import { avatarFaceView, avatarHTML } from "./clientSprites.js";
import { hasClientRenderer, renderClientSlot } from "./clientRenderer.js";
import { state } from "./clientState.js";
import { mountResponsiveRankingControls } from "./clientResponsiveSocialSurfaces.js";
import { surfaceCard, tableReturnBarHTML } from "./clientSharedSurfaceBits.js";
import { RANKING_LABELS, RANKING_ORDER, normalizeRankingMetric, leaderboardCurrentRows } from "./clientRankingModel.js";
import { createRankingsView } from "./typed-client/desktop/rankingsView.js";
export const { rankingMetricNavigationHTML, renderRankingsSurface } = createRankingsView({
    state, getDocument: () => document, escape: esc, avatarFaceView, avatarHTML, hasClientRenderer, renderClientSlot,
    mountResponsiveRankingControls, surfaceCard, tableReturnBarHTML,
}, { RANKING_LABELS, RANKING_ORDER, normalizeRankingMetric, leaderboardCurrentRows });

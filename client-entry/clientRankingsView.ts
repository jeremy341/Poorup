// Browser composition for the checked Rankings presentation.
import { esc } from "./clientDom.js";
import { avatarFaceView, avatarHTML } from "../client-ts/clientSprites.js";
import { hasClientRenderer, renderClientSlot } from "../public/clientRenderer.js";
import { state } from "./clientState.js";
import { mountResponsiveRankingControls } from "../client-ts/clientResponsiveSocialSurfaces.js";
import { surfaceCard, tableReturnBarHTML } from "../client-ts/clientSharedSurfaceBits.js";
import { RANKING_LABELS, RANKING_ORDER, normalizeRankingMetric, leaderboardCurrentRows } from "./clientRankingModel.js";
import { createRankingsView } from "../client-v2/src/desktop/rankingsView.js";

export const { rankingMetricNavigationHTML, renderRankingsSurface } = createRankingsView({
  state, getDocument: () => document, escape: esc, avatarFaceView, avatarHTML, hasClientRenderer, renderClientSlot,
  mountResponsiveRankingControls, surfaceCard, tableReturnBarHTML,
}, { RANKING_LABELS, RANKING_ORDER, normalizeRankingMetric, leaderboardCurrentRows });

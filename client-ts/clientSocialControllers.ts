// SOCIAL OPENERS: the view-switching entry points that render a surface, focus
// it and kick off its server fetch, for both full pages and in-game modals.
import { $ } from "./clientDom.js";
import { state } from "./clientState.js";
import { openSurface } from "./clientSurfaces.js";
import { socialHost } from "./clientSocialRuntime.js";
import { focusSocialPage, focusRankingsPage } from "./clientSharedSurfaceBits.js";
import { renderSocialSurface } from "./clientSocialView.js";
import { renderRankingsSurface } from "./clientRankingsView.js";
import { normalizeRankingMetric, normalizeRankingScope } from "./clientRankingModel.js";
import { renderRulesSurface, rulesSectionById } from "./clientRulesView.js";
import { renderPlayerSurface, publicPlayerAck } from "./clientPlayerView.js";
import { socialFetchAndRender, requestLeaderboardSnapshot } from "./clientSocialData.js";

import { createSocialPage } from "./typed-client/desktop/socialState.js";

interface SelectedCard {
  readonly id?: string;
  readonly accountId?: string;
  readonly accountLinked?: boolean;
  readonly roomPlayerId?: string;
  readonly displayName?: string;
  readonly color?: string;
}

type PlayerLookup = { readonly roomPlayerId: string } | { readonly accountId: string };
interface SocialNavigationHost {
  showView(view: "social" | "rankings" | "rules"): void;
  emitServer(event: "get-public-player-card", lookup: PlayerLookup, acknowledge: typeof publicPlayerAck): void;
}

// Only the two navigation calls are used here; identity gating and snapshot
// acknowledgement still live with the existing Social and Player ports.
const currentHost: () => SocialNavigationHost = socialHost;
const cards: { readonly players: readonly (SelectedCard & { readonly serverId?: string })[]; selectedPlayer: SelectedCard | null } = state;

export const openSocialSurface: (tab?: string) => void = createSocialPage({
  state, showView: (view: "social") => currentHost().showView(view), renderSocialSurface, focusSocialPage,
  requestSocialData: socialFetchAndRender,
});

export function openInGameSocialSurface(kind: string) {
  if (!["setup", "lobby", "playing"].includes(state.phase)) return false;
  if (kind === "rankings") {
    renderRankingsSurface("#rankings-card");
    openSurface("#rankings-modal", "#rankings-close");
    requestLeaderboardSnapshot("#rankings-card");
  } else if (kind === "social") {
    renderSocialSurface("#social-card");
    openSurface("#social-modal", "#social-close");
    socialFetchAndRender("#social-card");
  } else {
    return false;
  }
  return true;
}

export function openRankingsSurface(metric: unknown = "wins", scope: unknown = state.leaderboard.scope || "all") {
  state.leaderboard.metric = normalizeRankingMetric(metric);
  state.leaderboard.scope = normalizeRankingScope(scope);
  state.leaderboard.page = 0;
  currentHost().showView("rankings");
  renderRankingsSurface("#rankings-page-content");
  focusRankingsPage();
  requestLeaderboardSnapshot("#rankings-page-content");
}

export function openRulesSurface(section = "start-here") {
  state.rulesSection = rulesSectionById(section).id;
  currentHost().showView("rules");
  renderRulesSurface("#rules-page-content");
  requestAnimationFrame(() => {
    const target = $("#rules-book-page-scroll");
    const heading = $("#rules-book-page-heading");
    if (!target) return;
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    target.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
    heading?.focus({ preventScroll: true });
  });
}

export function openPlayerSurface(playerId?: string) {
  const player = cards.players.find((candidate) => String(candidate.serverId || candidate.id) === String(playerId));
  cards.selectedPlayer = player ? { ...player } : { id: playerId, accountId: playerId, displayName: "PLAYER", color: "#cfa75f" };
  state.selectedPlayerRelationship = "none";
  state.selectedPlayerView = "profile";
  state.selectedPlayerHistory = null;
  state.selectedPlayerHistoryScope = "all";
  renderPlayerSurface();
  openSurface("#player-modal", "#player-modal-close");
  const selected = cards.selectedPlayer;
  if (selected.accountLinked && selected.roomPlayerId) {
    currentHost().emitServer("get-public-player-card", { roomPlayerId: selected.roomPlayerId }, publicPlayerAck);
  } else if (selected.accountId) {
    currentHost().emitServer("get-public-player-card", { accountId: selected.accountId }, publicPlayerAck);
  }
}

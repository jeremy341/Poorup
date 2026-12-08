import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import process from "node:process";
import { siteCss } from '../qa/support/siteSource.mjs';

globalThis.window = { matchMedia: () => ({ matches: false }) };
globalThis.document = { querySelector: () => null };
globalThis.localStorage = { getItem: () => null, setItem: () => {} };

const surfaces = await import("./clientSocialSurfaces.js");
// Source assertions cover the whole module family now that the barrel is thin.
const source = [
  "clientSocialSurfaces.js", "clientSocialRuntime.js", "clientSocialToast.js",
  "clientSharedSurfaceBits.js", "clientRankingModel.js", "clientSocialData.js",
  "clientSocialView.js", "typed-client/desktop/socialView.js", "clientRankingsView.js", "clientRulesView.js",
  "clientPlayerView.js", "typed-client/desktop/playerView.js", "clientSocialControllers.js", "typed-client/desktop/rankingsView.js",
].map(name => readFileSync(new URL(`./${name}`, import.meta.url), "utf8")).join("\n");
const rulesSource = readFileSync(new URL("./rulesSections.js", import.meta.url), "utf8");
const responsiveSource = readFileSync(new URL("./clientResponsiveSocialSurfaces.js", import.meta.url), "utf8");
const bindings = ["./clientParlorBindings.js", "./typed-client/desktop/rankingsControls.js"].map(path => readFileSync(new URL(path, import.meta.url), "utf8")).join("\n");
const styles = siteCss();

function check(name, assertion) {
  try {
    assertion();
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}: ${error.message}`);
    process.exitCode = 1;
  }
}

check("rankingArrowNavigationPreservesExistingMetricSnapshots", () => {
  assert.equal(surfaces.RANKING_ORDER.length, 14);
  assert.ok(!surfaces.RANKING_ORDER.includes("patrol"), "Parlor Patrol is disabled");
  for (const metric of surfaces.RANKING_ORDER) assert.ok(surfaces.RANKING_LABELS[metric]);
  const html = surfaces.rankingMetricNavigationHTML("market");
  assert.match(html, /<select class="field" data-ranking-metric>/, "one metric control");
  assert.match(html, /<option value="market" selected>/);
  assert.doesNotMatch(html, /ranking-step|data-ranking-step|ranking-position/, "the prev/next stepper is gone");
  assert.doesNotMatch(source, /RANKING_METRIC_FAMILIES|ranking-family-control/);
});

check("rankingsShowTenRowsPerPageWithoutDroppingTheFullSnapshot", () => {
  const allRows = Array.from({ length: 23 }, (_, index) => ({ index }));
  assert.equal(surfaces.RANKING_PAGE_SIZE, 10);
  assert.deepEqual(surfaces.rankingsPageSlice(allRows, 0), {
    rows: allRows.slice(0, 10), total: 23, page: 0, pageCount: 3, start: 0,
  });
  assert.deepEqual(surfaces.rankingsPageSlice(allRows, 1), {
    rows: allRows.slice(10, 20), total: 23, page: 1, pageCount: 3, start: 10,
  });
  assert.deepEqual(surfaces.rankingsPageSlice(allRows, 99), {
    rows: allRows.slice(20), total: 23, page: 2, pageCount: 3, start: 20,
  });
  assert.match(source, /data-ranking-page="-1"/);
  assert.match(source, /data-ranking-page="1"/);
  assert.match(bindings, /data-ranking-page/);
});

check("sharedHistoryShowsNotRecordedForSparseLegacyFields", () => {
  const html = surfaces.playerHistoryHTML([{
    completedAt: "2024-01-01T00:00:00.000Z"
  }], { accountId: "target" });
  assert.match(html, /RESULT NOT RECORDED/);
  assert.match(html, /NOT RECORDED PLAYERS/);
  assert.match(html, /NOT RECORDED DEEDS/);
  assert.match(html, /NOT RECORDED EVENTS/);
  assert.match(html, /NOT RECORDED COMBOS/);
  assert.doesNotMatch(html, /ROUND COMPLETE|0 PLAYERS|0 DEEDS|0 EVENTS|0 COMBOS/);

  const recorded = surfaces.playerHistoryHTML([{
    participants: [{ isViewedPlayer: true, finalPlacement: 2, propertyCount: 0 }],
    globalEvents: [],
    eventCombinations: []
  }], { accountId: "target" });
  assert.match(recorded, /PLACE 2/);
  assert.match(recorded, /0 DEEDS/);
  assert.match(recorded, /1 PLAYERS/);
  assert.match(recorded, /0 EVENTS/);
  assert.match(recorded, /0 COMBOS/);

  for (const finalPlacement of [null, 0, -1, 1.5, "2"]) {
    const invalidPlacement = surfaces.playerHistoryHTML([{
      participants: [{ isViewedPlayer: true, finalPlacement }]
    }], { accountId: "target" });
    assert.match(invalidPlacement, /RESULT NOT RECORDED/);
    assert.doesNotMatch(invalidPlacement, /PLACE (?:null|0|-1|1\.5|2)/);
  }
});

check("rankingScopesAndSearchRemainAvailable", () => {
  assert.match(source, /\[\["all", "ALL TIME"\], \["month", "30 DAYS"\], \["friends", "FRIENDS"\]\]/);
  assert.match(responsiveSource, /data-ranking-search-form/);
  assert.match(responsiveSource, /data-ranking-search-input/);
  assert.match(source, /data-ranking-scope=/);
});

check("rankingMetricControlStaysKeyboardAccessible", () => {
  const html = surfaces.rankingMetricNavigationHTML("wins");
  assert.equal((html.match(/<select/g) || []).length, 1, "exactly one metric control");
  assert.match(html, /<label class="ranking-metric-picker">/, "the select has a visible label");
  assert.match(styles, /\.ranking-metric-picker select:focus-visible/);
  assert.doesNotMatch(bindings, /focusRankingStep|onRankingStep/, "no stepper handlers remain");
  assert.match(bindings, /focusRankingControl\(surface, "\[data-ranking-metric\]"\)/, "Arrow/Home/End on the stage still move the metric and return focus to the select");
});

check("retiredSeasonSurfacesAndRequestsAreGone", () => {
  assert.equal(typeof surfaces.requestSeason, "undefined");
  assert.equal(typeof surfaces.seasonPanelHTML, "undefined");
  assert.doesNotMatch(source, /get-season|claim-season-reward|Season Ledger|data-season-claim|THIS SEASON|rankings-pane-tab/);
  assert.match(source, /\[\["all", "ALL TIME"\], \["month", "30 DAYS"\], \["friends", "FRIENDS"\]\]/);
});

check("rulesExplainAuctionAndPropertyActionTiming", () => {
  assert.match(rulesSource, /Each valid bid resets the five-second timer/);
  assert.match(rulesSource, /There is no pass action during an auction/);
  assert.match(rulesSource, /build houses and hotels before ending your turn/);
  assert.match(rulesSource, /sell buildings evenly for half their cost on any turn/);
  assert.match(rulesSource, /Mortgaging an owned deed may happen on any turn/);
});

check("sharedHistoryReadsBankruptLikeOwnHistoryAndKeepsMatchNumbers", () => {
  const history = [
    { completedAt: "2026-10-19T12:00:00.000Z", participants: [{ isViewedPlayer: true, finalPlacement: 1 }], globalEvents: [] },
    { completedAt: "2026-10-18T12:00:00.000Z", participants: [{ isViewedPlayer: true, finalPlacement: 4, bankrupt: true }] },
  ];
  const html = surfaces.playerHistoryHTML(history, { accountId: "target" });
  assert.match(html, /is-bankrupt/);
  assert.match(html, /red">BANKRUPT</);
  assert.doesNotMatch(html, /PLACE 4/);
  assert.match(html, /MATCH 02/);
  assert.match(html, /MATCH 01/);
  assert.match(html, /OCT 19, 2026/);
  assert.doesNotMatch(html, /2026-10-19/);
});

check("sharedHistoryLayoutRulesExist", () => {
  assert.match(styles, /\.player-history-main\s*\{[^}]*display:\s*flex/);
  assert.match(styles, /\.player-history-meta\s*\{[^}]*flex-wrap:\s*wrap/);
  assert.match(styles, /\.player-history-row\.is-bankrupt/);
});

function renderInto(id, render) {
  globalThis.requestAnimationFrame = () => 0;
  globalThis.window.addEventListener = () => {};
  const card = { id, innerHTML: "", querySelector: () => null, querySelectorAll: () => [] };
  const previous = globalThis.document.querySelector;
  globalThis.document.querySelector = (selector) => (selector === `#${id}` ? card : null);
  try {
    render(`#${id}`);
  } finally {
    globalThis.document.querySelector = previous;
  }
  return card.innerHTML;
}

const { state } = await import("./clientState.js");
const { RULES_SECTIONS } = await import("./rulesSections.js");

check("rulesRendererKeepsEveryChapterAndAnchorInTheDom", () => {
  state.rulesSection = "start-here";
  const html = renderInto("rules-page-content", surfaces.renderRulesSurface);
  for (const section of RULES_SECTIONS) {
    assert.ok(html.includes(`id="rules-${section.id}"`), `${section.id} keeps its #rules-${section.id} anchor`);
    assert.ok(html.includes(section.title), `${section.id} keeps its chapter title`);
    assert.ok(html.includes(section.summary), `${section.id} keeps its summary`);
  }
  assert.equal((html.match(/<section class="rules-book-section"/g) || []).length, RULES_SECTIONS.length - 1, "every inactive chapter stays in the DOM");
  assert.match(html, /class="rules-book-extra is-hidden"/, "inactive chapters are hidden, not dropped");
  assert.match(html, /id="rules-book-page-heading"/);
  assert.match(html, /id="rules-book-page-scroll"/);
  assert.equal((html.match(/class="rules-article-body"/g) || []).length, 1, "one article body keeps the existing locators unique");
});

check("inGameRankingsAndSocialShareThePageContentAndReturnToTheTable", () => {
  state.roomCode = "UXCAP1";
  const pageRankings = renderInto("rankings-page-content", surfaces.renderRankingsSurface);
  const modalRankings = renderInto("rankings-card", surfaces.renderRankingsSurface);
  const pageSocial = renderInto("social-page-content", surfaces.renderSocialSurface);
  const modalSocial = renderInto("social-card", surfaces.renderSocialSurface);
  // Rankings share their ledger; table Social shares actions in a compact shell.
  for (const marker of ["PARLOR RECORDS", "Global Rankings", "data-ranking-stage", "data-ranking-scope=\"all\"", "data-ranking-metric"]) {
    assert.ok(pageRankings.includes(marker) && modalRankings.includes(marker), marker);
  }
  for (const marker of ["social-network-grid", "data-social-tab=\"friends\"", "data-social-search-form"]) {
    assert.ok(pageSocial.includes(marker) && modalSocial.includes(marker), marker);
  }
  for (const [html, id] of [[modalRankings, "rankings-close"], [modalSocial, "social-close"]]) {
    assert.match(html, new RegExp(`class="table-return-bar"><button class="btn-dark social-close table-return-btn" id="${id}"`));
    assert.match(html, /BACK TO TABLE/);
    assert.match(html, /TABLE STAYS LIVE · ROOM UXCAP1/);
    assert.doesNotMatch(html, />CLOSE</);
  }
  for (const html of [pageRankings, pageSocial]) assert.doesNotMatch(html, /table-return-bar|BACK TO TABLE/);
});

check("ranking loading and error states are explicit in both surfaces", () => {
  const original = { ...state.leaderboard };
  try {
    Object.assign(state.leaderboard, { metric: "wins", scope: "all", page: 0, loading: true, error: "", rows: [], snapshots: {} });
    for (const id of ["rankings-page-content", "rankings-card"]) {
      const loading = renderInto(id, surfaces.renderRankingsSurface);
      assert.match(loading, /class="social-empty ranking-loading" role="status" aria-live="polite"/);
      assert.match(loading, /class="ranking-loading-rows" aria-hidden="true"/);
    }

    Object.assign(state.leaderboard, { loading: false, error: "Rankings are temporarily unavailable." });
    for (const id of ["rankings-page-content", "rankings-card"]) {
      const failed = renderInto(id, surfaces.renderRankingsSurface);
      assert.match(failed, /class="social-empty ranking-error" role="alert"/);
      assert.match(failed, /data-ranking-retry/);
    }
  } finally {
    Object.assign(state.leaderboard, original);
  }
});

check("inGameReturnBarIsPinnedInsideAFixedCardWithInternalScroll", () => {
  const ux = siteCss();
  assert.match(ux, /#rankings-modal \.social-surface-card,\s*#social-modal \.social-surface-card\s*\{[^}]*height:\s*min\(860px/);
  assert.match(ux, /\.table-return-bar\s*\{[^}]*flex-shrink:\s*0/);
  assert.match(ux, /\.table-return-btn\s*\{[^}]*min-height:\s*44px/);
  assert.match(ux, /position:\s*sticky/);
});

check("computerProfilesOpenFromSearchOutsideTheRoomAndNotFromTheCard", () => {
  assert.doesNotMatch(source, /data-player-action="computer-profile"/, "the in-room card no longer offers a computer profile");
  assert.match(bindings, /createSocialActions\(/);
  const actions = readFileSync(new URL("./typed-client/desktop/socialActions.js", import.meta.url), "utf8");
  assert.match(actions, /id\?\.startsWith\("computer:"\)[\s\S]*host\.openComputerProfile\(id\.slice/);
  assert.match(source, /player\.computer/, "search rows mark computer players");
  const adapter = readFileSync(new URL("./clientComputerProfile.js", import.meta.url), "utf8");
  assert.match(adapter, /createComputerProfile\(/, "browser entry uses the checked profile adapter");
  const page = readFileSync(new URL("./typed-client/desktop/computerProfile.js", import.meta.url), "utf8");
  assert.match(page, /get-computer-profile/);
  assert.match(page, /showProfile/, "the page is the normal profile page, not a separate view");
});

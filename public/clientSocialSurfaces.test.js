import assert from "node:assert/strict";
import process from "node:process";

globalThis.window = { matchMedia: () => ({ matches: false }) };
globalThis.document = { querySelector: () => null };
globalThis.localStorage = { getItem: () => null, setItem: () => {} };

const surfaces = await import("./clientSocialSurfaces.js");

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


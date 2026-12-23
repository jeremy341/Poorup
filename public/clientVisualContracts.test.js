import assert from "node:assert/strict";
import { defaultStackOffset, startTileStackOffset } from "./clientBoardStack.js";
import { tileAriaLabel } from "./clientTileLabel.js";
import { createRankingModel } from "./typed-client/desktop/rankingModel.js";
import { createRankingsView } from "./typed-client/desktop/rankingsView.js";

// Visual-layer behaviour that runs without a browser. Browser-measured layout lives in qa/visual-contracts.spec.js.

// The reduced-motion check needs a fake matchMedia before clientDom.js is evaluated.
const reducedMotionListeners = [];
const reducedMotionQuery = { matches: false, addEventListener: (_type, listener) => reducedMotionListeners.push(listener) };
globalThis.window = { matchMedia: () => reducedMotionQuery };
const dom = await import("./clientDom.js");

const checks = [];
function check(name, fn) {
  try { fn(); checks.push({ name, ok: true }); } catch (error) { checks.push({ name, ok: false, error }); }
}

check("stacked tokens on Start stay above the COLLECT / $200 caption and inside the tile", () => {
  for (const [tile, caption, size] of [[88, 0, 30], [74, -6, 26], [120, 10, 30], [60, -2, 22]]) {
    for (let count = 1; count <= 4; count += 1) {
      for (let idx = 0; idx < count; idx += 1) {
        const o = startTileStackOffset({ count, idx, tileWidth: tile, tileHeight: tile, captionTop: caption, pieceSize: size });
        assert.ok(o.y + size / 2 <= caption + 0.5, `tile ${tile} count ${count} idx ${idx}: piece bottom ${o.y + size / 2} below caption ${caption}`);
        assert.ok(o.y - size / 2 >= -tile / 2 - 0.5, `piece top above tile (tile ${tile}, count ${count}, idx ${idx})`);
        assert.ok(Math.abs(o.x) + size / 2 <= tile / 2 + 0.5, `piece leaves tile horizontally (tile ${tile}, count ${count}, idx ${idx})`);
      }
    }
  }
  assert.deepEqual(defaultStackOffset(1, 0), { x: 0, y: 0 });
  assert.deepEqual(defaultStackOffset(3, 1), { x: 11, y: -8 });
});

check("tile accessible names carry owner, buildings and mortgage state", () => {
  const rio = { name: "RIO", price: 60 };
  assert.equal(tileAriaLabel(rio), "RIO, price $60");
  assert.equal(tileAriaLabel({ name: "TREASURE" }), "TREASURE");
  assert.equal(tileAriaLabel(rio, { ownerName: "Cora" }), "RIO, price $60, owned by Cora");
  assert.equal(tileAriaLabel(rio, { ownerName: "Cora", houses: 1 }), "RIO, price $60, owned by Cora, 1 house");
  assert.equal(tileAriaLabel(rio, { ownerName: "Cora", houses: 3, mortgaged: true }), "RIO, price $60, owned by Cora, 3 houses, mortgaged");
  assert.equal(tileAriaLabel(rio, { ownerName: "Cora", hotel: true }), "RIO, price $60, owned by Cora, hotel");
  assert.equal(tileAriaLabel(rio, { ownerName: "  " }), "RIO, price $60");
});

check("reduced motion is read live from matchMedia change events", () => {
  assert.equal(dom.REDUCED_MOTION, false);
  assert.equal(reducedMotionListeners.length, 1, "clientDom subscribes to the media query");
  reducedMotionQuery.matches = true;
  reducedMotionListeners[0]({ matches: true });
  assert.equal(dom.REDUCED_MOTION, true);
  reducedMotionListeners[0]({ matches: false });
  assert.equal(dom.REDUCED_MOTION, false);
});

check("rankings empty state is actionable", () => {
  const state = { leaderboard: { scope: "friends", metric: "wins", page: 0, snapshots: {}, loading: false } };
  const card = { id: "rankings-card", innerHTML: "", querySelector: () => null };
  const model = createRankingModel(() => state.leaderboard, false);
  const view = createRankingsView({
    state, getDocument: () => ({ activeElement: {} }), escape: String,
    avatarFaceView: () => null, avatarHTML: () => "", hasClientRenderer: () => false,
    renderClientSlot: () => false, surfaceCard: () => card,
    tableReturnBarHTML: () => "", mountResponsiveRankingControls() {},
  }, model);
  view.renderRankingsSurface();
  assert.match(card.innerHTML, /data-ranking-scope="all"><span[^>]*>SHOW ALL-TIME RANKINGS/);
  assert.match(card.innerHTML, /Add friends from the Social tab/);
  state.leaderboard.scope = "month";
  view.renderRankingsSurface();
  assert.match(card.innerHTML, /SHOW ALL-TIME RANKINGS/);
  assert.match(card.innerHTML, /Finish a match while signed in/);
  state.leaderboard.scope = "all";
  view.renderRankingsSurface();
  assert.match(card.innerHTML, /Sign in and finish a match/);
  assert.doesNotMatch(card.innerHTML, /SHOW ALL-TIME RANKINGS/);
});

let failed = 0;
for (const result of checks) {
  if (result.ok) console.log(`ok - ${result.name}`);
  else { failed += 1; console.error(`not ok - ${result.name}\n  ${result.error?.message || result.error}`); }
}
if (failed) throw new Error(`${failed} visual contract checks failed`);
console.log(`${checks.length} visual contract checks passed`);

/* global process */
import assert from "node:assert/strict";
import { MUSIC_MANIFEST, resolveThemeTrack, sanitizeThemeId, sanitizeTrackId } from "./clientMusicData.js";

const expected = {
  original: "pondering-the-cosmos",
  spring: "hot-springs-town",
  summer: "summers",
  autumn: "autumn",
  winter: "snowy-village",
  light: "town",
};
assert.deepEqual(MUSIC_MANIFEST.defaults, expected);
for (const [theme, track] of Object.entries(expected)) {
  assert.equal(MUSIC_MANIFEST.themes[theme][0], track, `${theme} keeps its existing main track first`);
  assert.equal(MUSIC_MANIFEST.tracks[track].status, "approved");
}

const fixture = {
  tracks: { sample: { status: "approved" }, demo: { status: "preview" } },
  defaults: { original: "sample", spring: "demo", winter: "missing" },
};
assert.equal(sanitizeThemeId(" autumn ", fixture), "original", "themes match exactly");
assert.equal(sanitizeTrackId("Sample", fixture), null, "track IDs are case-sensitive");
assert.equal(resolveThemeTrack(null, fixture), "sample", "uses the supplied original default");
assert.equal(resolveThemeTrack("spring", fixture), null, "does not fall back past an unapproved theme track");
assert.equal(resolveThemeTrack("winter", fixture), null, "does not invent a missing theme track");
assert.equal(resolveThemeTrack("spring", null), null, "allows a fixture without a catalog");
assert.ok(Object.isFrozen(MUSIC_MANIFEST.tracks["autumn-colors"]));
assert.ok(Object.isFrozen(MUSIC_MANIFEST.themes.autumn));

process.stdout.write("theme music runtime contract: passed\n");

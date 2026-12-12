/* global process */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { MUSIC_MANIFEST, resolveThemeTrack, sanitizeThemeId, sanitizeTrackId } from "./clientMusicData.js";
import { siteCss } from '../qa/support/siteSource.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const index = readFileSync(join(root, "index.html"), "utf8");
const styles = siteCss();
const main = readFileSync(join(root, "main.js"), "utf8");
const player = readFileSync(join(root, "clientMusicPlayer.js"), "utf8");

assert.equal((index.match(/data-music-runtime\b/g) || []).length, 1);
assert.equal((index.match(/data-music-audio=["'](?:a|b)["']/g) || []).length, 2);
assert.doesNotMatch(index, /data-music-box|music-box-panel|clientMusicBoxUi\.js/);
assert.doesNotMatch(styles, /\.music-box\b|music-position-menu|music-volume-popover/);
assert.match(styles, /\.music-runtime[\s\S]*?clip-path:\s*inset\(50%\)/);
assert.match(main, /querySelector\("\[data-music-runtime\]"\)/);
assert.match(main, /__poorupThemeMusicController/);
assert.doesNotMatch(main, /bindMusicBoxIntent|music-box-play|data-music-box/);
assert.match(player, /loop\s*=\s*true/);
assert.match(player, /resolveThemeTrack\(theme, manifest\)/);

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

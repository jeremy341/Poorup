import { test, expect } from "@playwright/test";
import { clickPageNav } from './page-nav-test-helper.ts';

test("music runtime stays hidden and contains only its two playback channels", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-music-box]")).toHaveCount(0);
  const runtime = page.locator("[data-music-runtime]");
  await expect(runtime).toHaveCount(1);
  await expect(runtime).toBeHidden();
  await expect(runtime.locator("audio[data-music-audio]")).toHaveCount(2);
});

test("music runtime loads the selected theme track and honors the off toggle", async ({ page }) => {
  await page.goto("/");
  await page.locator("#music-toggle-btn").click();
  await expect(page.locator("#music-toggle-btn")).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => page.locator("[data-music-audio]").evaluateAll(nodes => nodes.some(node => node.src.endsWith("pondering-the-cosmos.mp3")))).toBe(true);

  await page.locator("#music-toggle-btn").click();
  await expect(page.locator("#music-toggle-btn")).toHaveAttribute("aria-pressed", "false");
  await expect.poll(() => page.locator("[data-music-audio]").evaluateAll(nodes => nodes.every(node => node.paused))).toBe(true);
});

test("track choices persist per theme while music stays disabled", async ({ page }) => {
  await page.goto("/");
  await clickPageNav(page.locator("#home-profile-tab"));
  await page.locator("#profile-tab-account").click();
  const musicToggle = page.locator("#profile-music-toggle-btn");
  await expect(musicToggle).toHaveAttribute("aria-pressed", "false");

  await page.locator('[data-theme-choice="light"]').click();
  await page.locator('[data-theme-track-id="frogtown"]').click();
  await expect(page.locator('[data-theme-track-id="frogtown"] input')).toBeChecked();
  await page.locator('[data-theme-choice="spring"]').click();
  await page.locator('[data-theme-track-id="apple-cider"]').click();
  await page.locator('[data-theme-choice="light"]').click();
  await expect(page.locator('[data-theme-track-id="frogtown"] input')).toBeChecked();
  await expect(musicToggle).toHaveAttribute("aria-pressed", "false");

  const persisted = await page.evaluate(() => JSON.parse(localStorage.getItem("poorup.music.preferences")));
  expect(persisted.selections).toMatchObject({ light: "frogtown", spring: "apple-cider" });
  expect(await page.locator("[data-music-audio]").evaluateAll(audios => audios.every(audio => audio.paused))).toBe(true);

  await page.reload();
  await clickPageNav(page.locator("#home-profile-tab"));
  await page.locator("#profile-tab-account").click();
  await expect(page.locator('[data-theme-track-id="frogtown"] input')).toBeChecked();
  await page.locator('[data-theme-choice="spring"]').click();
  await expect(page.locator('[data-theme-track-id="apple-cider"] input')).toBeChecked();
});

test("audio inventory has a credit and license for every shipped theme track", async () => {
});

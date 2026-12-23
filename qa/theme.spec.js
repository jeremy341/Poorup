import { openApp } from './support/open-app.ts';
import { test, expect } from "@playwright/test";
import { clickPageNav } from './page-nav-test-helper.ts';

async function openThemeChooser(page) {
  await openApp(page, "/");
  await clickPageNav(page.locator("#home-profile-tab"));
  await page.locator("#profile-tab-account").click();
  await expect(page.locator("#theme-choice-grid")).toBeVisible();
}

test.describe("Poorup seasonal worlds", () => {

  test("offers six native radio choices and keeps keyboard focus on the selected world", async ({ page }) => {
    await openThemeChooser(page);
    const choices = page.locator("#theme-choice-grid [data-theme-choice]");
    await expect(choices).toHaveCount(6);
    expect(await page.locator(".theme-choice-art img").evaluateAll((images) => images.map((image) => new URL(image.src).pathname))).toEqual([
      "/assets/themes/original/scene.svg",
      "/assets/themes/spring/scene.svg",
      "/assets/themes/summer/scene.svg",
      "/assets/themes/autumn/scene.svg",
      "/assets/themes/winter/scene.svg",
      "/assets/themes/light/scene.svg",
    ]);
    await expect(choices.first()).toHaveAttribute("type", "radio");
    await expect(choices.first()).toBeChecked();
    await expect(choices.first()).toHaveAttribute("tabindex", "0");
    await expect(choices.nth(1)).toHaveAttribute("tabindex", "-1");
    await choices.first().focus();
    await page.keyboard.press("ArrowRight");
    await expect(choices.nth(1)).toBeChecked();
    await expect(choices.nth(1)).toHaveAttribute("aria-checked", "true");
    await expect(choices.nth(1)).toBeFocused();
    await expect(page.locator("body")).toHaveAttribute("data-theme-id", "spring");
    await expect(page.locator("#theme-music-title")).toContainText("SPRING soundtrack");
  });

  test("keeps keyboard focus on the chosen theme when its radio moves during a theme change", async ({ page }) => {
    await openThemeChooser(page);
    await page.evaluate(async () => {
      const { configureThemeUi } = await import("/clientTheme.js");
      const { renderTheme } = await import("/clientThemeRender.js");
      configureThemeUi({
        applyTheme(id, options) {
          renderTheme(id, options);
          if (id === "spring") {
            const grid = document.querySelector("#theme-choice-grid");
            grid?.append(grid.querySelector('[data-theme-choice-label="spring"]'));
          }
        },
      });
    });
    const grid = page.locator("#theme-choice-grid");
    await grid.locator('[data-theme-choice="original"]').focus();
    await page.keyboard.press("ArrowRight");
    await expect(grid.locator('[data-theme-choice="spring"]')).toBeChecked();
    await expect(grid.locator('[data-theme-choice="spring"]')).toBeFocused({ timeout: 1_000 });
  });

  test("restores the chosen world's colors without keeping tokens from a previous world", async ({ page }) => {
    await openThemeChooser(page);
    const colors = () => page.evaluate(() => {
      const { style } = document.body;
      const css = getComputedStyle(document.body);
      const tokens = ["--cta-label", "--cta-label-muted", "--cta-label-disabled", "--line-control", "--button-dark-label"];
      return {
        themeInline: tokens.map(name => style.getPropertyValue(name)),
        themeComputed: tokens.map(name => css.getPropertyValue(name).trim()),
        music: style.getPropertyValue("--music-text"),
        unrelated: style.getPropertyValue("--unrelated-theme-test"),
      };
    });
    const choose = async (id) => {
      await page.locator(`[data-theme-choice-label="${id}"]`).click();
      await expect(page.locator("body")).toHaveAttribute("data-theme-id", id);
    };
    await page.evaluate(() => document.body.style.setProperty("--unrelated-theme-test", "kept"));
    const original = await colors();
    expect(original.music).not.toBe("");
    await choose("winter");
    const winter = await colors();
    await choose("autumn");
    expect((await colors()).themeComputed[4]).toBe("#e39a55");
    await choose("original");
    const restoredOriginal = await colors();
    await choose("autumn");
    await choose("winter");
    expect.soft(await colors()).toEqual(winter);
    expect(restoredOriginal).toEqual(original);
  });

  test("persists a sanitized preference and synchronizes another tab", async ({ page, context }) => {
    await openApp(page, "/");
    await page.evaluate(() => localStorage.setItem("poorup.theme.id.v2", "not-valid"));
    await page.reload();
    await expect(page.locator("body")).toHaveAttribute("data-theme-id", "original");
    const peer = await context.newPage();
    await openApp(peer, "/");
    await page.evaluate(() => localStorage.setItem("poorup.theme.id.v2", "winter"));
    await expect(peer.locator("body")).toHaveAttribute("data-theme-id", "winter");
    await peer.close();
  });

  test("freezes petals and pedestrians when reduced motion is requested", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openThemeChooser(page);
    const originalFogMotion = await page.locator("#theme-home-world .theme-fog-a").evaluate((element) => getComputedStyle(element).animationName);
    expect(originalFogMotion).toBe("none");
    await page.locator('[data-theme-choice-label="spring"]').click();
    const petalMotion = await page.locator("#theme-home-world .theme-petal-a").evaluate((element) => getComputedStyle(element).animationName);
    expect(petalMotion).toBe("none");
    await page.locator('[data-theme-choice-label="autumn"]').click();
    const leavesMotion = await page.locator("#theme-home-world .theme-leaves-a").evaluate((element) => getComputedStyle(element).animationName);
    expect(leavesMotion).toBe("none");
    await page.locator('[data-theme-choice-label="winter"]').click();
    const snowMotion = await page.locator("#theme-home-world .theme-snow-a").evaluate((element) => getComputedStyle(element).animationName);
    expect(snowMotion).toBe("none");
    await page.locator("#profile-back-btn").click();
    await clickPageNav(page.locator("#home-profile-tab"));
    await page.locator("#profile-tab-account").click();
    await page.locator('[data-theme-choice-label="light"]').click();
    const pedestrianMotion = await page.locator("#theme-home-world .theme-pedestrian-a").evaluate((element) => getComputedStyle(element).animationName);
    expect(pedestrianMotion).toBe("none");
  });

  test("keeps inline preferences in internal Profile scrolling without document overflow", async ({ page }) => {
    await openThemeChooser(page);
    await page.locator('[data-theme-choice="light"]').click();
    // Tall screens show the panel without scrolling, so only expect a scroll when it starts below the fold.
    const startsBelowFold = await page.evaluate(() =>
      document.querySelector("#theme-music-panel").getBoundingClientRect().bottom
        > document.querySelector("#view-profile .profile-main").getBoundingClientRect().bottom);
    await page.locator("#theme-music-panel").scrollIntoViewIfNeeded();
    const metrics = await page.evaluate(() => ({
      documentX: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - document.documentElement.clientWidth,
      documentY: Math.max(document.documentElement.scrollHeight, document.body.scrollHeight) - document.documentElement.clientHeight,
      pageScrollY: window.scrollY,
      profileScrollTop: document.querySelector("#view-profile .profile-main")?.scrollTop,
      profileScrollHeight: document.querySelector("#view-profile .profile-main")?.scrollHeight,
      profileClientHeight: document.querySelector("#view-profile .profile-main")?.clientHeight,
      profileOverflowY: getComputedStyle(document.querySelector("#view-profile .profile-main")).overflowY,
      panel: document.querySelector("#theme-music-panel")?.getBoundingClientRect().toJSON(),
    }));
    expect(metrics.documentX).toBeLessThanOrEqual(1);
    expect(metrics.documentY).toBeLessThanOrEqual(1);
    expect(metrics.pageScrollY).toBe(0);
    expect(metrics.profileOverflowY).toBe("auto");
    if (startsBelowFold) expect(metrics.profileScrollTop).toBeGreaterThan(0);
    if (metrics.profileScrollHeight > metrics.profileClientHeight) {
      const end = await page.evaluate(() => {
        const main = document.querySelector("#view-profile .profile-main");
        main.scrollTop = main.scrollHeight;
        return { inner: main.scrollTop, page: window.scrollY };
      });
      expect(end.inner).toBeGreaterThan(0);
      expect(end.page).toBe(0);
    } else expect(metrics.profileScrollTop).toBe(0);
    expect(metrics.panel.left).toBeGreaterThanOrEqual(0);
    expect(metrics.panel.right).toBeLessThanOrEqual(page.viewportSize().width + 1);
    expect(metrics.panel.top).toBeGreaterThanOrEqual(0);
    expect(metrics.panel.bottom).toBeLessThanOrEqual(page.viewportSize().height + 1);
  });
});

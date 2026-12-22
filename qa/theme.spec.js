import { openApp } from './support/open-app.mjs';
import { test, expect } from "@playwright/test";
import { clickPageNav } from './page-nav-test-helper.js';
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";

const themeIds = ["original", "spring", "summer", "autumn", "winter", "light"];

async function openThemeChooser(page) {
  await openApp(page, "/");
  await clickPageNav(page.locator("#home-profile-tab"));
  await page.locator("#profile-tab-account").click();
  await expect(page.locator("#theme-choice-grid")).toBeVisible();
}

test.describe("Poorup seasonal worlds", () => {
  test("original houses remain visible and drift, then freeze for reduced motion", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await openApp(page, "/");
    const houses = page.locator("#view-home .home-house-drift");
    const track = houses.locator(".home-house-drift-track");
    await expect(houses).toBeVisible();
    expect(Number(await houses.evaluate(element => getComputedStyle(element).opacity))).toBeGreaterThan(0);
    await expect(track).toHaveCSS("animation-duration", "38s");
    await expect(track).toHaveCSS("animation-play-state", "running");
    const firstX = await track.evaluate(element => element.getBoundingClientRect().x);
    await expect.poll(() => track.evaluate(element => element.getBoundingClientRect().x)).toBeLessThan(firstX - 2);

    await clickPageNav(page.locator("#home-profile-tab"));
    await expect(track).toHaveCSS("animation-play-state", "paused");
    await page.locator("#profile-back-btn").click();
    await expect(track).toHaveCSS("animation-play-state", "running");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(houses).toBeVisible();
    await expect(track).toHaveCSS("animation-name", "none");
    await expect(track).toHaveCSS("transform", "none");
  });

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

  test("applies a themed scene without changing the shell geometry", async ({ page }) => {
    // Every theme is applied and checked in turn, which is slow on 4K screens under load.
    test.setTimeout(120_000);
    await openApp(page, "/");
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await clickPageNav(page.locator("#home-profile-tab"));
    await page.locator("#profile-tab-account").click();
    const shellGeometry = () => page.evaluate(() => {
      const bounds = (selector) => {
        const rect = document.querySelector(selector).getBoundingClientRect();
        return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
      };
      return { header: bounds("#view-profile .hdr"), main: bounds("#view-profile .profile-main") };
    });
    const baseline = await shellGeometry();
    for (const id of themeIds.slice(1)) {
      await page.locator(`[data-theme-choice-label="${id}"]`).click();
      await expect(page.locator("body")).toHaveAttribute("data-theme-id", id);
      await expect(page.locator("#theme-home-world")).toHaveAttribute("data-theme-id", id);
      await expect(page.locator("#theme-home-world .theme-scene")).toHaveCount(1);
      await expect(page.locator("#view-home .home-house-drift")).toHaveCSS("opacity", "0");
      await expect(page.locator("#view-home .parlor-statement")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await expect(page.locator("#view-home .parlor-statement")).toHaveCSS("border-width", "0px");
      await expect(page.locator("#home-local-time")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await expect(page.locator("#theme-home-world .theme-prop-clouds")).toHaveCount(2);
      const cloudMotion = await page.locator("#theme-home-world .theme-cloud-a").evaluate((element) => getComputedStyle(element).animationName);
      const cloudReturn = await page.locator("#theme-home-world .theme-cloud-b").evaluate((element) => getComputedStyle(element).animationName);
      expect(cloudMotion).toBe("theme-cloud-a-drift");
      expect(cloudReturn).toBe("theme-cloud-b-drift");
      if (id === "spring") {
        await expect(page.locator("#theme-home-world .theme-petal-a")).toHaveCount(1);
        await expect(page.locator("#theme-home-world .theme-petal-b")).toHaveCount(1);
      }
      if (id === "autumn") {
        await expect(page.locator("#theme-home-world .theme-leaves-a")).toHaveCount(1);
        await expect(page.locator("#theme-home-world .theme-leaves-b")).toHaveCount(1);
      }
      if (id === "winter") {
        await expect(page.locator("#theme-home-world .theme-snow-a")).toHaveCount(1);
        await expect(page.locator("#theme-home-world .theme-snow-b")).toHaveCount(1);
      }
      if (id === "light") {
        await expect(page.locator("#theme-home-world .theme-pedestrian-band")).toHaveCount(2);
      }
      expect(await shellGeometry()).toEqual(baseline);
      await page.locator("#profile-back-btn").click();
      await expect(page.locator("#view-home")).toBeVisible();
      await expect(page.locator("#theme-home-world .theme-scene")).toHaveCSS("opacity", "0.56");
      await clickPageNav(page.locator("#home-profile-tab"));
      await page.locator("#profile-tab-account").click();
    }
    await page.locator('[data-theme-choice="original"]').click();
    await expect(page.locator("#theme-home-world .theme-scene")).toHaveCount(1);
    await expect(page.locator("#theme-home-world .theme-prop-fog")).toHaveCount(2);
    await expect(page.locator("#theme-page-world .theme-scene")).toHaveCount(1);
    await expect(page.locator("#theme-page-world .theme-scene")).toHaveAttribute("src", "/assets/themes/original/scene.svg");
    await expect(page.locator("#theme-board-world .theme-scene")).toHaveCount(1);
    await expect(page.locator("#view-home .home-house-drift")).toHaveCSS("opacity", "0.56");
    await expect(page.locator("#view-home .parlor-statement")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(page.locator("#home-local-time")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await page.locator("#profile-back-btn").click();
    await expect(page.locator("#view-home")).toBeVisible();
    await expect(page.locator("#theme-home-world .theme-scene")).toHaveCSS("opacity", "0.56");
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

  test("isolates ambient theme layers below semantic home content and releases paused compositor hints", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await openApp(page, "/");

    const layers = await page.evaluate(() => {
      const style = (selector) => getComputedStyle(document.querySelector(selector));
      return {
        bodyIsolation: getComputedStyle(document.body).isolation,
        titleIsolation: style(".title-screen").isolation,
        boardIsolation: style("#center-field").isolation,
        pageWorldZ: Number(style("#theme-page-world").zIndex),
        viewZ: Number(style("#view-home").zIndex),
        homeWorldZ: Number(style("#theme-home-world").zIndex),
        titleZ: Number(style(".title-grid").zIndex),
        atmosphereZ: Number(style(".home-sky-atmosphere").zIndex),
        boardWorldZ: Number(style("#theme-board-world").zIndex),
        boardCopyZ: Number(style("#center-field .deck-card-inner").zIndex),
        decorativeChildrenContained: [...document.querySelectorAll(".theme-scene, .theme-prop")]
          .every((element) => element.closest("[data-theme-layer]")),
        ambientAnimation: style("#theme-home-world .theme-fog-a").animationName,
        ambientWillChange: style("#theme-home-world .theme-fog-a").willChange,
      };
    });

    expect(layers).toEqual({
      bodyIsolation: "isolate",
      titleIsolation: "isolate",
      boardIsolation: "isolate",
      pageWorldZ: 0,
      viewZ: 1,
      homeWorldZ: 0,
      titleZ: 2,
      atmosphereZ: 4,
      boardWorldZ: 0,
      boardCopyZ: 2,
      decorativeChildrenContained: true,
      ambientAnimation: "theme-fog-a-drift",
      ambientWillChange: "transform",
    });

    await page.locator("body").evaluate((body) => body.classList.add("theme-motion-paused"));
    await expect(page.locator("#theme-home-world .theme-fog-a")).toHaveCSS("animation-play-state", "paused");
    await expect(page.locator("#theme-home-world .theme-fog-a")).toHaveCSS("will-change", "auto");

    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(page.locator("#theme-home-world .theme-fog-a")).toHaveCSS("animation-name", "none");
    await expect(page.locator("#theme-home-world .theme-fog-a")).toHaveCSS("will-change", "auto");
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

  test("captures the six home worlds at native 1920", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-1920x1080", "visual evidence is pinned to the primary desktop viewport");
    const evidenceDir = resolve("qa-artifacts", "theme-homes-1920");
    mkdirSync(evidenceDir, { recursive: true });
    for (const id of themeIds) {
      await openThemeChooser(page);
      await page.locator(`[data-theme-choice="${id}"]`).click();
      await page.locator("#profile-back-btn").click();
      await expect(page.locator("body")).toHaveAttribute("data-theme-id", id);
      await page.screenshot({ path: resolve(evidenceDir, `${id}.png`), animations: "disabled" });
    }
  });
});

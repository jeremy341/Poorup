// THEME RENDERER: mounts the five decorative worlds behind the
// existing Poorup surfaces. It never reads or writes game state.
import { DEFAULT_THEME_ID, getTheme, MUSIC_TOKEN_SETS } from "./clientThemeData.js";

import { paintSkyline } from "./typed-client/gameplay/skyline.js";

import type { PedestrianPoses, Theme, ThemeProps, ThemeSurface, ThemeTransitionOptions } from "./clientThemeTypes.js";

const VIEW_SELECTORS = ["#view-home", "#view-game", "#view-profile", "#view-rankings", "#view-social", "#view-rules", "#view-about"];
let transitionTimer: ReturnType<typeof setTimeout> | null = null;
let motionQuery: MediaQueryList | null = null;

function query(selector: string): HTMLElement | null {
  return typeof document === "undefined" ? null : document.querySelector<HTMLElement>(selector);
}

function escAttr(value: string) {
  const entities: Readonly<Record<string, string>> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" };
  return String(value).replace(/[&<>"']/g, character => entities[character] ?? character);
}

function reducedMotion() {
  if (typeof globalThis.matchMedia !== "function") return false;
  motionQuery ||= globalThis.matchMedia("(prefers-reduced-motion: reduce)");
  return motionQuery.matches;
}

function themeSceneForSurface(theme: Theme, surface: ThemeSurface) {
  if (surface === "home" && theme.homeScene) return theme.homeScene;
  return theme.scene;
}

export function themePreviewScene(themeOrId?: Theme | string | null) {
  const theme = typeof themeOrId === "string" ? getTheme(themeOrId) : themeOrId || getTheme();
  return themeSceneForSurface(theme, "home") || "/favicon.svg";
}

function themePropsForSurface(theme: Theme, surface: ThemeSurface): ThemeProps {
  if (surface === "page") return {};
  if (surface === "home" && theme.homeProps) return { ...(theme.props || {}), ...theme.homeProps };
  return theme.props || {};
}

const REPEATING_PROP_CLASSES = Object.freeze({
  clouds: ["theme-cloud-a", "theme-cloud-b"],
  petals: ["theme-petal-a", "theme-petal-b"],
  snow: ["theme-snow-a", "theme-snow-b"],
  leaves: ["theme-leaves-a", "theme-leaves-b"],
  fog: ["theme-fog-a", "theme-fog-b"],
});

interface PropImage {
  readonly slot: string;
  readonly path: string;
  readonly extraClass?: string;
}

function imageMarkup(theme: Theme, { slot, path, extraClass = "" }: PropImage) {
  const weatherClass = slot === "weather" ? ` theme-prop-weather-${theme.motion.weather}` : "";
  return `<img class="theme-prop theme-prop-${slot}${weatherClass}${extraClass}" src="${escAttr(path)}" alt="" aria-hidden="true" width="640" height="360">`;
}

type RepeatingProp = keyof typeof REPEATING_PROP_CLASSES;

function isRepeatingProp(slot: string): slot is RepeatingProp {
  return Object.hasOwn(REPEATING_PROP_CLASSES, slot);
}

function repeatedPropMarkup(theme: Theme, { slot, path }: PropImage & { slot: RepeatingProp }) {
  return REPEATING_PROP_CLASSES[slot]
    .map(className => imageMarkup(theme, { slot, path, extraClass: ` ${className}` }))
    .join("");
}

function pedestrianMarkup(theme: Theme, path: PedestrianPoses) {
  const slot = "pedestrians";
  const poseA = imageMarkup(theme, { slot, path: path.poseA, extraClass: " theme-pedestrian-pose theme-pedestrian-pose-a" });
  const poseB = imageMarkup(theme, { slot, path: path.poseB, extraClass: " theme-pedestrian-pose theme-pedestrian-pose-b" });
  return `<span class="theme-prop theme-pedestrian-band theme-pedestrian-a" aria-hidden="true">${poseA}${poseB}</span><span class="theme-prop theme-pedestrian-band theme-pedestrian-b" aria-hidden="true">${poseA}${poseB}</span>`;
}

function propMarkup(theme: Theme, surface: ThemeSurface, [slot, path]: [string, string | PedestrianPoses]) {
  if (typeof path === "string") {
    if (isRepeatingProp(slot)) return repeatedPropMarkup(theme, { slot, path });
    return imageMarkup(theme, { slot, path });
  }
  return slot === "pedestrians" && surface === "home" ? pedestrianMarkup(theme, path) : "";
}

export function themeSceneMarkup(themeOrId?: Theme | string | null, surface = "page") {
  const theme = typeof themeOrId === "string" ? getTheme(themeOrId) : themeOrId || getTheme();
  const safeSurface = surface === "home" || surface === "board" ? surface : "page";
  const scene = themeSceneForSurface(theme, safeSurface);
  if (!scene) return "";
  const propMarkupHTML = Object.entries(themePropsForSurface(theme, safeSurface))
    .map(entry => propMarkup(theme, safeSurface, entry))
    .join("");
  return `<img class="theme-scene" src="${escAttr(scene)}" alt="" aria-hidden="true" width="640" height="360">${propMarkupHTML}`;
}

function clearThemeVariables() {
  const body = document.body;
  const known = new Set([
    "--theme-sky", "--theme-focus", "--theme-warning", "--theme-logo-primary", "--theme-logo-secondary",
    "--theme-icon-primary", "--theme-icon-secondary", "--theme-scrim", "--theme-scanline",
    "--theme-setup-scrim", "--theme-gallery-scrim", "--theme-action-edge", "--theme-action-shadow", "--theme-action-shadow-muted",
    "--wordmark-color", "--wordmark-shadow-1", "--wordmark-shadow-2", "--wordmark-shadow-3", "--surface-button-hover", "--surface-button-pressed", "--surface-disabled", "--field-placeholder", "--surface-card-highlight", "--go-shadow-1", "--go-shadow-2", "--night-shadow",
    "--surface-inset", "--surface-selected", "--surface-hover", "--surface-board-hover", "--surface-avatar",
    "--surface-card", "--surface-active", "--surface-special", "--surface-board-frame", "--line-shadow",
    "--bg-canvas", "--bg-chrome", "--surface-panel", "--surface-panel-raised", "--surface-panel-deep",
    "--surface-board-tile", "--surface-board-center", "--surface-input", "--surface-button-dark", "--text-primary",
    "--text-secondary", "--text-muted", "--gold-050", "--gold-100", "--gold-300", "--gold-400", "--gold-500",
    "--gold-muted", "--line-dark", "--line-subtle", "--line-default", "--line-strong", "--line-active", "--line-board",
    "--red-action", "--red-action-hover", "--red-action-pressed",
    "--music-surface", "--music-border", "--music-accent", "--music-text", "--music-muted", "--music-meter",
  ]);
  known.forEach((name) => body.style.removeProperty(name));
}

function setThemeVariables(theme: Theme) {
  if (!document.body) return;
  clearThemeVariables();
  const musicTokens = MUSIC_TOKEN_SETS[theme.id] || MUSIC_TOKEN_SETS[DEFAULT_THEME_ID];
  Object.entries(musicTokens).forEach(([name, value]) => document.body.style.setProperty(name, value));
  if (theme.id === DEFAULT_THEME_ID) return;
  Object.entries(theme.tokens).forEach(([name, value]) => document.body.style.setProperty(name, value));
  document.body.style.setProperty("--theme-sky", theme.tokens["--bg-canvas"] || "#01070a");
}

function renderOriginalPageHouses(theme: Theme): HTMLElement {
  const track = document.createElement("div");
  track.className = "home-house-drift-track";
  for (let index = 0; index < 4; index += 1) {
    const skyline = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    skyline.setAttribute("class", "skyline");
    skyline.setAttribute("viewBox", "0 0 88 36");
    skyline.setAttribute("preserveAspectRatio", "xMidYMax meet");
    skyline.setAttribute("shape-rendering", "crispEdges");
    skyline.setAttribute("aria-hidden", "true");
    paintSkyline(skyline, theme.skyline.home, {
      far: theme.palette.far ?? "", near: theme.palette.near ?? "", light: theme.palette.light ?? "",
    });
    track.appendChild(skyline);
  }
  const houses = document.createElement("div");
  houses.className = "home-house-drift theme-house-drift";
  houses.setAttribute("aria-hidden", "true");
  houses.appendChild(track);
  return houses;
}

const LAYER_SELECTORS = {
  page: "#theme-page-world",
  home: "#theme-home-world",
  board: "#theme-board-world",
} satisfies Record<ThemeSurface, string>;

interface ThemeLayerRender {
  readonly theme: Theme;
  readonly surface: ThemeSurface;
  readonly animate: boolean;
}

function renderLayer({ theme, surface, animate }: ThemeLayerRender) {
  const layer = query(LAYER_SELECTORS[surface]);
  if (!layer) return;
  layer.innerHTML = themeSceneMarkup(theme, surface);
  if (surface === "page" && theme.id === DEFAULT_THEME_ID) layer.appendChild(renderOriginalPageHouses(theme));
  layer.dataset.themeId = theme.id;
  layer.querySelectorAll(".theme-scene").forEach((scene) => {
    scene.classList.remove("is-entering");
    if (animate !== false && !reducedMotion()) requestAnimationFrame(() => scene.classList.add("is-entering"));
  });
}

function beginTransition(animate: boolean) {
  if (!transitionAllowed(animate)) return;
  document.body.dataset.themeTransition = "in";
  if (transitionTimer) clearTimeout(transitionTimer);
  transitionTimer = setTimeout(() => {
    delete document.body.dataset.themeTransition;
    transitionTimer = null;
  }, 320);
}

function transitionAllowed(animate: boolean) {
  if (!animate) return false;
  if (reducedMotion()) return false;
  return Boolean(document.body);
}

export function renderTheme(themeId: unknown, { animate = true }: ThemeTransitionOptions = {}) {
  const theme = getTheme(themeId);
  setThemeVariables(theme);
  if (document.body) document.body.dataset.themeId = theme.id;
  VIEW_SELECTORS.forEach((selector) => query(selector)?.setAttribute("data-theme-id", theme.id));
  beginTransition(animate);
  renderLayer({ theme, surface: "page", animate });
  renderLayer({ theme, surface: "home", animate });
  renderLayer({ theme, surface: "board", animate });
  return theme;
}

export function pauseThemeMotion(paused: boolean) {
  document.body?.classList.toggle("theme-motion-paused", Boolean(paused));
}

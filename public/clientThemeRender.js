// THEME RENDERER: mounts the five decorative worlds behind the
// Generated from client-ts/clientThemeRender.ts. Do not edit directly.
// existing Poorup surfaces. It never reads or writes game state.
import { DEFAULT_THEME_ID, getTheme, MUSIC_TOKEN_SETS, themeOptions } from "./clientThemeData.js";
import { paintSkyline } from "./typed-client/gameplay/skyline.js";
const VIEW_SELECTORS = ["#view-home", "#view-game", "#view-profile", "#view-rankings", "#view-social", "#view-rules", "#view-about"];
let transitionTimer = null;
let motionQuery = null;
function escAttr(value) {
    const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" };
    return String(value).replace(/[&<>"']/g, character => entities[character] ?? character);
}
function reducedMotion() {
    if (typeof globalThis.matchMedia !== "function")
        return false;
    motionQuery ||= globalThis.matchMedia("(prefers-reduced-motion: reduce)");
    return motionQuery.matches;
}
function themeSceneForSurface(theme, surface) {
    if (surface === "home" && theme.homeScene)
        return theme.homeScene;
    return theme.scene;
}
export function themePreviewScene(themeOrId) {
    const theme = typeof themeOrId === "string" ? getTheme(themeOrId) : themeOrId || getTheme();
    return themeSceneForSurface(theme, "home") || "/favicon.svg";
}
function themePropsForSurface(theme, surface) {
    if (surface === "page")
        return {};
    if (surface === "home" && theme.homeProps)
        return { ...(theme.props || {}), ...theme.homeProps };
    return theme.props || {};
}
const REPEATING_PROP_CLASSES = Object.freeze({
    clouds: ["theme-cloud-a", "theme-cloud-b"],
    petals: ["theme-petal-a", "theme-petal-b"],
    snow: ["theme-snow-a", "theme-snow-b"],
    leaves: ["theme-leaves-a", "theme-leaves-b"],
    fog: ["theme-fog-a", "theme-fog-b"],
});
function imageMarkup(theme, { slot, path, extraClass = "" }) {
    const weatherClass = slot === "weather" ? ` theme-prop-weather-${theme.motion.weather}` : "";
    return `<img class="theme-prop theme-prop-${slot}${weatherClass}${extraClass}" src="${escAttr(path)}" alt="" aria-hidden="true" width="640" height="360">`;
}
function isRepeatingProp(slot) {
    return Object.hasOwn(REPEATING_PROP_CLASSES, slot);
}
function repeatedPropMarkup(theme, { slot, path }) {
    return REPEATING_PROP_CLASSES[slot]
        .map(className => imageMarkup(theme, { slot, path, extraClass: ` ${className}` }))
        .join("");
}
function pedestrianMarkup(theme, path) {
    const slot = "pedestrians";
    const poseA = imageMarkup(theme, { slot, path: path.poseA, extraClass: " theme-pedestrian-pose theme-pedestrian-pose-a" });
    const poseB = imageMarkup(theme, { slot, path: path.poseB, extraClass: " theme-pedestrian-pose theme-pedestrian-pose-b" });
    return `<span class="theme-prop theme-pedestrian-band theme-pedestrian-a" aria-hidden="true">${poseA}${poseB}</span><span class="theme-prop theme-pedestrian-band theme-pedestrian-b" aria-hidden="true">${poseA}${poseB}</span>`;
}
function propMarkup(theme, surface, [slot, path]) {
    if (typeof path === "string") {
        if (isRepeatingProp(slot))
            return repeatedPropMarkup(theme, { slot, path });
        return imageMarkup(theme, { slot, path });
    }
    return slot === "pedestrians" && surface === "home" ? pedestrianMarkup(theme, path) : "";
}
export function themeSceneMarkup(themeOrId, surface = "page") {
    const theme = typeof themeOrId === "string" ? getTheme(themeOrId) : themeOrId || getTheme();
    const safeSurface = surface === "home" || surface === "board" ? surface : "page";
    const scene = themeSceneForSurface(theme, safeSurface);
    if (!scene)
        return "";
    const propMarkupHTML = Object.entries(themePropsForSurface(theme, safeSurface))
        .map(entry => propMarkup(theme, safeSurface, entry))
        .join("");
    return `<img class="theme-scene" src="${escAttr(scene)}" alt="" aria-hidden="true" width="640" height="360">${propMarkupHTML}`;
}
// Clear only properties the renderer owns, including tokens unique to one world.
const THEME_VARIABLES = new Set([
    "--theme-sky",
    ...themeOptions().flatMap(({ tokens }) => Object.keys(tokens)),
    ...Object.values(MUSIC_TOKEN_SETS).flatMap(tokens => Object.keys(tokens)),
]);
function clearThemeVariables() {
    const { style } = document.body;
    for (const name of THEME_VARIABLES)
        style.removeProperty(name);
}
function setThemeVariables(theme) {
    if (!document.body)
        return;
    clearThemeVariables();
    const musicTokens = MUSIC_TOKEN_SETS[theme.id] || MUSIC_TOKEN_SETS[DEFAULT_THEME_ID];
    Object.entries(musicTokens).forEach(([name, value]) => document.body.style.setProperty(name, value));
    if (theme.id === DEFAULT_THEME_ID)
        return;
    Object.entries(theme.tokens).forEach(([name, value]) => document.body.style.setProperty(name, value));
    document.body.style.setProperty("--theme-sky", theme.tokens["--bg-canvas"] || "#01070a");
}
function renderOriginalPageHouses(theme) {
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
};
function renderLayer({ theme, surface, animate }) {
    const layer = document.querySelector(LAYER_SELECTORS[surface]);
    if (!layer)
        return;
    layer.innerHTML = themeSceneMarkup(theme, surface);
    if (surface === "page" && theme.id === DEFAULT_THEME_ID)
        layer.appendChild(renderOriginalPageHouses(theme));
    layer.dataset.themeId = theme.id;
    layer.querySelectorAll(".theme-scene").forEach((scene) => {
        scene.classList.remove("is-entering");
        if (animate)
            requestAnimationFrame(() => scene.classList.add("is-entering"));
    });
}
function beginTransition() {
    document.body.dataset.themeTransition = "in";
    if (transitionTimer)
        clearTimeout(transitionTimer);
    transitionTimer = setTimeout(() => {
        delete document.body.dataset.themeTransition;
        transitionTimer = null;
    }, 320);
}
export function renderTheme(themeId, { animate = true } = {}) {
    const theme = getTheme(themeId);
    setThemeVariables(theme);
    if (document.body)
        document.body.dataset.themeId = theme.id;
    VIEW_SELECTORS.forEach((selector) => document.querySelector(selector)?.setAttribute("data-theme-id", theme.id));
    const animateTransition = animate !== false && !reducedMotion();
    if (animateTransition && document.body)
        beginTransition();
    renderLayer({ theme, surface: "page", animate: animateTransition });
    renderLayer({ theme, surface: "home", animate: animateTransition });
    renderLayer({ theme, surface: "board", animate: animateTransition });
    return theme;
}
export function syncThemeMotionToVisibility() {
    document.body?.classList.toggle("theme-motion-paused", document.hidden);
}

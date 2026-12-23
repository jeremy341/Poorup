// THEME UI: keyboard-safe, local-only parlor look selector.
// It changes atmosphere and CSS tokens only; no server payload is touched.
import { esc } from "./clientDom.js";
import { announceSystemLine } from "./clientAnnouncer.js";
import { state } from "./clientState.js";
import { MUSIC_MANIFEST, MUSIC_PREFERENCES_STORAGE_KEY, sanitizeTrackId } from "./clientMusicData.js";
import { DEFAULT_THEME_ID, THEME_STORAGE_KEY, getTheme, sanitizeThemeId, themeOptions } from "./clientThemeData.js";
import { renderTheme, syncThemeMotionToVisibility, themePreviewScene } from "./clientThemeRender.js";
import { renderClientSlot } from "./clientRenderer.js";

import type { MusicPlayer } from "./clientMusicTypes.js";
import type { Theme, ThemeId, ThemeTransitionOptions } from "./clientThemeTypes.js";
import type { ThemeChoice, ThemeChoicesModel } from "../client-v2/src/ThemeChoices";
import type { ThemeMusicPanelModel, ThemeMusicView, ThemeTrackView } from "../client-v2/src/ThemeMusicPanel";

interface ThemeHooks {
  applyTheme(themeId: ThemeId, options: ThemeTransitionOptions): void;
  announce(message: string): void;
  onThemeChange(themeId: ThemeId): void;
  onTrackChange(trackId: string, themeId: string): boolean | void;
  getMusicSnapshot(): unknown;
}

type ThemePreferences = ThemeTransitionOptions & { announceChange?: boolean; persist?: boolean };

const musicGlobal = globalThis as typeof globalThis & {
  __poorupThemeMusicController?: Partial<Pick<MusicPlayer, "snapshot" | "selectTrack">>;
};

const musicCatalog: {
  readonly tracks: Readonly<Record<string, { readonly title: string; readonly artist: string }>>;
  readonly defaults: Readonly<Record<string, string>>;
  readonly themes: Readonly<Record<string, readonly string[]>>;
} = MUSIC_MANIFEST;

let themeUi: ThemeHooks = { applyTheme: renderTheme, announce, onThemeChange: () => {}, onTrackChange: defaultTrackChange, getMusicSnapshot: defaultMusicSnapshot };
let preferencesBound = false;
let storageBound = false;
let visibilityBound = false;

function announce(message: string) {
  announceSystemLine(message);
}

function query(selector: string) { return document.querySelector<HTMLElement>(selector); }
function preferences() { return query("[data-theme-preferences]"); }
function grid() { return query("#theme-choice-grid"); }
function choices() { return [...document.querySelectorAll<HTMLInputElement>("#theme-choice-grid [data-theme-choice]")]; }
function trackChoices() { return [...document.querySelectorAll<HTMLElement>("#theme-music-panel [data-theme-track-choice]")]; }

function defaultMusicSnapshot() { return musicGlobal.__poorupThemeMusicController?.snapshot?.() || null; }

function defaultTrackChange(trackId: string) {
  const controller = musicGlobal.__poorupThemeMusicController;
  if (!controller?.selectTrack) return false;
  return controller.selectTrack(trackId, { play: state.music }) !== false;
}

interface ThemePlaylist {
  readonly theme: Theme;
  readonly approvedTracks: readonly string[];
  readonly mainTrackId: string | null;
}

function playlistFor(theme: Theme): ThemePlaylist {
  const themeId = theme.id;
  const approvedTracks = [...new Set(musicCatalog.themes[themeId] || [])].filter(id => Boolean(sanitizeTrackId(id, MUSIC_MANIFEST)));
  const mainTrackId = sanitizeTrackId(musicCatalog.defaults[themeId], MUSIC_MANIFEST) || approvedTracks[0] || null;
  return { theme, approvedTracks, mainTrackId };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" ? value as Record<string, unknown> : null;
}

function musicSnapshot() {
  try {
    const snapshot = themeUi.getMusicSnapshot?.();
    return asRecord(snapshot);
  } catch {
    return null;
  }
}

function selectedTrackId({ theme, approvedTracks, mainTrackId }: ThemePlaylist) {
  const themeId = theme.id;
  const snapshot = musicSnapshot();
  const current = snapshot?.selectedTrackId;
  if (snapshot?.theme === themeId && typeof current === "string" && approvedTracks.includes(current)) return current;
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(MUSIC_PREFERENCES_STORAGE_KEY) || "{}");
    const selected = asRecord(asRecord(saved)?.selections)?.[themeId];
    if (typeof selected === "string" && approvedTracks.includes(selected)) return selected;
  } catch {
    // A corrupt or unavailable preference store falls back to the theme main.
  }
  return mainTrackId;
}

function choiceView(theme: Theme, current: Theme): ThemeChoice {
  const { mainTrackId: trackId } = playlistFor(theme);
  const mainTrack = trackId === null ? undefined : musicCatalog.tracks[trackId];
  return {
    id: theme.id, selected: theme.id === current.id, ariaLabel: theme.ariaLabel,
    descriptionId: `theme-choice-description-${theme.id}`,
    image: themePreviewScene(theme), heading: theme.preview.heading, description: theme.preview.copy,
    soundtrack: mainTrack ? `AUTO THEME · ${mainTrack.title}` : "NO APPROVED TRACK",
  };
}

function choiceMarkup(choice: ThemeChoice) {
  const { id, selected, ariaLabel, descriptionId, image, heading, description, soundtrack } = choice;
  return `<label class="theme-choice" data-theme-choice-label="${esc(id)}">
    <input type="radio" name="poorup-theme" value="${esc(id)}" data-theme-choice="${esc(id)}" aria-checked="${selected}" aria-describedby="${descriptionId}" tabindex="${selected ? "0" : "-1"}" ${selected ? "checked" : ""} aria-label="${esc(ariaLabel)}">
    <span class="theme-choice-art"><img src="${esc(image)}" alt="" width="88" height="42" aria-hidden="true"></span>
    <span class="theme-choice-copy"><span class="t-label f11 theme-choice-name">${esc(heading)}</span><span class="theme-choice-description" id="${descriptionId}">${esc(description)}</span><span class="t-micro theme-choice-track">${esc(soundtrack)}</span></span>
  </label>`;
}

function trackMarkup({ id, title, artist, selected, isMain }: ThemeTrackView) {
  const descriptionId = `theme-track-description-${id}`;
  const kind = isMain ? "AUTO THEME" : "SECONDARY";
  return `<label class="theme-track-choice" data-theme-track-choice data-theme-track-id="${esc(id)}"><input type="radio" name="poorup-theme-track" value="${esc(id)}" aria-checked="${selected}" aria-describedby="${descriptionId}" ${selected ? "checked" : ""}><span class="theme-track-mark" aria-hidden="true">${selected ? "●" : "○"}</span><span class="theme-track-copy"><span class="t-label f12 g100">${esc(title)}</span><span class="t-micro ink-3" id="${descriptionId}">${esc(artist)} · ${kind}</span></span><span class="t-micro theme-track-state">${selected ? "ACTIVE" : "READY"}</span></label>`;
}

function musicPanelView(playlist: ThemePlaylist): ThemeMusicView {
  const { theme } = playlist;
  const selectedId = selectedTrackId(playlist);
  const tracks = playlist.approvedTracks.flatMap((id): ThemeTrackView[] => {
    const track = musicCatalog.tracks[id];
    return track ? [{ id, title: track.title, artist: track.artist, selected: id === selectedId, isMain: id === playlist.mainTrackId }] : [];
  });
  return { shortName: theme.shortName, name: theme.name, custom: selectedId !== playlist.mainTrackId, tracks };
}

function musicPanelMarkup({ shortName, name, custom, tracks }: ThemeMusicView) {
  const rows = tracks.map(trackMarkup).join("");
  const choicesMarkup = rows || `<p class="t-body ink-2 theme-track-empty">No approved soundtrack is available for ${esc(shortName)} yet.</p>`;
  return `<div class="theme-music-head"><div><span class="t-micro g400">PARLOR MUSIC</span><h3 class="t-section g100" id="theme-music-title">${esc(shortName)} soundtrack</h3></div><span class="t-micro theme-music-mode" data-music-mode>${custom ? "CUSTOM" : "AUTO THEME"}</span></div><p class="t-micro ink-3 theme-music-copy">Choose the approved track that follows this world. The global music control remains canonical.</p><div class="theme-track-list" role="radiogroup" aria-label="${esc(name)} soundtrack choices">${choicesMarkup}</div>`;
}

let musicPanelRevision = 0;

function renderMusicPanel() {
  const panel = query("#theme-music-panel");
  if (!panel) return;
  const view = musicPanelView(playlistFor(currentTheme()));
  const model: ThemeMusicPanelModel = { ...view, revision: ++musicPanelRevision };
  if (!renderClientSlot("themeMusic", panel, model)) panel.innerHTML = musicPanelMarkup(view);
}

function renderPreferences() {
  const target = grid();
  if (!target) return;
  const selected = currentTheme();
  const options = themeOptions().map(theme => choiceView(theme, selected));
  const model: ThemeChoicesModel = { options };
  if (!renderClientSlot("themeChoices", target, model)) target.innerHTML = options.map(choiceMarkup).join("");
  renderMusicPanel();
  syncChoiceState();
}

function syncChoiceState() {
  const selectedTheme = currentTheme();
  choices().forEach((choice) => {
    const selected = choice.value === selectedTheme.id;
    choice.checked = selected;
    choice.setAttribute("aria-checked", String(selected));
    choice.tabIndex = selected ? 0 : -1;
    const label = choice.closest("[data-theme-choice-label]");
    label?.classList.toggle("is-active", selected);
  });
  trackChoices().forEach(choice => {
    const selected = choice.querySelector("input")?.checked === true;
    choice.setAttribute("data-selected", String(selected));
    const mark = choice.querySelector(".theme-track-mark");
    const status = choice.querySelector(".theme-track-state");
    if (mark) mark.textContent = selected ? "●" : "○";
    if (status) status.textContent = selected ? "ACTIVE" : "READY";
  });
}

function currentTheme() {
  return getTheme(state.themeId);
}

function columns() {
  const target = grid();
  if (!target) return 1;
  return Math.max(1, getComputedStyle(target).gridTemplateColumns.split(" ").filter(Boolean).length);
}

function nextChoice({ key }: KeyboardEvent, current: HTMLInputElement) {
  const list = choices();
  const index = list.indexOf(current);
  if (index < 0) return null;
  switch (key) {
    case "Home": return list[0];
    case "End": return list[list.length - 1];
    case "ArrowRight": return list[(index + 1) % list.length];
    case "ArrowLeft": return list[(index - 1 + list.length) % list.length];
    case "ArrowDown": return list[(index + columns()) % list.length];
    case "ArrowUp": return list[(index - columns() % list.length + list.length) % list.length];
    default: return null;
  }
}

function focusChoice(theme: Theme) {
  // Hooks may refresh or reorder the grid while applying the preference.
  choices().find(choice => choice.value === theme.id)?.focus({ preventScroll: true });
}

function applyThemePreference(value: unknown, { announceChange = true, animate = true, persist = true }: ThemePreferences = {}) {
  const theme = getTheme(value);
  state.themeId = theme.id;
  if (persist) {
    try { localStorage.setItem(THEME_STORAGE_KEY, theme.id); } catch { /* storage unavailable */ }
  }
  themeUi.applyTheme(theme.id, { animate });
  // Audio follows the sanitized visual theme only after the visual tokens
  // have been applied, preventing invalid ids from selecting a track.
  themeUi.onThemeChange(theme.id);
  renderMusicPanel();
  syncChoiceState();
  if (announceChange) themeUi.announce(`Parlor look changed to ${theme.name}.`);
  return theme;
}

function onChoiceKeyDown(event: KeyboardEvent) {
  const choice = event.target instanceof Element ? event.target.closest<HTMLInputElement>("[data-theme-choice]") : null;
  if (!choice) return;
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault(); event.stopPropagation(); applyThemePreference(choice.value); return;
  }
  const next = nextChoice(event, choice);
  if (!next) return;
  event.preventDefault(); event.stopPropagation();
  focusChoice(applyThemePreference(next.value));
}

function applyTrackPreference(value: unknown) {
  const id = sanitizeTrackId(value, MUSIC_MANIFEST);
  const theme = currentTheme();
  if (!id || !playlistFor(theme).approvedTracks.includes(id)) return false;
  const track = musicCatalog.tracks[id];
  if (!track) return false;
  if (themeUi.onTrackChange(id, theme.id) === false) {
    const status = query("#theme-preference-status");
    if (status) status.textContent = "TRACK UNAVAILABLE · KEEPING THE CURRENT CHOICE";
    renderMusicPanel();
    return false;
  }
  renderMusicPanel();
  themeUi.announce(`Track changed to ${track.title}.`);
  return true;
}

function onPreferenceChange(event: Event) {
  if (!(event.target instanceof Element)) return;
  const choice = event.target.closest<HTMLInputElement>("[data-theme-choice]");
  if (choice) { applyThemePreference(choice.value); return; }
  const track = event.target.closest<HTMLElement>("[data-theme-track-choice]");
  if (track) applyTrackPreference(track.dataset.themeTrackId);
}

function bindThemePopover() {
  const host = preferences();
  if (host && !preferencesBound) {
    preferencesBound = true;
    host.addEventListener("keydown", onChoiceKeyDown);
    host.addEventListener("change", onPreferenceChange);
    host.dataset.bound = "true";
  }
  renderPreferences();
  if (!storageBound) {
    storageBound = true;
    window.addEventListener("storage", (event) => {
      if (event.key !== THEME_STORAGE_KEY || typeof event.newValue !== "string") return;
      applyThemePreference(event.newValue, { announceChange: false, animate: true, persist: false });
    });
  }
}

export function bindThemeVisibility() {
  if (visibilityBound) return;
  visibilityBound = true;
  document.addEventListener("visibilitychange", syncThemeMotionToVisibility);
}

export function configureThemeUi({ applyTheme = renderTheme, announce: announceHook = announce, onThemeChange = () => {}, onTrackChange = defaultTrackChange, getMusicSnapshot = defaultMusicSnapshot }: Partial<ThemeHooks> = {}) {
  themeUi = { applyTheme: typeof applyTheme === "function" ? applyTheme : renderTheme, announce: typeof announceHook === "function" ? announceHook : announce, onThemeChange: typeof onThemeChange === "function" ? onThemeChange : () => {}, onTrackChange: typeof onTrackChange === "function" ? onTrackChange : defaultTrackChange, getMusicSnapshot: typeof getMusicSnapshot === "function" ? getMusicSnapshot : defaultMusicSnapshot };
  bindThemePopover();
}

export function initThemePreference() {
  let saved: ThemeId = DEFAULT_THEME_ID;
  try { saved = sanitizeThemeId(localStorage.getItem(THEME_STORAGE_KEY)); } catch { /* storage unavailable */ }
  state.themeId = saved;
  themeUi.applyTheme(saved, { animate: false });
  bindThemePopover();
  return saved;
}

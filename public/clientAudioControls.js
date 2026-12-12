// AUDIO CONTROLS: the global effects and music toggles on every surface (main, game, profile,
// Generated from client-ts/clientAudioControls.ts. Do not edit directly.
// rankings, social, rules, about). Per-view buttons proxy to #sound-toggle-btn and #music-toggle-btn, so one
// handler owns the state flip. playSound and syncHomeMusic are injected. Aria labels and icon paths match main.js.
import { state } from "./clientState.js";
import { saveSoundPreference, saveMusicPreference } from "./clientSanitize.js";
import { renderProfileSummary } from "./clientProfileRender.js";
let host = { playSound: noop, syncHomeMusic: noop, musicController: null };
function noop() { }
function audioButton(selector) {
    return document.querySelector(selector);
}
const SOUND_BUTTONS = [
    "#sound-toggle-btn", "#game-sound-toggle-btn", "#profile-sound-toggle-btn",
    "#rankings-sound-toggle-btn", "#social-sound-toggle-btn", "#rules-sound-toggle-btn",
    "#about-sound-toggle-btn",
];
const MUSIC_BUTTONS = [
    "#music-toggle-btn", "#game-music-toggle-btn", "#profile-music-toggle-btn",
    "#rankings-music-toggle-btn", "#social-music-toggle-btn", "#rules-music-toggle-btn",
    "#about-music-toggle-btn",
];
const SOUND_PROXY_BUTTONS = SOUND_BUTTONS.slice(1);
const MUSIC_PROXY_BUTTONS = MUSIC_BUTTONS.slice(1);
// The accessible name is stable ("Sound effects", "Parlor music"); only aria-pressed
// carries the state, so a screen reader never hears the name flip together with the pressed state.
function paintAudioButton(button, pressed, meta) {
    if (!button)
        return;
    button.setAttribute("aria-pressed", String(pressed));
    button.setAttribute("aria-label", meta.name);
    const icon = button.querySelector("img");
    if (icon)
        icon.src = meta.src;
}
export function syncAudioButtons() {
    const soundSrc = state.sound ? "/assets/sound-on.svg" : "/assets/sound-off.svg";
    const musicSrc = state.music ? "/assets/music-on.svg" : "/assets/music-off.svg";
    const soundMeta = { name: "Sound effects", src: soundSrc };
    const musicMeta = { name: "Parlor music", src: musicSrc };
    SOUND_BUTTONS.map((sel) => audioButton(sel)).forEach((button) => paintAudioButton(button, state.sound, soundMeta));
    MUSIC_BUTTONS.map((sel) => audioButton(sel)).forEach((button) => paintAudioButton(button, state.music, musicMeta));
}
function onSoundToggle() {
    state.sound = !state.sound;
    saveSoundPreference(state.sound);
    if (state.sound)
        host.playSound("trade");
    syncAudioButtons();
    host.syncHomeMusic();
    renderProfileSummary();
}
function onMusicToggle() {
    state.music = !state.music;
    saveMusicPreference(state.music);
    syncAudioButtons();
    host.syncHomeMusic({ force: true });
    renderProfileSummary();
}
function proxyTo(target) {
    return () => audioButton(target)?.click();
}
function bindProxyButtons(selectors, target) {
    selectors.forEach((sel) => audioButton(sel)?.addEventListener("click", proxyTo(target)));
}
function bindPrimaryAudioToggles() {
    audioButton("#sound-toggle-btn")?.addEventListener("click", onSoundToggle);
    audioButton("#music-toggle-btn")?.addEventListener("click", onMusicToggle);
}
export function bindAudioControls(hooks) {
    host = { ...host, ...hooks };
    syncAudioButtons();
    bindPrimaryAudioToggles();
    bindProxyButtons(SOUND_PROXY_BUTTONS, "#sound-toggle-btn");
    bindProxyButtons(MUSIC_PROXY_BUTTONS, "#music-toggle-btn");
}

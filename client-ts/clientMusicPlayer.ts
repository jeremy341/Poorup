// Parlor soundtrack runtime. The app supplies its two existing media elements
// and keeps control of the enabled preference; this module owns only playback.
import {
  MUSIC_MANIFEST, MUSIC_PREFERENCES_STORAGE_KEY,
  resolveThemeTrack as resolveCatalogTrack, sanitizeThemeId as sanitizeCatalogTheme, sanitizeTrackId as sanitizeCatalogTrack,
} from "./clientMusicData.js";

import type {
  AudioChannel, MusicAudio, MusicFrame, MusicManifest, MusicMode, MusicPlayer, MusicPlayerOptions, MusicSnapshot,
  MusicStatus, PlayResult, ThemeSelectionOptions, TrackSelectionOptions,
} from "./clientMusicTypes.js";

type Media = MusicAudio | null | undefined;
type StoragePort = NonNullable<MusicPlayerOptions["storage"]>;
type SelectionMap = Partial<Record<string, string>>;
type SavedPreferences = Record<string, unknown>;
type TrackHistory = (string | null)[];

interface PlaybackRestore {
  current: string | null;
  queueIndex: number;
  theme?: string;
  mode?: MusicMode;
  loop?: boolean;
  shuffle?: boolean;
  selections?: SelectionMap;
  queue?: string[];
  history?: TrackHistory;
}

interface MusicLoad {
  readonly token: number;
  readonly incoming: AudioChannel;
  readonly element: MusicAudio;
  readonly restore: PlaybackRestore;
}

interface PlayerState {
  readonly audios: readonly [Media, Media];
  readonly manifest: MusicManifest;
  readonly storage: StoragePort;
  readonly announce: (status: MusicStatus) => void;
  readonly now: () => number;
  readonly requestFrame: (callback: () => void) => MusicFrame;
  readonly cancelFrame: (frame: MusicFrame) => void;
  readonly reducedMotion: boolean;
  readonly random: () => number;
  active: AudioChannel;
  transition: number;
  frame: MusicFrame | null;
  theme: string;
  current: string | null;
  mode: MusicMode;
  selections: SelectionMap;
  loop: boolean;
  shuffle: boolean;
  volume: number;
  status: MusicStatus;
  playing: boolean;
  playAttempt: number;
  pending: MusicAudio | null;
  pendingIndex: AudioChannel | null;
  blockedPending: MusicAudio | null;
  pendingRestore: PlaybackRestore | null;
  startedAt: number;
  queue: string[];
  queueIndex: number;
  history: TrackHistory;
}

// The existing shared JS allow-list accepts the same structural manifest from
// both the app and our test seam. Keep filtering in that canonical catalog.
const sanitizeThemeId = sanitizeCatalogTheme as (id: unknown, manifest: MusicManifest) => string;
const sanitizeTrackId = sanitizeCatalogTrack as (id: unknown, manifest: MusicManifest) => string | null;
const resolveThemeTrack = resolveCatalogTrack as (id: unknown, manifest: MusicManifest) => string | null;

const PREFS = MUSIC_PREFERENCES_STORAGE_KEY;
const DEFAULT_VOLUME = 0.16;
const clamp = (value: unknown, min: number, max: number) => Math.min(max, Math.max(min, Number(value) || 0));
function localStorageOrEmpty(): StoragePort {
  try { return globalThis.localStorage || {}; } catch { return {}; }
}

function createPlayerState(options: MusicPlayerOptions): PlayerState {
  const {
    audioA,
    audioB,
    manifest = MUSIC_MANIFEST,
    getThemeId = () => "original",
    storage = localStorageOrEmpty(),
    announce = () => {},
    now = () => Date.now(),
    requestFrame = fn => setTimeout(fn, 16),
    cancelFrame = id => clearTimeout(id),
    reducedMotion = false,
    random = Math.random
  } = options;
  const theme = sanitizeThemeId(getThemeId(), manifest);
  return {
    audios: [audioA, audioB],
    manifest,
    storage,
    announce,
    now,
    requestFrame,
    cancelFrame,
    reducedMotion,
    random,
    active: 0,
    transition: 0,
    frame: null,
    theme,
    current: resolveThemeTrack(theme, manifest),
    mode: "AUTO THEME",
    selections: {},
    loop: true,
    shuffle: false,
    volume: DEFAULT_VOLUME,
    status: "idle",
    playing: false,
    playAttempt: 0,
    pending: null,
    pendingIndex: null,
    blockedPending: null,
    pendingRestore: null,
    startedAt: now(),
    queue: [],
    queueIndex: 0,
    history: []
  };
}

function isRecord(value: unknown): value is SavedPreferences {
  if (value === null) return false;
  if (typeof value !== "object") return false;
  return !Array.isArray(value);
}

function restoreThemeSelections(state: PlayerState, saved: SavedPreferences) {
  if (isRecord(saved.selections)) {
    for (const [theme, track] of Object.entries(saved.selections)) {
      if (isAssignedTrack(state, theme, track)) state.selections[theme] = track;
    }
    return;
  }
  if (saved.selections) return;
  if (saved.mode !== "CUSTOM") return;
  const savedTrack = sanitizeTrackId(saved.track, state.manifest);
  if (!savedTrack) return;
  if (!themeTracks(state, state.theme).includes(savedTrack)) return;
  state.selections[state.theme] = savedTrack;
}

function applyRestoredThemeTrack(state: PlayerState) {
  const selectedTrack = state.selections[state.theme];
  state.current = selectedTrack || resolveThemeTrack(state.theme, state.manifest);
  state.mode = selectedTrack ? "CUSTOM" : "AUTO THEME";
}

function restorePreferences(state: PlayerState) {
  try {
    if (!state.storage.getItem) return;
    const saved: unknown = JSON.parse(state.storage.getItem(PREFS) || "{}");
    if (!isRecord(saved)) return;
    state.volume = Number.isFinite(Number(saved.volume)) ? clamp(saved.volume, 0, 1) : DEFAULT_VOLUME;
    state.shuffle = saved.shuffle === true;
    state.loop = saved.loop !== false;
    if (saved.theme) state.theme = sanitizeThemeId(saved.theme, state.manifest);
    restoreThemeSelections(state, saved);
    applyRestoredThemeTrack(state);
  } catch {
    // Storage is optional; a broken preference store must not block playback.
  }
}

function themeTracks(state: PlayerState, theme: unknown): readonly string[] {
  if (typeof theme !== "string" || !Object.prototype.hasOwnProperty.call(state.manifest.defaults, theme)) return [];
  const assigned = state.manifest.themes?.[theme];
  if (!Array.isArray(assigned)) return [];
  const queue: readonly string[] = assigned;
  return queue.filter(id => Boolean(sanitizeTrackId(id, state.manifest)));
}

function isAssignedTrack(state: PlayerState, theme: string, id: unknown): id is string {
  return typeof id === "string" && themeTracks(state, theme).includes(id);
}

function trackFor(state: PlayerState) {
  return state.current === null ? undefined : state.manifest.tracks[state.current];
}

function announceStatus(state: PlayerState, message: MusicStatus) {
  state.status = message;
  state.announce(message);
}

function persistPreferences(state: PlayerState) {
  state.audios.forEach(audio => {
    if (audio) audio.loop = state.loop;
  });
  try {
    state.storage.setItem?.(PREFS, JSON.stringify({
      volume: state.volume,
      shuffle: state.shuffle,
      loop: state.loop,
      mode: state.mode === "CUSTOM" ? "CUSTOM" : "AUTO THEME",
      theme: sanitizeThemeId(state.theme, state.manifest),
      track: sanitizeTrackId(state.current, state.manifest) || resolveThemeTrack(state.theme, state.manifest),
      selections: Object.fromEntries(Object.entries(state.selections).filter(([theme, track]) => isAssignedTrack(state, theme, track)))
    }));
  } catch {
    // Playback remains available if persistence is unavailable.
  }
}

function syncAudioVolume(state: PlayerState, audio: Media, index: number) {
  if (!audio) return;
  const active = index === state.active;
  if (!active) {
    audio.volume = 0;
    audio.loop = state.loop;
    return;
  }
  ensureAudioSource(state, audio);
  audio.volume = state.volume;
  audio.loop = state.loop;
}

function ensureAudioSource(state: PlayerState, audio: MusicAudio) {
  if (audio.src) return;
  const currentTrack = trackFor(state);
  if (!currentTrack) return;
  audio.src = currentTrack.src;
}

function setAudioVolumes(state: PlayerState) {
  state.audios.forEach((audio, index) => syncAudioVolume(state, audio, index));
}

function rebuildQueue(state: PlayerState) {
  const fallback = resolveThemeTrack(state.theme, state.manifest);
  const candidates = state.manifest.themes[state.theme] || (fallback ? [fallback] : []);
  const ids = [...new Set(candidates.filter(id => sanitizeTrackId(id, state.manifest)))];
  if (state.shuffle) {
    for (let index = ids.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(clamp(state.random(), 0, 0.999999) * (index + 1));
      const track = ids[index];
      const other = ids[swapIndex];
      if (track !== undefined && other !== undefined) [ids[index], ids[swapIndex]] = [other, track];
    }
  }
  state.queue = ids;
  state.queueIndex = Math.max(0, state.current === null ? -1 : state.queue.indexOf(state.current));
  state.history = [];
}

function handleNaturalEnd(state: PlayerState, audio: MusicAudio) {
  if (audio !== state.audios[state.active]) return;
  if (!state.playing) return;
  if (state.loop) {
    audio.currentTime = 0;
    audio.play?.();
    return;
  }
  state.playing = false;
  state.pending = null;
  state.blockedPending = null;
  announceStatus(state, "ended");
}

function connectEndedHandlers(state: PlayerState) {
  state.audios.forEach(audio => {
    if (audio) audio.addEventListener?.("ended", () => handleNaturalEnd(state, audio));
  });
}

function cancelFade(state: PlayerState) {
  if (state.frame === null) return;
  state.cancelFrame(state.frame);
  state.frame = null;
}

function rememberRestore(state: PlayerState, restore: PlaybackRestore) {
  state.pendingRestore = {
    ...restore,
    queue: restore.queue ? [...restore.queue] : undefined,
    history: restore.history ? [...restore.history] : undefined
  };
}

const opposite = (index: AudioChannel): AudioChannel => index === 0 ? 1 : 0;

function prepareTrackLoad(state: PlayerState, safe: string, restore: PlaybackRestore): MusicLoad | null {
  const token = ++state.transition;
  const incoming = opposite(state.active);
  const element = state.audios[incoming];
  const approvedTrack = state.manifest.tracks[safe];
  if (!element || !approvedTrack) return null;
  state.pending = element;
  state.pendingIndex = incoming;
  state.blockedPending = null;
  rememberRestore(state, restore);
  cancelFade(state);
  element.pause?.();
  // The nodes idle on preload="none"; the incoming track must load to fire canplay for the crossfade.
  element.preload = "metadata";
  element.src = approvedTrack.src;
  element.currentTime = 0;
  element.volume = 0;
  state.current = safe;
  state.startedAt = state.now();
  return { token, incoming, element, restore };
}

function transitionIsCurrent(state: PlayerState, context: MusicLoad) {
  return context.token === state.transition;
}

function finishTransition(state: PlayerState, context: MusicLoad) {
  if (!transitionIsCurrent(state, context)) return;
  state.active = context.incoming;
  state.pending = null;
  state.pendingIndex = null;
  state.blockedPending = null;
  context.element.volume = state.volume;
  state.audios[opposite(state.active)]?.pause?.();
  state.playing = true;
  setAudioVolumes(state);
  announceStatus(state, "playing");
}

function createFade(state: PlayerState, context: MusicLoad, duration: number) {
  const finish = () => finishTransition(state, context);
  return function rampIncomingVolume() {
    if (!transitionIsCurrent(state, context)) return;
    state.playing = true;
    const elapsed = (state.now() - state.startedAt) / duration;
    let ratio = Math.min(1, Math.max(0, elapsed));
    if (state.reducedMotion) ratio = 1;
    context.element.volume = state.volume * ratio;
    const outgoing = state.audios[state.active];
    if (outgoing) outgoing.volume = state.volume * (1 - ratio);
    if (ratio >= 1) finish();
    else state.frame = state.requestFrame(rampIncomingVolume);
  };
}

function restoreLoadedState(state: PlayerState, restore: PlaybackRestore) {
  state.current = restore.current;
  state.queueIndex = restore.queueIndex;
  if (restore.theme !== undefined) state.theme = restore.theme;
  if (restore.mode !== undefined) state.mode = restore.mode;
  if (restore.loop !== undefined) state.loop = restore.loop;
  if (restore.shuffle !== undefined) state.shuffle = restore.shuffle;
  if (restore.selections) state.selections = { ...restore.selections };
  if (restore.queue) state.queue = [...restore.queue];
  if (restore.history) state.history = [...restore.history];
}

function rollbackTrackLoad(state: PlayerState, context: MusicLoad) {
  if (!transitionIsCurrent(state, context)) return;
  cancelFade(state);
  state.transition += 1;
  state.pending = null;
  state.pendingIndex = null;
  state.blockedPending = null;
  state.pendingRestore = null;
  restoreLoadedState(state, context.restore);
  context.element.pause?.();
  setAudioVolumes(state);
  persistPreferences(state);
  announceStatus(state, "track-error");
}

function handleAutoplayBlocked(state: PlayerState, context: MusicLoad, playToken: number) {
  if (!transitionIsCurrent(state, context)) return;
  if (playToken !== state.playAttempt) return;
  state.blockedPending = context.element;
  state.audios.forEach((audio, index) => {
    if (index !== context.incoming) audio?.pause?.();
  });
  announceStatus(state, "autoplay-blocked");
}

function settleLoadPlay(state: PlayerState, context: MusicLoad, playToken: number, ramp: () => void, result: PlayResult) {
  if (result?.then) {
    result.then(ramp).catch(() => handleAutoplayBlocked(state, context, playToken));
    return;
  }
  ramp();
}

function startIncomingAudio(state: PlayerState, context: MusicLoad, ramp: () => void) {
  if (!transitionIsCurrent(state, context)) return;
  const playToken = ++state.playAttempt;
  try {
    const result = context.element.play?.();
    settleLoadPlay(state, context, playToken, ramp, result);
  } catch {
    handleAutoplayBlocked(state, context, playToken);
  }
}

function connectLoadHandlers(state: PlayerState, context: MusicLoad, ramp: () => void) {
  const element = context.element;
  if (typeof element.addEventListener !== "function") {
    startIncomingAudio(state, context, ramp);
    return;
  }
  const onReady = () => {
    element.removeEventListener?.("canplay", onReady);
    startIncomingAudio(state, context, ramp);
  };
  const onError = () => rollbackTrackLoad(state, context);
  element.addEventListener("canplay", onReady, { once: true });
  element.addEventListener("error", onError, { once: true });
  element.addEventListener("stalled", onError, { once: true });
}

function loadTrack(state: PlayerState, id: unknown, duration = 350, restore: PlaybackRestore = { current: state.current, queueIndex: state.queueIndex }) {
  const safe = sanitizeTrackId(id, state.manifest);
  if (!safe) {
    announceStatus(state, "track-unavailable");
    return false;
  }
  const context = prepareTrackLoad(state, safe, restore);
  if (!context) return false;
  const ramp = createFade(state, context, duration);
  connectLoadHandlers(state, context, ramp);
  persistPreferences(state);
  return true;
}

function selectTrack(state: PlayerState, id: unknown, { play = true }: TrackSelectionOptions = {}) {
  if (!isAssignedTrack(state, state.theme, id)) return false;
  const restore = { current: state.current, queueIndex: state.queueIndex, mode: state.mode, queue: [...state.queue], history: [...state.history], selections: { ...state.selections } };
  state.selections[state.theme] = id;
  state.mode = "CUSTOM";
  if (!state.queue.includes(id)) state.queue.push(id);
  state.queueIndex = state.queue.indexOf(id);
  state.history.push(state.current);
  if (!play) {
    stopPlayer(state);
    state.current = id;
    const activeAudio = state.audios[state.active];
    const track = state.manifest.tracks[id];
    if (activeAudio && track) {
      activeAudio.src = track.src;
      activeAudio.currentTime = 0;
    }
    setAudioVolumes(state);
    persistPreferences(state);
    return true;
  }
  return loadTrack(state, id, 350, restore);
}

function setTheme(state: PlayerState, id: unknown, { userInitiated = false, play = true }: ThemeSelectionOptions = {}) {
  const restore = {
    current: state.current,
    queueIndex: state.queueIndex,
    theme: state.theme,
    mode: state.mode,
    loop: state.loop,
    shuffle: state.shuffle,
    queue: [...state.queue],
    history: [...state.history]
  };
  const nextTheme = sanitizeThemeId(id, state.manifest);
  if (shouldIgnoreThemeChange(state, nextTheme, userInitiated)) return;
  state.theme = nextTheme;
  const target = state.selections[state.theme] || resolveThemeTrack(state.theme, state.manifest);
  state.mode = state.selections[state.theme] ? "CUSTOM" : "AUTO THEME";
  rebuildQueue(state);
  if (!target) {
    restoreLoadedState(state, restore);
    announceStatus(state, "track-unavailable");
    persistPreferences(state);
    return false;
  }
  if (!play) {
    stopPlayer(state);
    state.current = target;
    rebuildQueue(state);
    const activeAudio = state.audios[state.active];
    const track = state.manifest.tracks[target];
    if (activeAudio && track) {
      activeAudio.src = track.src;
      activeAudio.currentTime = 0;
    }
    setAudioVolumes(state);
    persistPreferences(state);
    return true;
  }
  state.current = target;
  return loadTrack(state, target, 650, restore);
}

function shouldIgnoreThemeChange(state: PlayerState, nextTheme: string, userInitiated: boolean) {
  if (userInitiated) return false;
  if (nextTheme !== state.theme) return false;
  return state.mode !== "CUSTOM";
}

function nextTrack(state: PlayerState) {
  if (!state.queue.length) {
    announceStatus(state, "track-unavailable");
    return false;
  }
  if (state.queueIndex < state.queue.length - 1) return advanceQueue(state);
  if (!state.loop) {
    announceStatus(state, "ended");
    state.audios[state.active]?.pause?.();
    return false;
  }
  return advanceQueue(state);
}

function advanceQueue(state: PlayerState) {
  const restore = { current: state.current, queueIndex: state.queueIndex, history: [...state.history] };
  const prior = state.current;
  state.queueIndex = (state.queueIndex + 1) % state.queue.length;
  state.history.push(prior);
  return loadTrack(state, state.queue[state.queueIndex], 350, restore);
}

function previousTrack(state: PlayerState) {
  if (!state.queue.length) {
    announceStatus(state, "track-unavailable");
    return false;
  }
  const elapsed = state.audios[state.active]?.currentTime ?? ((state.now() - state.startedAt) / 1000);
  if (elapsed > 3) {
    const activeAudio = state.audios[state.active];
    if (activeAudio) activeAudio.currentTime = 0;
    return true;
  }
  const restore = { current: state.current, queueIndex: state.queueIndex, history: [...state.history] };
  if (state.history.length) {
    const id = state.history.pop();
    state.queueIndex = Math.max(0, typeof id === "string" ? state.queue.indexOf(id) : -1);
    return loadTrack(state, id, 350, restore);
  }
  state.queueIndex = (state.queueIndex - 1 + state.queue.length) % state.queue.length;
  return loadTrack(state, state.queue[state.queueIndex], 350, restore);
}

function stopPlayer(state: PlayerState): false {
  cancelFade(state);
  state.transition += 1;
  state.playAttempt += 1;
  state.audios.forEach(audio => audio?.pause?.());
  state.pending = null;
  state.blockedPending = null;
  state.pendingRestore = null;
  state.pendingIndex = null;
  state.playing = false;
  setAudioVolumes(state);
  announceStatus(state, "paused");
  return false;
}

function retryBlockedPlayback(state: PlayerState, token: number) {
  const element = state.blockedPending;
  const pendingIndex = state.pendingIndex;
  if (!element || pendingIndex === null) return false;
  state.blockedPending = null;
  const complete = () => {
    if (token !== state.playAttempt) return;
    state.active = pendingIndex;
    state.pending = null;
    state.pendingIndex = null;
    state.playing = true;
    setAudioVolumes(state);
    announceStatus(state, "playing");
  };
  const failed = () => {
    if (token === state.playAttempt) announceStatus(state, "autoplay-blocked");
  };
  try {
    const result = element.play?.();
    settleDirectPlay(result, complete, failed);
  } catch {
    failed();
  }
  return true;
}

function isPlayingOrFading(state: PlayerState) {
  if (state.playing) return true;
  if (state.audios[state.active]?.paused === false) return true;
  if (!state.pending) return false;
  return state.frame !== null;
}

function restorePendingSnapshot(state: PlayerState) {
  if (!state.pendingRestore) return;
  restoreLoadedState(state, state.pendingRestore);
  state.pendingRestore = null;
}

function pauseTransition(state: PlayerState) {
  cancelFade(state);
  state.transition += 1;
  state.audios.forEach(audio => audio?.pause?.());
  state.pending = null;
  state.pendingIndex = null;
  restorePendingSnapshot(state);
  state.playing = false;
  setAudioVolumes(state);
  announceStatus(state, "paused");
  return false;
}

function settleDirectPlay(result: PlayResult, complete: () => void, failed: () => void) {
  if (result?.then) {
    result.then(complete).catch(failed);
    return;
  }
  complete();
}

function startDirectPlayback(state: PlayerState, token: number) {
  const index = state.pending ? state.pendingIndex : state.active;
  const element = index === null ? null : state.audios[index];
  if (index === null || !element) {
    announceStatus(state, "track-unavailable");
    return false;
  }
  state.audios.forEach((audio, audioIndex) => {
    if (audioIndex !== index) audio?.pause?.();
  });
  const complete = () => {
    if (token !== state.playAttempt) return;
    state.active = index;
    state.pending = null;
    state.pendingIndex = null;
    state.playing = true;
    setAudioVolumes(state);
    announceStatus(state, "playing");
  };
  const failed = () => {
    if (token !== state.playAttempt) return;
    state.playing = false;
    announceStatus(state, "autoplay-blocked");
  };
  try {
    const result = element.play?.();
    settleDirectPlay(result, complete, failed);
  } catch {
    failed();
  }
  return true;
}

function togglePlay(state: PlayerState) {
  const token = ++state.playAttempt;
  if (state.blockedPending) return retryBlockedPlayback(state, token);
  if (isPlayingOrFading(state)) return pauseTransition(state);
  return startDirectPlayback(state, token);
}

function snapshotPreferences(state: PlayerState): PlaybackRestore {
  return {
    current: state.current,
    queueIndex: state.queueIndex,
    theme: state.theme,
    mode: state.mode,
    loop: state.loop,
    shuffle: state.shuffle,
    queue: [...state.queue],
    history: [...state.history],
    selections: { ...state.selections },
  };
}

function playbackIsActive(state: PlayerState) {
  if (state.playing) return true;
  if (state.pending) return true;
  if (state.blockedPending) return true;
  return state.audios[state.active]?.paused === false;
}

function applyScalarPreferences(state: PlayerState, value: SavedPreferences) {
  if (Number.isFinite(Number(value.volume))) state.volume = clamp(value.volume, 0, 1);
  const previousShuffle = state.shuffle;
  state.shuffle = value.shuffle === true;
  state.loop = value.loop !== false;
  return previousShuffle;
}

function applySavedSelectionMap(state: PlayerState, selections: SavedPreferences) {
  const valid: [string, string][] = [];
  for (const [theme, track] of Object.entries(selections)) {
    if (isAssignedTrack(state, theme, track)) valid.push([theme, track]);
  }
  state.selections = Object.fromEntries(valid);
  applyRestoredThemeTrack(state);
}

function applyLegacyTrackSelection(state: PlayerState, value: SavedPreferences) {
  if (value.mode !== "CUSTOM") {
    state.mode = "AUTO THEME";
    return;
  }
  if (!isAssignedTrack(state, state.theme, value.track)) {
    state.mode = "AUTO THEME";
    return;
  }
  state.current = value.track;
  state.selections[state.theme] = value.track;
  state.mode = "CUSTOM";
}

function applySyncedTrackPreferences(state: PlayerState, value: SavedPreferences) {
  if (isRecord(value.selections)) {
    applySavedSelectionMap(state, value.selections);
    return;
  }
  applyLegacyTrackSelection(state, value);
}

function syncPlayingTrack(state: PlayerState, restore: PlaybackRestore) {
  restore.loop = state.loop;
  restore.shuffle = state.shuffle;
  rebuildQueue(state);
  if (loadTrack(state, state.current, 350, restore)) return true;
  restoreLoadedState(state, restore);
  setAudioVolumes(state);
  return false;
}

function syncStoppedTrack(state: PlayerState) {
  stopPlayer(state);
  const activeAudio = state.audios[state.active];
  const track = trackFor(state);
  if (activeAudio && track) {
    activeAudio.src = track.src;
    activeAudio.currentTime = 0;
  }
  rebuildQueue(state);
  setAudioVolumes(state);
  return true;
}

function syncTrackPlayback(state: PlayerState, restore: PlaybackRestore, wasPlaying: boolean) {
  if (wasPlaying) return syncPlayingTrack(state, restore);
  return syncStoppedTrack(state);
}

function syncPreferences(state: PlayerState, raw: unknown) {
  try {
    const value: unknown = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!isRecord(value)) return false;
    const restore = snapshotPreferences(state);
    const wasPlaying = playbackIsActive(state);
    const previousShuffle = applyScalarPreferences(state, value);
    applySyncedTrackPreferences(state, value);
    if (state.current !== restore.current) return syncTrackPlayback(state, restore, wasPlaying);
    if (state.shuffle !== previousShuffle) rebuildQueue(state);
    setAudioVolumes(state);
    return true;
  } catch {
    return false;
  }
}

function toggleShuffle(state: PlayerState) {
  state.shuffle = !state.shuffle;
  state.mode = "CUSTOM";
  rebuildQueue(state);
  persistPreferences(state);
  return state.shuffle;
}

function toggleLoop(state: PlayerState) {
  state.loop = !state.loop;
  state.mode = "CUSTOM";
  persistPreferences(state);
  return state.loop;
}

function seek(state: PlayerState, fraction: unknown) {
  const value = clamp(fraction, 0, 1);
  const duration = Number(state.audios[state.active]?.duration) || 0;
  const activeAudio = state.audios[state.active];
  if (activeAudio) activeAudio.currentTime = duration * value;
  return value;
}

function setVolume(state: PlayerState, value: unknown) {
  state.volume = clamp(value, 0, 1);
  setAudioVolumes(state);
  persistPreferences(state);
  return state.volume;
}

function resetToThemeTrack(state: PlayerState) {
  const restore = {
    current: state.current,
    queueIndex: state.queueIndex,
    theme: state.theme,
    mode: state.mode,
    loop: state.loop,
    shuffle: state.shuffle,
    queue: [...state.queue],
    history: [...state.history],
    selections: { ...state.selections }
  };
  state.mode = "AUTO THEME";
  state.loop = true;
  state.shuffle = false;
  delete state.selections[state.theme];
  state.current = resolveThemeTrack(state.theme, state.manifest);
  rebuildQueue(state);
  if (!state.current) {
    restoreLoadedState(state, restore);
    announceStatus(state, "track-unavailable");
    return false;
  }
  return loadTrack(state, state.current, 350, restore);
}

function snapshot(state: PlayerState): MusicSnapshot {
  return {
    theme: state.theme,
    currentTrackId: state.current,
    selectedTrackId: state.selections[state.theme] || resolveThemeTrack(state.theme, state.manifest),
    title: trackFor(state)?.title,
    mode: state.mode,
    loop: state.loop,
    shuffle: state.shuffle,
    volume: state.volume,
    status: state.status,
    playing: state.playing,
    currentTime: state.audios[state.active]?.currentTime || 0,
    queue: [...state.queue],
    history: [...state.history]
  };
}

export function createMusicPlayer(options: MusicPlayerOptions = {}): MusicPlayer {
  const state = createPlayerState(options);
  restorePreferences(state);
  rebuildQueue(state);
  // Music is off until the user starts it: setting the source below must not download the track.
  state.audios.forEach(audio => { if (audio) audio.preload = "none"; });
  setAudioVolumes(state);
  connectEndedHandlers(state);
  return {
    syncPreferences: raw => syncPreferences(state, raw),
    stop: () => stopPlayer(state),
    pause: () => stopPlayer(state),
    setTheme: (id, settings) => setTheme(state, id, settings),
    selectTrack: (id, settings) => selectTrack(state, id, settings),
    togglePlay: () => togglePlay(state),
    toggleShuffle: () => toggleShuffle(state),
    toggleLoop: () => toggleLoop(state),
    next: () => nextTrack(state),
    previous: () => previousTrack(state),
    seek: fraction => seek(state, fraction),
    setVolume: value => setVolume(state, value),
    resetToThemeTrack: () => resetToThemeTrack(state),
    snapshot: () => snapshot(state)
  };
}

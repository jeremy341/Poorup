export type MusicMode = "AUTO THEME" | "CUSTOM";
export type MusicStatus = "idle" | "playing" | "paused" | "ended" | "autoplay-blocked" | "track-error" | "track-unavailable";
export type AudioChannel = 0 | 1;
export type MusicFrame = number | ReturnType<typeof setTimeout>;
export type PlayResult = Promise<void> | void;

export interface MusicTrack {
  readonly src: string;
  readonly status: string;
  readonly title?: string;
}

export interface MusicManifest {
  readonly tracks: Readonly<Partial<Record<string, MusicTrack>>>;
  readonly defaults: Readonly<Partial<Record<string, string>>>;
  readonly themes: Readonly<Partial<Record<string, readonly string[]>>>;
}

// Native HTMLAudioElement satisfies this interface; lightweight test adapters
// can omit loading events and return immediately from play().
export interface MusicAudio {
  src: string;
  volume: number;
  currentTime: number;
  readonly duration?: number;
  readonly paused: boolean;
  preload?: string;
  loop?: boolean;
  play?(): PlayResult;
  pause?(): void;
  addEventListener?(type: "ended" | "canplay" | "error" | "stalled", handler: () => void, options?: { once: boolean }): void;
  removeEventListener?(type: "canplay", handler: () => void): void;
}

export interface MusicPlayerOptions {
  readonly audioA?: MusicAudio | null;
  readonly audioB?: MusicAudio | null;
  readonly manifest?: MusicManifest;
  readonly getThemeId?: () => unknown;
  readonly storage?: Partial<Pick<Storage, "getItem" | "setItem">>;
  readonly announce?: (status: MusicStatus) => void;
  readonly now?: () => number;
  readonly requestFrame?: (callback: () => void) => MusicFrame;
  readonly cancelFrame?: (frame: MusicFrame) => void;
  readonly reducedMotion?: boolean;
  readonly random?: () => number;
}

export interface TrackSelectionOptions {
  readonly play?: boolean;
}

export interface ThemeSelectionOptions extends TrackSelectionOptions {
  readonly userInitiated?: boolean;
}

export interface MusicSnapshot {
  readonly theme: string;
  readonly currentTrackId: string | null;
  readonly selectedTrackId: string | null;
  readonly title: string | undefined;
  readonly mode: MusicMode;
  readonly loop: boolean;
  readonly shuffle: boolean;
  readonly volume: number;
  readonly status: MusicStatus;
  readonly playing: boolean;
  readonly currentTime: number;
  readonly queue: readonly string[];
  readonly history: readonly (string | null)[];
}

export interface MusicPlayer {
  syncPreferences(raw: unknown): boolean;
  stop(): false;
  pause(): false;
  setTheme(id: unknown, options?: ThemeSelectionOptions): boolean | undefined;
  selectTrack(id: unknown, options?: TrackSelectionOptions): boolean;
  togglePlay(): boolean;
  toggleShuffle(): boolean;
  toggleLoop(): boolean;
  next(): boolean;
  previous(): boolean;
  seek(fraction: unknown): number;
  setVolume(value: unknown): number;
  resetToThemeTrack(): boolean;
  snapshot(): MusicSnapshot;
}

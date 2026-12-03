// Type contract for the shared browser URL, without compiling client-ts into the server output.
export interface MusicCatalogTrack {
  readonly id: string;
  readonly title: string;
  readonly artist: string;
  readonly src: string;
  readonly status: 'approved';
  readonly license: string;
  readonly source: string;
  readonly attribution?: string;
}

export interface MusicCatalog {
  readonly tracks: Readonly<Record<string, MusicCatalogTrack>>;
  readonly defaults: Readonly<Record<string, string>>;
  readonly themes: Readonly<Record<string, readonly string[]>>;
}

export interface MusicLookups {
  readonly tracks?: Readonly<Partial<Record<string, { readonly status?: unknown } | null>>> | null;
  readonly defaults?: Readonly<Partial<Record<string, unknown>>> | null;
}

export const MUSIC_MANIFEST: MusicCatalog;
export const MUSIC_PREFERENCES_STORAGE_KEY: "poorup.music.preferences";
export function sanitizeTrackId(value: unknown, manifest?: MusicLookups | null): string | null;
export function sanitizeThemeId(value: unknown, manifest?: MusicLookups | null): string;
export function resolveThemeTrack(themeId: unknown, manifest?: MusicLookups | null): string | null;

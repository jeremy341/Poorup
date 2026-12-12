// Composes the unchanged directory with its browser skyline, clipboard and timers.
import { createRoomsController } from "./roomsController.js";

type RoomsHost = Parameters<typeof createRoomsController>[0];
type Skyline = readonly (readonly [number, number, number, number])[];
type SkylinePalette = { readonly far?: string; readonly near?: string; readonly light?: string };

type RoomsDependencies = Omit<RoomsHost, "state" | "paintHomeSkyline" | "copyText" | "setTimeout" | "clearTimeout"> & {
  readonly state: RoomsHost["state"] & { readonly themeId: string };
  getTheme(id: string): { readonly skyline: { readonly home: Skyline }; readonly palette: SkylinePalette };
  paintSkyline(layer: Element | null, art: Skyline, palette: SkylinePalette): void;
  getWindow(): Pick<Window, "setTimeout" | "clearTimeout">;
  getClipboard(): Pick<Clipboard, "writeText"> | undefined;
};

const HOME_SKYLINE_LAYERS = ["#home-skyline", "#home-skyline-copy", "#home-skyline-copy-2", "#home-skyline-copy-3"] as const;

export function createRoomsUi({ getTheme, paintSkyline, getClipboard, getWindow, ...roomDependencies }: RoomsDependencies) {
  const { state, getDocument } = roomDependencies;
  return createRoomsController({
    ...roomDependencies,
    paintHomeSkyline: () => {
      const theme = getTheme(state.themeId);
      HOME_SKYLINE_LAYERS.forEach(selector => paintSkyline(getDocument().querySelector(selector), theme.skyline.home, theme.palette));
    },
    copyText: value => getClipboard()?.writeText(value),
    setTimeout: (run, delay) => getWindow().setTimeout(run, delay),
    clearTimeout: timer => getWindow().clearTimeout(timer),
  });
}

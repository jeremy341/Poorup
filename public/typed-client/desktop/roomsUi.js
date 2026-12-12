// Composes the unchanged directory with its browser skyline, clipboard and timers.
import { createRoomsController } from "./roomsController.js";
const HOME_SKYLINE_LAYERS = ["#home-skyline", "#home-skyline-copy", "#home-skyline-copy-2", "#home-skyline-copy-3"];
export function createRoomsUi({ getTheme, paintSkyline, getClipboard, getWindow, ...roomDependencies }) {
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

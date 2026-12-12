// Keep the browser and server content contracts on the same renderer.
import { MUSIC_MANIFEST } from "./clientMusicData.js";
import { renderAboutContent as renderWithTracks } from "./typed-client/desktop/aboutContent.js";

export { ABOUT_FAQ } from "./typed-client/desktop/aboutContent.js";
export const renderAboutContent = () => renderWithTracks(MUSIC_MANIFEST.tracks);

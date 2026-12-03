// Browser composition. One initial served title cache per document/module.
import { createDocumentTitleUpdater } from "./typed-client/desktop/documentMeta.js";

export {
  metadataConfig, renderDocumentMeta, PREVIEW_PATH, PREVIEW_WIDTH, PREVIEW_HEIGHT, PREVIEW_TYPE,
} from "./typed-client/desktop/documentMeta.js";
export const setDocumentMeta = createDocumentTitleUpdater({
  getDocument: () => globalThis.document,
  getLocation: () => globalThis.location,
});

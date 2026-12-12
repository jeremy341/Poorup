// Browser composition for the face-only account appearance helper.
import { state, upsertProfile, getAppearanceMeta, syncLocalAppearance, buildPlayers, saveAccountSession } from "./clientState.js";
import { saveActiveDesignId, APPEARANCES } from "./clientSanitize.js";
import { faceGridFromPreset } from "./clientSprites.js";
import { createAccountAppearance } from "./typed-client/desktop/accountAppearance.js";

export const { accountAppearancePayload, adoptAccountAppearance, saveFaceToAccount } = createAccountAppearance({
  state,
  presets: APPEARANCES,
  upsertProfile,
  getAppearanceMeta,
  syncLocalAppearance,
  buildPlayers,
  saveAccountSession,
  saveActiveDesignId,
  faceGridFromPreset,
  getFetch: () => globalThis.fetch,
});

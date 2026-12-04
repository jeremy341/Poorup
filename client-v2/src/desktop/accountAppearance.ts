// Face-only browser projection and persistence. Cookie/session identity and
// the account endpoint remain owned by their existing controllers.
import type { AppearanceChoice, PixelFace } from "./lobbySetup.js";
import type { SavedDesign } from "./profileDesigns.js";

type FaceGrid = PixelFace["grid"];
type AccountFace = { readonly color: string; readonly avatarGrid: FaceGrid };
type AccountFaceSettings = { readonly color?: string | null; readonly avatarGrid?: FaceGrid | null };
type AccountSession = { readonly sessionToken?: string };
type FaceSaveResult = { success: true } | { success: false; skipped: true } | { success: false; skipped?: false; error: string };

interface FaceSaveReply {
  readonly success?: boolean;
  readonly account?: unknown;
  readonly error?: string;
}

interface AppearanceState<Players> {
  readonly account?: AccountSession | null;
  readonly profiles: readonly SavedDesign[];
  readonly alias: string;
  readonly phase: string;
  appearance: AppearanceChoice;
  tableAppearanceOverride: AppearanceChoice | null;
  players: Players;
}

interface AccountAppearanceHost<Players> {
  readonly state: AppearanceState<Players>;
  readonly presets: { readonly length: number };
  getAppearanceMeta(choice: AppearanceChoice): AccountFaceSettings & { readonly color: string };
  faceGridFromPreset(index: number, color: string): FaceGrid;
  upsertProfile(profile: SavedDesign): SavedDesign | "limit" | null;
  saveActiveDesignId(id: string): void;
  syncLocalAppearance(): void;
  buildPlayers(choice: AppearanceChoice, alias: string): Players;
  saveAccountSession(session: { sessionToken: string; account: unknown }): void;
  getFetch(): typeof globalThis.fetch | undefined;
}

const ACCOUNT_DESIGN_ID = "pf_account";

function sameFace(color: unknown, grid: unknown, otherColor: unknown, otherGrid: unknown) {
  if (String(color).toLowerCase() !== String(otherColor).toLowerCase()) return false;
  return JSON.stringify(grid) === JSON.stringify(otherGrid);
}

function faceRequestHeaders(session: AccountSession): Record<string, string> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (session.sessionToken) headers["x-poorup-session-token"] = session.sessionToken;
  return headers;
}

export function createAccountAppearance<Players>({
  state, presets, getAppearanceMeta, faceGridFromPreset, upsertProfile, saveActiveDesignId,
  syncLocalAppearance, buildPlayers, saveAccountSession, getFetch,
}: AccountAppearanceHost<Players>) {
  function activeFace() {
    const meta = getAppearanceMeta(state.appearance);
    const choice = state.appearance;
    const grid = meta.avatarGrid || faceGridFromPreset(typeof choice === "number" ? choice : 0, meta.color);
    return { color: meta.color, grid };
  }

  /** What the server account should store for the design the player just chose. */
  function accountAppearancePayload(choice: AppearanceChoice): AccountFace {
    const meta = getAppearanceMeta(choice);
    const index = typeof choice === "number" && choice >= 0 && choice < presets.length ? choice : 0;
    return { color: meta.color, avatarGrid: meta.avatarGrid || faceGridFromPreset(index, meta.color) };
  }

  /** Returns true when the active design changed. Safe to call on every account payload. */
  function adoptAccountAppearance(account?: AccountFaceSettings | null) {
    if (!account || !Array.isArray(account.avatarGrid) || !account.color) return false;
    const current = activeFace();
    if (sameFace(current.color, current.grid, account.color, account.avatarGrid)) return false;

    let target: SavedDesign | undefined = state.profiles.find(profile => sameFace(profile.color, profile.avatarGrid, account.color, account.avatarGrid));
    if (!target) {
      const saved = upsertProfile({ id: ACCOUNT_DESIGN_ID, designName: "MY FACE", color: account.color, avatarGrid: account.avatarGrid });
      if (!saved || saved === "limit") return false;
      target = saved;
    }
    state.appearance = target.id;
    state.tableAppearanceOverride = null;
    saveActiveDesignId(target.id);
    syncLocalAppearance();
    if (state.phase === "home" || state.phase === "setup") state.players = buildPlayers(state.appearance, state.alias);
    return true;
  }

  function faceSaveOutcome(response: Pick<Response, "ok">, payload: FaceSaveReply | null): FaceSaveResult {
    if (response.ok && payload?.success && payload.account) {
      // Preserve the established completion path: use the current session on
      // readback, not a second independently cached source of account state.
      saveAccountSession({ sessionToken: state.account!.sessionToken || "", account: payload.account });
      return { success: true };
    }
    return { success: false, error: payload?.error || "Could not save your face to the account." };
  }

  /** Saves a face to the signed-in account over the cookie-authenticated endpoint. */
  async function saveFaceToAccount(face: AccountFace): Promise<FaceSaveResult> {
    if (!state.account) return { success: false, skipped: true };
    const request = getFetch();
    if (typeof request !== "function") return { success: false, skipped: true };
    const headers = faceRequestHeaders(state.account);
    try {
      const response = await request("/account/profile", {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify({ color: face.color, avatarGrid: face.avatarGrid }),
      });
      const payload: FaceSaveReply | null = await response.json().catch(() => null);
      return faceSaveOutcome(response, payload);
    } catch {
      return { success: false, error: "Could not reach the server to save your face." };
    }
  }

  return { accountAppearancePayload, adoptAccountAppearance, saveFaceToAccount };
}

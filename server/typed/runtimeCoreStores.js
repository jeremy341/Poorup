import path from 'node:path';
import { resolveAuxiliaryStorePaths, resolveRetiredStorePaths, resolveStorePaths } from './serverStorePaths.js';
import { TelemetryStore } from './telemetryModule.js';
export function openRuntimeCoreStores({ env, dataDirectory, analyticsRollupStore, noteLoginLockout, AccountStore, SocialStore, MatchStore, AchievementStore, RetiredAccountStore, }) {
    const storePaths = resolveStorePaths(env);
    const auxiliaryStorePaths = resolveAuxiliaryStorePaths(env);
    const retiredStorePaths = resolveRetiredStorePaths(env);
    // Exclude short-lived room snapshots, maintenance state and the session or
    // recovery stores. Restoring those files could restore revoked credentials or
    // bring back an expired maintenance window. The audit trail is backed up.
    const allStorePaths = {
        ...storePaths,
        ...auxiliaryStorePaths,
        ...retiredStorePaths,
        ...(dataDirectory ? { adminAudit: path.join(dataDirectory, 'admin-audit.json') } : {}),
    };
    const accountStore = new AccountStore(storePaths.accounts, { onLockout: noteLoginLockout });
    const socialStore = new SocialStore(storePaths.social);
    const matchStore = new MatchStore(storePaths.matches);
    const achievementStore = new AchievementStore(storePaths.achievements);
    const retiredAccountStore = new RetiredAccountStore({
        seasonsPath: retiredStorePaths.seasons,
        cosmeticsPath: retiredStorePaths.cosmetics,
    });
    const telemetryStore = new TelemetryStore(auxiliaryStorePaths.telemetry, { rollupStore: analyticsRollupStore });
    return { auxiliaryStorePaths, allStorePaths, accountStore, socialStore, matchStore, achievementStore, retiredAccountStore, telemetryStore };
}

// Node's delay is a signed 32-bit value. Keep oversized operator settings from
// silently running a periodic task on every tick.
const MAX_TIMER_DELAY_MS = 2_147_483_647;
export function boundedTimerDelay(value) {
    const number = Number(value);
    if (!Number.isFinite(number) || number <= 0)
        return value;
    return Math.min(MAX_TIMER_DELAY_MS, Math.floor(number));
}
export function startRuntimeBackups({ backupDirectory, configuredIntervalMs, allStorePaths, isBackupStoreCandidate, isQuarantinedStore, backupJsonStores, incrementMetric, }) {
    let backupHealth = { configured: false, fresh: true, lastRunAt: null, failures: 0 };
    const getBackupHealth = () => backupHealth;
    if (!backupDirectory)
        return { backupIntervalMs: null, getBackupHealth };
    const backupIntervalMs = Math.min(MAX_TIMER_DELAY_MS, Math.max(60_000, Number(configuredIntervalMs) || 15 * 60 * 1000));
    backupHealth = { ...backupHealth, configured: true, fresh: false };
    function includeStore(file) {
        if (typeof file !== 'string')
            return false;
        try {
            return isBackupStoreCandidate(file);
        }
        catch {
            return isQuarantinedStore(file);
        }
    }
    function runBackup(directory) {
        try {
            // Only include stores that have been written. A fresh volume remains ready
            // when there is nothing to back up, while quarantined stores still count.
            const existingFiles = new Set(Object.values(allStorePaths).filter(includeStore));
            if (!existingFiles.size) {
                backupHealth = { ...backupHealth, fresh: true, lastRunAt: new Date().toISOString() };
                return;
            }
            const presentPaths = Object.fromEntries(Object.entries(allStorePaths).filter((entry) => typeof entry[1] === 'string' && existingFiles.has(entry[1])));
            const result = backupJsonStores(presentPaths, directory);
            backupHealth = {
                ...backupHealth, fresh: result.success, lastRunAt: new Date().toISOString(),
                failures: result.success ? backupHealth.failures : backupHealth.failures + 1,
            };
            if (!result.success) {
                incrementMetric('backup-failures', { scope: 'all' });
                console.error('Backup rotation failed: one or more stores could not be copied.');
            }
        }
        catch (error) {
            incrementMetric('backup-failures', { scope: 'all' });
            backupHealth = { ...backupHealth, fresh: false, lastRunAt: new Date().toISOString(), failures: backupHealth.failures + 1 };
            console.error('Backup rotation failed:', error);
        }
    }
    runBackup(backupDirectory);
    const backupTimer = setInterval(runBackup, backupIntervalMs, backupDirectory);
    backupTimer.unref?.();
    return { backupIntervalMs, getBackupHealth };
}

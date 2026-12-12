// Compatibility entry point while server consumers migrate to TypeScript.
export { listBackupCopies, backupJsonFile, backupJsonStores, isBackupStoreCandidate, pruneBackupsByAge, eraseAccountFromBackups, anonymizeAccountInBackups, createBackupRetentionAdapter, verifyBackup, restoreJsonBackup } from './typed/backupStore.js';

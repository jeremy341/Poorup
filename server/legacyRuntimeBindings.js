// Adapts the still-JavaScript domain/service modules to the typed entry.
// Importing these bindings does not start the network, open stores or schedule timers.
import { isDurableGameEvent } from '../public/gameActionIds.js';
import { GAME_ACTION_CATALOG } from './serverSocketGame.js';
import express from 'express';
import { RoomManager } from './gameLogic.js';
import { AccountStore } from './accountStore.js';
import { SocialStore } from './socialStore.js';
import { MatchStore } from './matchStore.js';
import { AchievementStore } from './achievementStore.js';
import { createBotAdvisor } from './botAdvisor.js';
import { createSafeEmitter } from './socketHandlerSupport.js';
import { createSocialApi } from './socketSocialApi.js';
import { createRuntime } from './socketRuntime.js';
import { registerAccountSocketHandlers } from './serverSocketAccount.js';
import { registerGameSocketHandlers } from './serverSocketGame.js';
import { registerSocialSocketHandlers } from './serverSocketSocial.js';
import { backupJsonStores, isBackupStoreCandidate, createBackupRetentionAdapter } from './backupStore.js';
import { assertPersistenceMode } from './persistenceMode.js';
import { registerMaintenanceAccessRoutes } from './maintenanceAccess.js';
import { createAdminAuditLog } from './adminAuditLog.js';
import { registerAdminOpsRoutes } from './adminOpsRoutes.js';
import { registerAdminAppRoutes } from './adminAppRoutes.js';
import { createRoomActivityTracker } from './adminOpsReports.js';
import { normalizeAdminIds } from './analyticsApi.js';
import { createPseudonymizer } from './analyticsPrivacy.js';
import { createAnalyticsRollupStore } from './analyticsRollupStore.js';
import { createMetadataRouter, gateIndexEnv, indexingWarning, metadataConfig } from './metadata.js';
import { registerSeoRoutes } from './seoRoutes.js';
import { registerAccountHttpRoutes, createRequestAccount } from './accountHttpRoutes.js';
import { registerAnalyticsRoutes } from './analyticsRoutes.js';
import { registerInternalRoutes } from './internalRoutes.js';
import { renderErrorPage as errorPage } from './errorPage.js';
import { isQuarantinedStore, loadJson, writeJson } from './storeIO.js';
import { createAuthoritativeStore } from './authoritativeStore.js';
import { createRoomPersistence } from './roomStore.js';
import { createPubSubAdapter } from './pubsubAdapter.js';
import { registerAiProviderRoutes } from './aiProviderRoutes.js';
import { createSessionStore, parseCookieHeader, SESSION_COOKIE_NAME } from './sessionStore.js';
import { createMailAdapter } from './mailAdapter.js';
import { createAccountRecovery } from './accountRecovery.js';
import { createAccountDeletionCoordinator } from './accountDeletion.js';
import { buildAccountExport } from './accountExport.js';
import { RetiredAccountStore } from './retiredAccountStore.js';
import { createRetentionJob } from './retentionJob.js';


export const legacyRuntimeBindings = {
  createApp: express, staticMiddleware: express.static, assertPersistenceMode,
  metadataConfig, indexingWarning, errorPage,
  RoomManager, normalizeAdminIds, loadJson, writeJson, createAuthoritativeStore, createPubSubAdapter, createRoomPersistence,
  createPseudonymizer, createAnalyticsRollupStore, createAdminAuditLog, createRoomActivityTracker, registerMaintenanceAccessRoutes, registerAdminAppRoutes,
  gateIndexEnv, createMetadataRouter, registerSeoRoutes, AccountStore, SocialStore, MatchStore, AchievementStore, RetiredAccountStore,
  parseCookieHeader, sessionCookieName: SESSION_COOKIE_NAME, createSessionStore, createRequestAccount, createMailAdapter,
  createAccountRecovery, isBackupStoreCandidate, isQuarantinedStore, backupJsonStores, createBotAdvisor,
  registerAiProviderRoutes, registerAdminOpsRoutes, createSocialApi, createRuntime,
  createBackupRetentionAdapter, createAccountDeletionCoordinator, createRetentionJob, buildAccountExport, registerAccountHttpRoutes,
  registerAnalyticsRoutes, registerInternalRoutes, eventCatalog: GAME_ACTION_CATALOG, isDurable: isDurableGameEvent,
  createSafeOn: createSafeEmitter,
  registerAccount: registerAccountSocketHandlers, registerGame: registerGameSocketHandlers, registerSocial: registerSocialSocketHandlers,
};

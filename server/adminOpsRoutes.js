// Compatibility entry for typed operator route registration and composition.
import express from 'express';
import { setAnalyticsNoStoreHeaders } from './analyticsApi.js';
import { createAdminGuard, jsonBodyErrorHandler } from './adminOpsGuard.js';
import { buildOpsBots, buildOpsRooms, buildOpsStatus } from './adminOpsReports.js';
import { summarizeRuntimeMetrics } from './metricsRegistry.js';
import { normalizeAnalyticsQuery } from './analyticsProjection.js';
import { cleanText, MAX_MESSAGE_LENGTH } from './maintenanceState.js';
import { registerAdminOpsRoutes as registerTypedAdminOpsRoutes } from './typed/adminOpsRoutes.js';
export { MAX_DEADLINE_MS } from './typed/adminOpsRoutes.js';

export function registerAdminOpsRoutes(app, dependencies) {
  return registerTypedAdminOpsRoutes(app, {
    ...dependencies,
    createRouter: express.Router, json: express.json, setAnalyticsNoStoreHeaders, createAdminGuard, jsonBodyErrorHandler,
    buildOpsStatus, buildOpsRooms, buildOpsBots, summarizeRuntimeMetrics, normalizeAnalyticsQuery, cleanText, maxMessageLength: MAX_MESSAGE_LENGTH,
  });
}

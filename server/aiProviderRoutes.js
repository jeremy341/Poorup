// Adapt the legacy Express and provider manager to strict HTTP route registration.
import express from 'express';
import { setAnalyticsNoStoreHeaders } from './analyticsApi.js';
import { ProviderConfigError } from './aiProviderConfig.js';
import { createAdminGuard, jsonBodyErrorHandler } from './adminOpsGuard.js';
import { registerAiProviderRoutes as registerTypedAiProviderRoutes } from './typed/aiProviderRoutes.js';

export function registerAiProviderRoutes(app, options = {}) {
  return registerTypedAiProviderRoutes(app, {
    ...options,
    createRouter: express.Router, json: express.json, createAdminGuard, jsonBodyErrorHandler,
    setAnalyticsNoStoreHeaders, ProviderConfigError,
  });
}

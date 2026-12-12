// Compatibility entry for the typed account HTTP surface. Supply existing
// Express and legacy services while their own modules are migrated.
import express from 'express';
import { withAdminFlag } from './analyticsApi.js';
import { escapeHtmlText, renderErrorPage } from './errorPage.js';
import { parseCookieHeader, SESSION_COOKIE_NAME } from './sessionStore.js';
import {
  createRequestAccount as createTypedRequestAccount,
  registerAccountHttpRoutes as registerTypedAccountHttpRoutes,
} from './typed/accountHttpRoutes.js';

const cookies = { parseCookieHeader, sessionCookieName: SESSION_COOKIE_NAME };

export function createRequestAccount(dependencies) {
  return createTypedRequestAccount({ ...dependencies, ...cookies });
}

export function registerAccountHttpRoutes(app, dependencies) {
  return registerTypedAccountHttpRoutes(app, {
    ...dependencies,
    ...cookies,
    withAdminFlag,
    escapeHtmlText,
    renderErrorPage,
    json: express.json,
    urlencoded: express.urlencoded,
  });
}

// Compatibility entry for the typed credential service and Express routes.
import express from 'express';
import { registerMaintenanceAccessRoutes as registerTypedMaintenanceAccessRoutes } from './typed/maintenanceAccessRoutes.js';

export * from './typed/maintenanceAccess.js';

export function registerMaintenanceAccessRoutes(app, options = {}) {
  return registerTypedMaintenanceAccessRoutes(app, { ...options, createRouter: express.Router, json: express.json });
}

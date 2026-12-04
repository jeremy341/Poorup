// Compatibility entry for the typed internal operator routes.
import express from 'express';
import { registerInternalRoutes as registerTypedInternalRoutes } from './typed/internalRoutes.js';

export function registerInternalRoutes(app, dependencies) {
  return registerTypedInternalRoutes(app, { ...dependencies, json: express.json });
}

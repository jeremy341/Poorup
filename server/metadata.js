// Compatibility entry for metadata helpers and the Express middleware factory.
import express from 'express';
import { createMetadataRouter as createTypedMetadataRouter } from './typed/metadata.js';
export * from './typed/metadata.js';

export function createMetadataRouter(options) {
  return createTypedMetadataRouter(express.Router, options);
}

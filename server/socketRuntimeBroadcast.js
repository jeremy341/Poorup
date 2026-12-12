// Compatibility entry for the typed socket broadcast domain and legacy collaborators.
import { annotateMatchAchievements, recordMatchStartTelemetry, recordMatchTelemetryOnce } from './matchTelemetry.js';
import { readBotProviderStatus } from './botStatus.js';
import { buildMatchRecordOptions } from './roomSetup.js';
import { SPONSORSHIP_HUMAN_WINDOW_MS } from './sponsorshipLogic.js';
import { getRoomForSocket } from './socketHandlerSupport.js';
import { createBroadcastDomain as createTypedBroadcastDomain } from './typed/socketRuntimeBroadcast.js';

export function createBroadcastDomain(ctx) {
  return createTypedBroadcastDomain(ctx, {
    annotateMatchAchievements, recordMatchStartTelemetry, recordMatchTelemetryOnce,
    readBotProviderStatus, buildMatchRecordOptions, getRoomForSocket,
    sponsorshipHumanWindowMs: SPONSORSHIP_HUMAN_WINDOW_MS,
  });
}

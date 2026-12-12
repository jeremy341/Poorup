// Compatibility exports for the existing readonly reports and the Release controls.
export {
  escapeHtml, formatDuration, formatClock, formatStamp, healthMarkup, roomsMarkup,
  botsMarkup, AUDIT_LIMIT, auditMarkup, auditHealthMarkup,
} from './typed-client/desktop/adminReportMarkup.js';
export {
  formatCountdown, releaseMarkup, releaseActions, RELEASE_COPY, LOCKOUT_COPY, lockoutView,
} from './typed-client/desktop/adminReleaseMarkup.js';

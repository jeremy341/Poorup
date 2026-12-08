import type { ApiFailure } from './types';

// What a failed read says. A 503 names the service and its status and shows the server's own message;
// it never guesses a cause such as "quiet" or "stale". Only dataQuality.stale on a success says that.
export function failureCopy(error: ApiFailure, subject: string): { title: string; detail: string } {
  switch (error.kind) {
    case 'denied':
      return { title: 'Admin access required', detail: 'This view needs a signed-in admin session. Sign in with an admin account on the game site, then refresh.' };
    case 'rate-limited':
      return {
        title: 'Too many requests',
        detail: error.retryAfterSeconds ? `The server asked you to wait ${error.retryAfterSeconds} seconds before another refresh.` : 'The server asked you to wait before another refresh.',
      };
    case 'network':
      return { title: 'Cannot reach the server', detail: error.message };
    case 'malformed':
      return { title: 'Unexpected response', detail: error.message };
    case 'refused':
      return { title: 'Request refused', detail: error.message };
    default:
      return {
        title: error.status === 503 ? `${subject} unavailable (503)` : `${subject} unavailable`,
        detail: error.message,
      };
  }
}

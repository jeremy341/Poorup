// Compatibility entry point while server consumers migrate to TypeScript.
export { SESSION_COOKIE_NAME, DEFAULT_IDLE_TTL_MS, DEFAULT_ABSOLUTE_TTL_MS, parseCookieHeader, createSessionStore, tokenHash } from './typed/sessionStore.js';

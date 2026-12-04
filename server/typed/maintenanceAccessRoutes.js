import { createHttpRateLimiter } from './httpRateLimiter.js';
import { sameOrigin } from './adminOpsGuard.js';
const FAILED = Object.freeze({ success: false, error: 'Sign-in failed.' });
/**
 *   GET  /maintenance/unlock   404 when no password is set; else { success, available: true, bypass }
 *   POST /maintenance/unlock   { password }: 200 + cookie | 401 | 429 | 403 | 400 | 413 | 404
 *   POST /maintenance/logout   always 200, clears the cookie and revokes its token
 */
const notFound = (res) => res.status(404).json({ success: false, error: 'Not found.' });
const NOT_VALID_JSON = 'The request body is not valid JSON.';
function isSecureRequest(req, forceSecure) {
    return forceSecure === true || req.secure === true;
}
function noStore(_req, res, next) {
    res.setHeader('Cache-Control', 'no-store');
    next();
}
function requireUnlockEnabled(access) {
    return (_req, res, next) => (access.enabled ? next() : notFound(res));
}
function requireSameOrigin(publicOrigin) {
    return (req, res, next) => (sameOrigin(req, publicOrigin) ? next() : res.status(403).json({ success: false, error: 'Origin is not allowed.' }));
}
function unlockStatus(access) {
    return (req, res) => {
        if (!access.enabled)
            return notFound(res);
        const bypass = access.isGrantActive(access.grantFromCookieHeader(req.headers.cookie));
        return res.json({ success: true, available: true, bypass });
    };
}
function unlockResponse(access, res, result, secure) {
    if (result.ok) {
        res.setHeader('Set-Cookie', access.cookie(result.token, { secure }));
        return res.json({ success: true, expiresAt: new Date(result.expiresAt).toISOString() });
    }
    if (result.status === 429) {
        res.setHeader('Retry-After', String(result.retryAfterSeconds));
        return res.status(429).json({ success: false, error: 'Too many attempts. Try again later.' });
    }
    return res.status(401).json(FAILED);
}
function unlockAttempt(access, forceSecure) {
    return async (req, res, next) => {
        try {
            const candidate = req.body && typeof req.body === 'object' ? req.body.password : undefined;
            const result = await access.attempt(req.ip || req.socket?.remoteAddress, candidate);
            return unlockResponse(access, res, result, isSecureRequest(req, forceSecure));
        }
        catch {
            // Never forward to the app's error handler: it logs error messages.
            return next(new Error('maintenance unlock failed'));
        }
    };
}
function logout(access, forceSecure) {
    return (req, res) => {
        access.revoke(access.grantFromCookieHeader(req.headers.cookie));
        res.setHeader('Set-Cookie', access.clearCookie({ secure: isSecureRequest(req, forceSecure) }));
        return res.json({ success: true });
    };
}
// Body-parser failures carry a message that can quote the raw body (and so
// the password). They are answered here and never logged.
function answerBodyError(error, _req, res, next) {
    if (!error?.type)
        return next(error);
    return res.status(error.type === 'entity.too.large' ? 413 : 400).json({ success: false, error: NOT_VALID_JSON });
}
export function registerMaintenanceAccessRoutes(app, { access, publicOrigin = '', forceSecure = false, trustProxy = false, unlockRateLimit = { max: 10, windowMs: 60_000 }, createRouter, json, }) {
    const router = createRouter();
    const limiter = createHttpRateLimiter({ max: unlockRateLimit.max, windowMs: unlockRateLimit.windowMs, trustProxy });
    router.use(noStore);
    router.get('/unlock', unlockStatus(access));
    router.post('/unlock', requireUnlockEnabled(access), requireSameOrigin(publicOrigin), limiter, json({ limit: '2kb' }), unlockAttempt(access, forceSecure));
    router.post('/logout', requireSameOrigin(publicOrigin), logout(access, forceSecure));
    router.use(answerBodyError);
    app.use('/maintenance', router);
    return router;
}

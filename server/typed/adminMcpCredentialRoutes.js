import { AdminMcpCredentialError } from './adminMcpCredentials.js';
import { jsonBodyErrorHandler as sharedJsonBodyErrorHandler } from './adminOpsGuard.js';
const ISSUE_FIELDS = new Set(['name', 'scope', 'expiresInDays']);
function safeErrorStatus(error) {
    if (!(error instanceof AdminMcpCredentialError))
        return 500;
    return error.code === 'TOKEN_LIMIT' ? 409 : 400;
}
function issueInput(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body))
        return null;
    const record = body;
    const keys = Object.keys(record);
    if (keys.length !== ISSUE_FIELDS.size || keys.some(key => !ISSUE_FIELDS.has(key)))
        return null;
    if (typeof record.name !== 'string' || typeof record.scope !== 'string' || typeof record.expiresInDays !== 'number')
        return null;
    return { name: record.name, scope: record.scope, expiresInDays: record.expiresInDays };
}
function publicCredentials(credentials) {
    return credentials.map(({ id, name, scope, createdAt, expiresAt }) => ({ id, name, scope, createdAt, expiresAt }));
}
export function registerAdminMcpCredentialRoutes(app, { store, accountStore = null, accountResolver = null, adminIds = [], publicOrigin = '', now, createRouter, json, createAdminGuard, setAnalyticsNoStoreHeaders, jsonBodyErrorHandler = sharedJsonBodyErrorHandler, writeLimiter, }) {
    const router = createRouter();
    const { requireAdmin, writeGuard } = createAdminGuard({
        accountStore,
        accountResolver,
        adminIds,
        publicOrigin,
        writeLimitMessage: 'Too many credential changes. Try again shortly.',
        now,
    });
    const limitWrites = writeLimiter || writeGuard;
    const jsonBody = json({ limit: '4kb' });
    const noStore = (_req, res, next) => {
        setAnalyticsNoStoreHeaders(res);
        return next();
    };
    // Mount this as its own exact endpoint subrouter so its auth and parser
    // middleware cannot run for any other /admin/ops request.
    router.get('/', noStore, requireAdmin, (req, res) => {
        try {
            const owner = req.adminAccountId;
            if (!owner)
                return res.status(401).json({ success: false, error: 'Account session required.' });
            return res.json({ success: true, tokens: publicCredentials(store.list(owner)) });
        }
        catch {
            return res.status(500).json({ success: false, error: 'Credentials could not be loaded.' });
        }
    });
    router.post('/', noStore, requireAdmin, jsonBody, limitWrites, (req, res) => {
        const owner = req.adminAccountId;
        if (!owner)
            return res.status(401).json({ success: false, error: 'Account session required.' });
        const input = issueInput(req.body);
        if (!input)
            return res.status(400).json({ success: false, error: 'Provide a name, read or operate scope, and whole-day expiry.' });
        try {
            const issued = store.issue(owner, input);
            return res.status(201).json({ success: true, token: issued.token, credential: issued.credential });
        }
        catch (error) {
            return res.status(safeErrorStatus(error)).json({
                success: false,
                error: error instanceof AdminMcpCredentialError ? error.message : 'Credential could not be saved.',
            });
        }
    });
    router.delete('/:id', noStore, requireAdmin, limitWrites, (req, res) => {
        const owner = req.adminAccountId;
        if (!owner)
            return res.status(401).json({ success: false, error: 'Account session required.' });
        try {
            if (!store.revoke(owner, req.params?.id))
                return res.status(404).json({ success: false, error: 'Credential not found.' });
            return res.json({ success: true });
        }
        catch {
            return res.status(500).json({ success: false, error: 'Credential could not be revoked.' });
        }
    });
    router.use(jsonBodyErrorHandler);
    app.use('/admin/ops/mcp-credentials', router);
    return router;
}

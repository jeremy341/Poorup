import path from 'node:path';
const SPA_PATHS = new Set(['/', '/play', '/rooms', '/profile', '/rankings', '/social', '/rules', '/admin/analytics']);
function isStaticRequest(requestPath) {
    return requestPath.startsWith('/assets/')
        || requestPath.startsWith('/themes/')
        || requestPath.startsWith('/client')
        || requestPath.startsWith('/css/')
        || requestPath === '/favicon.svg';
}
export function registerPublicPageRoutes(app, { env, publicPath, publicOrigin, gateIndexEnv, createMetadataRouter, registerSeoRoutes, }) {
    const pageEnv = gateIndexEnv(env);
    const indexFile = path.join(publicPath, 'index.html');
    // Serve per-route metadata and explicit crawler responses before the generic SPA fallback.
    app.use(createMetadataRouter({ env: pageEnv, indexFile }));
    registerSeoRoutes(app, { env, pageEnv, publicOrigin });
    app.get('/{*path}', (req, res, next) => {
        if (req.path.startsWith('/socket.io'))
            return next();
        if (!SPA_PATHS.has(req.path) || isStaticRequest(req.path))
            return next();
        res.sendFile(indexFile, err => {
            if (err)
                next(err);
        });
    });
}

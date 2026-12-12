import path from 'node:path';

type PageHandler = (
  request: { path: string },
  response: { sendFile(file: string, callback: (error?: unknown) => void): unknown },
  next: (error?: unknown) => unknown,
) => unknown;
type PageRouter = {
  use(handler: PageHandler): unknown;
  get(pattern: string, handler: PageHandler): unknown;
};
type Dependencies<A> = {
  env: NodeJS.ProcessEnv;
  publicPath: string;
  publicOrigin: string;
  gateIndexEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv;
  createMetadataRouter(options: { env: NodeJS.ProcessEnv; indexFile: string }): PageHandler;
  registerSeoRoutes(app: A, options: { env: NodeJS.ProcessEnv; pageEnv: NodeJS.ProcessEnv; publicOrigin: string }): unknown;
};

const SPA_PATHS = new Set(['/', '/play', '/rooms', '/profile', '/rankings', '/social', '/rules', '/admin/analytics']);

function isStaticRequest(requestPath: string) {
  return requestPath.startsWith('/assets/')
    || requestPath.startsWith('/themes/')
    || requestPath.startsWith('/client')
    || requestPath.startsWith('/css/')
    || requestPath === '/favicon.svg';
}

export function registerPublicPageRoutes<A extends PageRouter>(app: A, {
  env, publicPath, publicOrigin, gateIndexEnv, createMetadataRouter, registerSeoRoutes,
}: Dependencies<A>) {
  const pageEnv = gateIndexEnv(env);
  const indexFile = path.join(publicPath, 'index.html');
  // Serve per-route metadata and explicit crawler responses before the generic SPA fallback.
  app.use(createMetadataRouter({ env: pageEnv, indexFile }));
  registerSeoRoutes(app, { env, pageEnv, publicOrigin });
  app.get('/{*path}', (req, res, next) => {
    if (req.path.startsWith('/socket.io')) return next();
    if (!SPA_PATHS.has(req.path) || isStaticRequest(req.path)) return next();
    res.sendFile(indexFile, err => {
      if (err) next(err);
    });
  });
}

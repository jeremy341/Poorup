type Request = { path?: string };
type ErrorPage = (title: string, message: string) => string;
type Response = {
  headersSent?: boolean;
  status(code: number): Response;
  json(body: object): unknown;
  type(format: string): Response;
  send(body: string): unknown;
};
type Next = (error?: unknown) => unknown;
type ErrorWithStatus = { status?: unknown; statusCode?: unknown; message?: string };
type Metrics = { incrementMetric(name: string, details: { source: string }): unknown };
type Handler<R, S> = (req: R, res: S, next: Next) => unknown;
type ErrorHandlerOptions = { metrics?: Metrics | null; errorPage?: ErrorPage; log?: (...args: unknown[]) => void };
// Express 4 does not catch a promise an async handler rejects, and the process
// treats an unhandled rejection as fatal (server.js crash guards). Wrapping an
// async handler hands the failure to the error middleware as a plain 500.
export function asyncRoute<R = Request, S = Response>(handler: Handler<R, S>) {
  return (req: R, res: S, next: Next) => {
    try {
      const result = handler(req, res, next);
      if (result && typeof (result as { catch?: unknown }).catch === 'function') (result as PromiseLike<unknown> & { catch(fn: Next): unknown }).catch(next);
    } catch (error) {
      next(error);
    }
  };
}

const API_PREFIX = /^\/(?:account|admin|internal)(?:\/|$)/;

// Messages for JSON answers, and the HTML page copy where it differs. Nothing here echoes the request, the route or a stack trace.
const CLIENT_ERROR_MESSAGES: Readonly<Record<number, string>> = Object.freeze({
  404: 'Not found.',
  405: 'This method is not allowed here.',
  413: 'The request is too large.',
  415: 'The request encoding is not supported.',
  421: 'This host is not served here.',
});
const CLIENT_ERROR_HTML_MESSAGES: Readonly<Record<number, string>> = Object.freeze({ 404: 'That route is not part of this parlor.' });
const CLIENT_ERROR_HTML_TITLES: Readonly<Record<number, string>> = Object.freeze({ 404: '404 · Table not found', 405: '405 · Method not allowed', 421: '421 · Wrong host' });

function clientErrorMessage(status: number) {
  return CLIENT_ERROR_MESSAGES[status] || 'The request could not be read.';
}

// Terminal error middleware. A 4xx the framework raised (bad JSON, oversized or wrongly encoded body, undecodable URL) is the
// caller's fault: it answers with that status and is not counted as a server error, so an anonymous client cannot raise the
// admin error counter. Everything else is a 500.
function isClientStatus(status: number) {
  return status >= 400 && status < 500;
}

function answerClientError(req: Request, res: Response, status: number, errorPage: ErrorPage) {
  if (API_PREFIX.test(req.path || '')) return res.status(status).json({ success: false, error: clientErrorMessage(status) });
  const title = CLIENT_ERROR_HTML_TITLES[status] || `${status} · Bad request`;
  return res.status(status).type('html').send(errorPage(title, CLIENT_ERROR_HTML_MESSAGES[status] || clientErrorMessage(status)));
}

// A 4xx this app answers on purpose (unknown route, disallowed method, wrong host). API paths get the same JSON shape as every other
// client error; everything else gets the HTML error page.
export function answerHttpError(req: Request, res: Response, status: number, errorPage: ErrorPage) {
  return answerClientError(req, res, status, errorPage);
}

function answerServerError(metrics: Metrics | null, log: (...args: unknown[]) => void, error: ErrorWithStatus | null | undefined, res: Response, errorPage: ErrorPage) {
  metrics?.incrementMetric('error-count', { source: 'http' });
  log('HTTP request failed:', error?.message || 'unknown error');
  return res.status(500).type('html').send(errorPage('500 · Parlor unavailable', 'The table is temporarily offline. Try again shortly.'));
}

export function createHttpErrorHandler({ metrics = null, errorPage, log = console.error }: ErrorHandlerOptions = {}) {
  return function httpErrorHandler(error: ErrorWithStatus | null | undefined, req: Request, res: Response, next: Next) {
    if (res.headersSent) return next(error);
    const status = Number(error?.status || error?.statusCode);
    if (isClientStatus(status)) return answerClientError(req, res, status, errorPage!);
    return answerServerError(metrics, log, error, res, errorPage!);
  };
}

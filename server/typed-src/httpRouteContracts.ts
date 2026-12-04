// Minimum Express 4 surface shared by typed route registration modules.
// Request bodies and parsed query values are untrusted at this boundary.
export type RouteRequest = {
  path?: string;
  method: string;
  headers: { cookie?: string };
  get(name: string): string | undefined;
  is(mediaType: string): string | false | null;
  query?: Record<string, unknown>;
  body?: Record<string, unknown>;
};
export type RouteResponse = {
  setHeader(name: string, value: string): unknown;
  status(code: number): RouteResponse;
  type(format: string): RouteResponse;
  json(body: object): unknown;
  send(body: string): unknown;
};
export type RouteNext = (error?: unknown) => unknown;
export type RouteHandler<R extends RouteRequest> = (req: R, res: RouteResponse, next: RouteNext) => unknown;
export type HttpRouter<R extends RouteRequest> = {
  get(path: string, ...handlers: RouteHandler<R>[]): unknown;
  post(path: string, ...handlers: RouteHandler<R>[]): unknown;
};
export type JsonParser<R extends RouteRequest> = (options: { limit: string }) => RouteHandler<R>;
export type FormParser<R extends RouteRequest> = (options: { limit: string; extended: boolean }) => RouteHandler<R>;

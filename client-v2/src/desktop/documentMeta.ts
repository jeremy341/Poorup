/*
 * Document metadata stays small and policy-safe. The server can
 * use the same shape when it renders a route, while the client owns titles and
 * live announcements as views change.
 */
type IndexPolicy = "index,follow" | "noindex,nofollow";

interface MetadataEnvironment {
  readonly POORUP_PUBLIC_ORIGIN?: unknown;
  readonly POORUP_INDEX_POLICY?: unknown;
  readonly POORUP_PREVIEW_PATH?: unknown;
  readonly POORUP_META_DESCRIPTION?: unknown;
}

interface MetadataOptions extends MetadataEnvironment {
  readonly env?: unknown;
  readonly origin?: unknown;
  readonly indexPolicy?: unknown;
  readonly previewPath?: unknown;
  readonly description?: unknown;
  readonly path?: unknown;
  readonly title?: unknown;
  readonly status?: unknown;
  readonly roomCode?: unknown;
}

interface DocumentViewOptions {
  readonly view?: unknown;
  readonly status?: unknown;
  readonly roomCode?: unknown;
}

interface DocumentMetaHost {
  getDocument(): Pick<Document, "title" | "querySelector"> | undefined;
  getLocation(): Pick<Location, "pathname"> | undefined;
}

const PREVIEW_PATH = "/assets/social/poorup-og-1200x630.png";
const PREVIEW_WIDTH = 1200;
const PREVIEW_HEIGHT = 630;
const PREVIEW_TYPE = "image/png";
const PRIVATE_PATH = /^(?:\/admin(?:\/|$)|\/game(?:\/|$)|\/play(?:\/|$)|\/rooms(?:\/|$)|\/profile(?:\/|$)|\/rankings(?:\/|$)|\/social(?:\/|$))/i;

function cleanText(value: unknown, fallback = "") {
  return String(value ?? fallback).replace(/[<>]/g, "").trim();
}

function cleanPath(value: unknown, fallback = "/") {
  const path = cleanText(value, fallback);
  if (!path || !path.startsWith("/") || path.startsWith("//")) return fallback;
  return path;
}

function normalizeOrigin(value: unknown) {
  const raw = cleanText(value);
  if (!raw) return "";
  try {
    const url = new URL(raw);
    if (!["http:", "https:"].includes(url.protocol)) return "";
    if (url.pathname !== "/" || url.search || url.hash) return "";
    if (url.username || url.password) return "";
    return url.origin;
  } catch {
    return "";
  }
}

function normalizePolicy(value: unknown, fallback: IndexPolicy): IndexPolicy {
  const policy = cleanText(value).toLowerCase().replace(/\s+/g, "");
  if (policy === "index,follow" || policy === "noindex,nofollow") return policy;
  return fallback;
}

function isMetadataEnvironment(value: unknown): value is MetadataEnvironment {
  return value !== null && typeof value === "object";
}

function sourceOptions(options: MetadataOptions) {
  const env = isMetadataEnvironment(options.env) ? options.env : options;
  return {
    origin: options.origin ?? env.POORUP_PUBLIC_ORIGIN ?? "",
    indexPolicy: options.indexPolicy ?? env.POORUP_INDEX_POLICY,
    previewPath: options.previewPath ?? env.POORUP_PREVIEW_PATH,
    description: options.description ?? env.POORUP_META_DESCRIPTION,
    path: options.path ?? "/",
    title: options.title ?? "Poorup",
    status: options.status,
    roomCode: options.roomCode,
  };
}

export function metadataConfig(options: MetadataOptions = {}) {
  const source = sourceOptions(options);
  const origin = normalizeOrigin(source.origin);
  const path = cleanPath(source.path);
  const defaultPolicy = origin && !PRIVATE_PATH.test(path) ? "index,follow" : "noindex,nofollow";
  const indexPolicy = !origin || PRIVATE_PATH.test(path)
    ? "noindex,nofollow"
    : normalizePolicy(source.indexPolicy, defaultPolicy);
  const previewPath = cleanPath(source.previewPath, PREVIEW_PATH);
  const description = cleanText(source.description);
  const title = cleanText(source.title, "Poorup");
  return {
    origin,
    path,
    indexPolicy,
    previewPath,
    previewWidth: PREVIEW_WIDTH,
    previewHeight: PREVIEW_HEIGHT,
    previewType: PREVIEW_TYPE,
    description,
    title,
    canonicalUrl: origin ? `${origin}${path}` : "",
    previewUrl: origin && previewPath ? `${origin}${previewPath}` : "",
  };
}

function escapeAttribute(value: unknown) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function renderDocumentMeta(options: MetadataOptions = {}) {
  // Re-normalize at the renderer boundary. Callers may pass a precomputed
  // object, but its origin and absolute URLs are still untrusted input.
  const meta = metadataConfig(options);
  const tags = [
    `<meta name="robots" content="${escapeAttribute(meta.indexPolicy)}">`,
    `<meta name="description" content="${escapeAttribute(meta.description || "")}">`,
    `<meta property="og:title" content="${escapeAttribute(meta.title || "Poorup")}">`,
    `<meta property="og:description" content="${escapeAttribute(meta.description || "")}">`,
    `<meta property="og:type" content="website">`,
    `<meta name="twitter:card" content="${meta.previewUrl ? "summary_large_image" : "summary"}">`,
  ];
  if (meta.canonicalUrl && meta.origin) {
    tags.push(`<link rel="canonical" href="${escapeAttribute(meta.canonicalUrl)}">`);
    tags.push(`<meta property="og:url" content="${escapeAttribute(meta.canonicalUrl)}">`);
  }
  if (meta.previewUrl && meta.origin) {
    tags.push(`<meta property="og:image" content="${escapeAttribute(meta.previewUrl)}">`);
    tags.push(`<meta property="og:image:width" content="${PREVIEW_WIDTH}">`);
    tags.push(`<meta property="og:image:height" content="${PREVIEW_HEIGHT}">`);
    tags.push(`<meta property="og:image:type" content="${PREVIEW_TYPE}">`);
    tags.push(`<meta name="twitter:image" content="${escapeAttribute(meta.previewUrl)}">`);
  }
  return tags.join("\n");
}

// The server writes search-facing titles and descriptions for these pages
// (server/metadata.js). The client keeps the served title on the URL it was
// served for instead of replacing it with the generic in-app name, so a
// JavaScript-rendering crawler reads the same copy as a crawler without JS.
const PUBLIC_PATHS = new Set(["/", "/about", "/rules"]);

const VIEW_TITLES: Readonly<Record<string, string>> & { readonly home: string } = Object.freeze({
  home: "Poorup | Home",
  profile: "Poorup | Profile",
  game: "Poorup | Table",
  setup: "Poorup | Table setup",
  lobby: "Poorup | Lobby",
  rankings: "Poorup | Rankings",
  social: "Poorup | Parlor social",
  rules: "Poorup | Rules",
  about: "Poorup | About",
  admin: "Poorup | Operator console",
  analytics: "Poorup | Analytics",
});

function rememberServedTitle({ getDocument, getLocation }: DocumentMetaHost) {
  let servedPage: { path: string; title: string } | false | null = null;

  return function servedTitleForCurrentPath() {
    if (servedPage === null) {
      const path = String(getLocation()?.pathname || "");
      const title = cleanText(getDocument()?.title);
      servedPage = PUBLIC_PATHS.has(path) && title ? { path, title } : false;
    }
    if (!servedPage) return "";
    const current = String(getLocation()?.pathname || "");
    return current === servedPage.path ? servedPage.title : "";
  };
}

function roomTitleFormatter(key: string, roomCode: unknown) {
  const code = String(roomCode || "").trim().toUpperCase();
  const show = ["game", "lobby", "setup"].includes(key) && /^[A-Z0-9]{6}$/.test(code);
  return (base: string) => show ? `${base} | ${code}` : base;
}

function publishTitle(document: ReturnType<DocumentMetaHost["getDocument"]>, title: string, announcement: string) {
  if (!document) return;
  if (document.title !== title) document.title = title;
  const announcer = document.querySelector("[data-document-announcer]") || document.querySelector("#system-announcer");
  if (announcer) announcer.textContent = announcement;
}

export function createDocumentTitleUpdater({ getDocument, getLocation }: DocumentMetaHost) {
  const servedTitleForCurrentPath = rememberServedTitle({ getDocument, getLocation });

  return function setDocumentMeta({ view = "home", status = "", roomCode = "" }: DocumentViewOptions = {}) {
    const key = cleanText(view).toLowerCase();
    // Keep the server's keyword-bearing title while the browser is on the URL it
    // was served for; every other view and route keeps its own in-app title.
    const servedTitle = servedTitleForCurrentPath();
    const appTitle = VIEW_TITLES[key] || VIEW_TITLES.home;
    const baseTitle = servedTitle || appTitle;
    const withRoom = roomTitleFormatter(key, roomCode);
    const title = withRoom(baseTitle);
    // The live announcement stays short: it is read aloud, not ranked.
    const announcementTitle = withRoom(appTitle);
    const safeStatus = cleanText(status);
    const announcement = safeStatus
      ? `${announcementTitle}: ${safeStatus}`
      : announcementTitle;
    publishTitle(getDocument(), title, announcement);
    return { title, announcement };
  };
}

export { PREVIEW_PATH, PREVIEW_WIDTH, PREVIEW_HEIGHT, PREVIEW_TYPE };

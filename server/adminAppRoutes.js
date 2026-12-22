// HTTP shell for the isolated Admin Desk app (admin/dist). These are HTML page and asset routes only:
// /admin/ops/*, /admin/ai/* and /admin/analytics/{summary,balance,drilldown} keep their own routers and
// are never matched here. Global security headers, robots policy and the admin API guards are unchanged.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const moduleDir = path.dirname(fileURLToPath(import.meta.url));

export const ADMIN_DESK_PAGES = Object.freeze([
  '/admin', '/admin/', '/admin/overview', '/admin/rooms', '/admin/analytics',
  '/admin/analytics/match-health', '/admin/analytics/economy',
  '/admin/release', '/admin/audit', '/admin/bots', '/admin/providers', '/admin/diagnostics', '/admin/mcp',
]);

// Vite names bundles from a hash that can hold letters, digits, `_` and `-` (index-Dljg3yWT.js, index-B-PAfVJt.css).
// A name with no such suffix (theme-init.js, favicon.svg) is served no-cache.
const HASHED_ASSET = /^assets\/.*[.-][0-9A-Za-z_-]{8,}\.[a-z0-9]+$/i;

function insideDirectory(root, relative) {
  let decoded;
  try { decoded = decodeURIComponent(relative); } catch { return null; }
  if (!decoded || decoded.includes('\0') || decoded.includes('\\')) return null;
  const segments = decoded.split('/').filter(Boolean);
  if (!segments.length || segments.some(segment => segment.startsWith('.') || segment === '')) return null;
  const file = path.resolve(root, ...segments);
  return file.startsWith(root + path.sep) ? file : null;
}

function isFile(file) {
  try { return fs.statSync(file).isFile(); } catch { return false; }
}

function noIndexHeaders(res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
}

function sendHtml(file, res, next) {
  noIndexHeaders(res);
  res.type('html');
  // Callers pass server-owned paths; a checkout under a dot folder must still be served.
  return res.sendFile(file, { dotfiles: 'allow' }, error => { if (error) next(error); });
}

function deskPage(deskIndex) {
  return (req, res, next) => {
    const destination = deskRedirect(req.query);
    if (!destination) return sendHtml(deskIndex, res, next);
    noIndexHeaders(res);
    return res.redirect(302, destination);
  };
}

function deskRedirect(query) {
  if (query.admin === 'provider') return '/admin/providers';
  if (query.tab === 'bots') return '/admin/bots';
  return null;
}

function legacyPage(req, res) {
  const queryIndex = req.originalUrl.indexOf('?');
  const query = queryIndex < 0 ? '' : req.originalUrl.slice(queryIndex);
  const botPage = req.path === '/admin/bots' || req.path === '/admin/providers';
  noIndexHeaders(res);
  return res.redirect(302, `/admin/legacy${!query && botPage ? '?tab=bots' : query}`);
}

function deskAsset(root, deskReady) {
  return (req, res, next) => {
    if (!deskReady) return next();
    const relative = req.path.replace(/^\/admin\//, '');
    const file = insideDirectory(root, relative);
    if (!file) return next();
    fs.stat(file, (error, stat) => {
      if (error || !stat.isFile()) return next();
      const hashed = HASHED_ASSET.test(relative);
      res.setHeader('Cache-Control', hashed ? 'public, max-age=31536000, immutable' : 'no-cache');
      res.type(path.extname(file));
      return res.sendFile(file, { dotfiles: 'allow' }, sendError => { if (sendError) next(sendError); });
    });
  };
}

/**
 * @param {import('express').Express} app
 * @param {{publicPath?: string, adminDistPath?: string, mode?: string}} options
 */
export function registerAdminAppRoutes(app, { publicPath, adminDistPath, mode = process.env.POORUP_ADMIN_UI } = {}) {
  const root = path.resolve(adminDistPath || path.join(moduleDir, '..', 'admin', 'dist'));
  const legacyIndex = path.join(publicPath || path.join(moduleDir, '..', 'public'), 'index.html');
  const deskIndex = path.join(root, 'index.html');
  const enabled = String(mode || '').trim().toLowerCase() === 'desk';

  // If the opt-in shell was not built, use legacy pages instead. Only the Desk intercepts /admin/analytics.
  // Check once at registration; synchronous file checks per request previously blocked the event loop.
  const deskReady = enabled && isFile(deskIndex);
  if (deskReady) app.get(ADMIN_DESK_PAGES, deskPage(deskIndex));
  else app.get(ADMIN_DESK_PAGES.filter(page => page !== '/admin/analytics'), legacyPage);

  // The legacy console stays reachable by URL in both modes. It uses the same session and API.
  app.get('/admin/legacy', (_req, res, next) => sendHtml(legacyIndex, res, next));

  // Named root files (copied from admin/public by Vite) and Vite's hashed bundle directory.
  const assetHandler = deskAsset(root, deskReady);
  app.get(['/admin/theme-init.js', '/admin/favicon.svg', '/admin/third-party-licenses.txt', '/admin/assets/*assetPath'], assetHandler);
}

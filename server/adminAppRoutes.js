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
  '/admin/release', '/admin/audit', '/admin/bots', '/admin/providers', '/admin/diagnostics',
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
  return res.sendFile(file, error => { if (error) next(error); });
}

/**
 * @param {import('express').Express} app
 * @param {{publicPath?: string, adminDistPath?: string, legacyMode?: string|boolean}} options
 */
export function registerAdminAppRoutes(app, { publicPath, adminDistPath, legacyMode } = {}) {
  const root = path.resolve(adminDistPath || path.join(moduleDir, '..', 'admin', 'dist'));
  const legacyIndex = path.join(publicPath || path.join(moduleDir, '..', 'public'), 'index.html');
  const deskIndex = path.join(root, 'index.html');
  const legacy = typeof legacyMode === 'boolean'
    ? legacyMode
    : String(legacyMode ?? process.env.POORUP_ADMIN_UI ?? '').trim().toLowerCase() === 'legacy';

  // The desk shell only wins for pages it can actually serve. Without a build, every page keeps the
  // legacy console, so a checkout that has not built admin/ still boots and serves the old UI.
  // Checked once at registration: a per-request statSync blocked the event loop on every desk page and asset load.
  const deskReady = isFile(deskIndex);
  const pagePaths = deskReady && !legacy ? ADMIN_DESK_PAGES : ADMIN_DESK_PAGES.filter(page => page !== '/admin/analytics');
  app.get(pagePaths, (req, res, next) => {
    const queryIndex = req.originalUrl.indexOf('?');
    const query = queryIndex < 0 ? '' : req.originalUrl.slice(queryIndex);
    if (!legacy && deskReady) {
      const destination = req.query.admin === 'provider' ? '/admin/providers' : req.query.tab === 'bots' ? '/admin/bots' : null;
      if (!destination) return sendHtml(deskIndex, res, next);
      noIndexHeaders(res);
      return res.redirect(302, destination);
    }
    noIndexHeaders(res);
    if (!query && (req.path === '/admin/bots' || req.path === '/admin/providers')) return res.redirect(302, '/admin/legacy?tab=bots');
    return res.redirect(302, `/admin/legacy${query}`);
  });

  // The legacy console stays reachable by URL in both modes. It uses the same session and API.
  app.get('/admin/legacy', (_req, res, next) => sendHtml(legacyIndex, res, next));

  const assetHandler = (req, res, next) => {
    if (!deskReady) return next();
    const relative = req.path.replace(/^\/admin\//, '');
    const file = insideDirectory(root, relative);
    if (!file) return next();
    fs.stat(file, (error, stat) => {
      if (error || !stat.isFile()) return next();
      const hashed = HASHED_ASSET.test(relative);
      res.setHeader('Cache-Control', hashed ? 'public, max-age=31536000, immutable' : 'no-cache');
      res.type(path.extname(file));
      return res.sendFile(file, sendError => { if (sendError) next(sendError); });
    });
  };

  // Two named root files (copied from admin/public by Vite) and Vite's hashed bundle directory.
  app.get('/admin/theme-init.js', assetHandler);
  app.get('/admin/favicon.svg', assetHandler);
  app.get('/admin/assets/*', assetHandler);

}

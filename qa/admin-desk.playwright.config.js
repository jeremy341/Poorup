// Dedicated QA lane for the Admin Desk. qa/admin-desk-run.mjs allocates one free loopback port and
// throwaway data/backup directories before this config is loaded by any worker, then the real game
// server starts with those values. No fixed port and no real user data is ever used.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.env.POORUP_ADMIN_QA_PORT || 0);
if (!port) throw new Error('POORUP_ADMIN_QA_PORT is required; run this suite through qa/admin-desk-run.mjs.');
const baseURL = process.env.POORUP_ADMIN_QA_BASE_URL || `http://127.0.0.1:${port}`;

const profiles = [
  { id: 'ipad-944x656', width: 944, height: 656 },
  { id: 'ipad-1024x768', width: 1024, height: 768 },
  { id: 'ipad-1194x834', width: 1194, height: 834 },
  { id: 'ipad-1366x1024', width: 1366, height: 1024 },
  { id: 'desktop-1920x1080', width: 1920, height: 1080 },
];

export default defineConfig({
  testDir: './',
  testMatch: ['admin-desk.spec.js', 'admin-desk-pages-a.spec.js', 'admin-desk-pages-b.spec.js', 'admin-desk-orchard-full.spec.js', 'admin-desk-charts.spec.js'],
  timeout: 30_000,
  // The specs answer the Desk API with their own page.route fixtures, so tests
  // share the one server safely and can run side by side.
  fullyParallel: true,
  workers: 4,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL,
    reducedMotion: 'reduce',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: profiles.map(profile => ({
    name: profile.id,
    use: {
      viewport: { width: profile.width, height: profile.height },
      deviceScaleFactor: 1,
      isMobile: profile.width < 1200,
      hasTouch: profile.width < 1200,
    },
  })),
  webServer: process.env.POORUP_ADMIN_QA_BASE_URL ? undefined : {
    command: 'node server/server.js',
    cwd: repoRoot,
    url: `${baseURL}/healthz`,
    reuseExistingServer: false,
    timeout: 30_000,
    env: {
      ...process.env,
      PORT: String(port),
      POORUP_ADMIN_UI: 'desk',
    },
  },
});

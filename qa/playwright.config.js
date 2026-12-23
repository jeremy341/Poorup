import { defineConfig } from '@playwright/test';
import process from 'node:process';
import { playwrightUse, supportedViewports } from './visual-capture/viewports.mjs';

function project(id, filters) {
  return { name: id, use: playwrightUse(supportedViewports.find(profile => profile.id === id)), ...filters };
}

export default defineConfig({
  testDir: './',
  testMatch: /\.spec\.[cm]?[jt]s$/,
  // The Desk specs have their own gated browser shard and run against the Desk shell.
  // The last two only produce screenshots for `npm run capture:ui`, which has its own config.
  testIgnore: ['admin-desk*.spec.js', 'ipad-pro-modals.spec.js', 'release-surfaces.spec.js'],
  timeout: 30_000,
  fullyParallel: true,
  // CI retries once so a one-off flake does not fail a whole release shard;
  // locally the default of zero keeps real failures loud.
  retries: process.env.POORUP_QA_RETRIES !== undefined ? Number(process.env.POORUP_QA_RETRIES) : (process.env.CI ? 1 : 0),
  reporter: process.env.CI ? [['line'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: process.env.POORUP_QA_BASE_URL || 'http://127.0.0.1:8080',
    colorScheme: 'dark',
    reducedMotion: 'reduce',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure'
  },
  // One desktop runs every flow; the tablet runs only tests tagged @tablet (both) or
  // @tablet-only, where touch or width changes the layout.
  projects: [
    project('desktop-1920x1080', { grepInvert: [/@tablet-only/, /captures every surface and the major data states/] }),
    project('ipad-1194x834', { grep: /@tablet/ }),
  ],
  webServer: process.env.POORUP_QA_BASE_URL ? undefined : {
    command: 'node server/server.js',
    cwd: '..',
    url: 'http://127.0.0.1:8080/',
    reuseExistingServer: true,
    timeout: 30_000,
    // Parallel browser workers open many sockets from one loopback address.
    // The production per-peer cap (default 5) is a DoS guard, not a fit for
    // that harness shape; unit tests cover the cap itself.
    // The account specs share that address too, hence the raised attempt budget.
    // Browser specs exercise the legacy console; a built admin/dist must not flip /admin to the desk.
    env: { ...process.env, POORUP_SOCKET_MAX_PER_PEER: '1000', POORUP_AUTH_ATTEMPT_LIMIT: '1000', POORUP_ADMIN_UI: 'legacy' }
  }
});

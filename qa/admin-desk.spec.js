// Fixture-based browser coverage for the Admin Desk. Every API response is mocked; the page itself is
// served by the real Express shell with throwaway data directories (see the dedicated QA launcher).
import { expect, test } from '@playwright/test';
import { captureScreenshot } from './visual-capture/screenshot.mjs';
import { balanceTabs, degradedStatus, emptyBalance, emptyStatus, healthyBalance, healthyStatus, opsReads } from './admin-desk-fixtures.mjs';

const REPRESENTATIVE = ['ipad-944x656', 'ipad-1366x1024', 'desktop-1920x1080'];

async function mockApis(page, {
  status = healthyStatus,
  statusResponse = { code: 200 },
  balance = healthyBalance,
  balanceResponse = { code: 200 },
  delayStatus = false,
} = {}) {
  await page.route('**/admin/ops/status', async route => {
    if (delayStatus) return new Promise(() => { /* intentionally never answers while the loading shot is taken */ });
    return route.fulfill({ status: statusResponse.code, headers: statusResponse.headers, contentType: 'application/json', body: JSON.stringify(status) });
  });
  await page.route('**/admin/analytics/balance*', route => route.fulfill({
    status: balanceResponse.code, json: balance === healthyBalance ? (balanceTabs[new URL(route.request().url()).searchParams.get('tab')] ?? balance) : balance,
  }));
  await page.route(/\/admin\/ops\//, route => {
    const name = new URL(route.request().url()).pathname.split('/').at(-1);
    if (route.request().method() !== 'GET' || !Object.hasOwn(opsReads, name)) return route.fallback();
    return route.fulfill({ json: opsReads[name] });
  });
  await page.route('**/admin/ai/providers', route => route.fulfill({ json: {
    success: true, active: null, provider: { state: 'healthy' }, providers: [{ id: 'fixture', label: 'Fixture provider',
      baseUrl: 'https://example.invalid/v1', model: 'fixture-model', protocol: 'chat', timeoutMs: 4000, maxDecisionsPerGame: 30, keyConfigured: true }],
  } }));
}

async function expectNoDocumentOverflow(page, requirePaneScroll = false) {
  const metrics = await page.evaluate(() => ({
    viewport: [window.innerWidth, window.innerHeight],
    body: [document.body.scrollWidth, document.body.scrollHeight],
    overflow: getComputedStyle(document.documentElement).overflow,
  }));
  // The content pane clips its own overflow. documentElement.scrollHeight still reports the full
  // descendant height in Chromium, so the real contract is a clipped, viewport-sized body.
  expect(metrics.body[1] <= metrics.viewport[1] + 1 && metrics.body[0] <= metrics.viewport[0] + 1
    && metrics.overflow.includes('hidden'), `only the content pane may scroll (${JSON.stringify(metrics)})`).toBe(true);
  if (requirePaneScroll) {
    const scrollable = await page.evaluate(() => {
      const pane = document.querySelector('.content');
      return Boolean(pane && pane.scrollHeight > pane.clientHeight);
    });
    expect(scrollable, 'the content pane must own the scroll').toBe(true);
  }
}

for (const scheme of ['light', 'dark']) {
  test.describe(`overview fixtures · ${scheme}`, () => {
    test.use({ colorScheme: scheme });

    test('healthy overview captures all supported profiles', async ({ page }, testInfo) => {
      await mockApis(page);
      await page.goto('/admin/overview');
      await expect(page.getByRole('heading', { name: 'Overview', exact: true })).toBeVisible();
      await expect(page.getByRole('region', { name: 'Server status' }).getByText('Healthy', { exact: true })).toBeVisible();
      await expect(page.getByRole('heading', { name: /needs? attention/ })).toHaveCount(0);
      await expect.poll(() => page.locator('.brand-mark').evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
      await expect(page.getByTestId('stat-tile').filter({ hasText: 'Open connections' })).toContainText('24');
      await expect(page.getByRole('region', { name: 'Since server start' })).toContainText('7');
      await expect(page.getByTestId('freshness')).toContainText('Updated');
      const chart = page.locator('.chart-canvas[role="img"]').first();
      await expect(chart).toBeVisible();
      await expect(chart).toHaveAttribute('aria-label', /matches started/);
      await expect(chart.locator('svg rect').first()).toBeAttached();
      await expectNoDocumentOverflow(page, true);
      await captureScreenshot(page, testInfo, { group: 'admin-desk', surfaceId: `healthy-${scheme}`, label: `Healthy overview · ${scheme}` });
    });

    test('degraded overview shows needs-attention links and a stale rollup', async ({ page }, testInfo) => {
      test.skip(!REPRESENTATIVE.includes(testInfo.project.name), 'representative profile only');
      await mockApis(page, {
        status: degradedStatus,
        balance: { success: false, error: 'Rollup unavailable.' },
        balanceResponse: { code: 503 },
      });
      await page.goto('/admin/overview');
      await expect(page.getByText('5 items need attention.')).toBeVisible();
      await expect(page.getByRole('link', { name: /Backups/ })).toBeVisible();
      await expect(page.getByRole('link', { name: /^Release: / })).toBeVisible();
      await expect(page.getByText('Analytics unavailable (503)')).toBeVisible();
      await expect(page.getByText('not recorded').first()).toBeVisible();
      await expectNoDocumentOverflow(page);
      await captureScreenshot(page, testInfo, { group: 'admin-desk', surfaceId: `degraded-${scheme}`, label: `Degraded overview · ${scheme}` });
    });

    test('denied session explains the gate without leaking data', async ({ page }, testInfo) => {
      test.skip(!REPRESENTATIVE.includes(testInfo.project.name), 'representative profile only');
      await mockApis(page, { status: { success: false, error: 'Forbidden.' }, statusResponse: { code: 403 } });
      await page.goto('/admin/overview');
      await expect(page.getByText('Admin access required')).toBeVisible();
      await expect(page.getByText(/Sign in with an admin account/)).toBeVisible();
      await expect(page.getByText(/No data is shown until the session is accepted/)).toBeVisible();
      await expect(page.getByTestId('stat-tile').filter({ hasText: 'Open connections' })).toHaveCount(0);
      await captureScreenshot(page, testInfo, { group: 'admin-desk', surfaceId: `denied-${scheme}`, label: `Denied · ${scheme}` });
    });

    test('unavailable status is distinct from zero and from denial', async ({ page }, testInfo) => {
      test.skip(!REPRESENTATIVE.includes(testInfo.project.name), 'representative profile only');
      await mockApis(page, { status: { success: false, error: 'Temporarily unavailable.' }, statusResponse: { code: 503 } });
      await page.goto('/admin/overview');
      await expect(page.getByText('Status unavailable (503)')).toBeVisible();
      await captureScreenshot(page, testInfo, { group: 'admin-desk', surfaceId: `unavailable-${scheme}`, label: `Unavailable · ${scheme}` });
    });

    test('loading state is honest while the first request is in flight', async ({ page }, testInfo) => {
      test.skip(!REPRESENTATIVE.includes(testInfo.project.name), 'representative profile only');
      await mockApis(page, { delayStatus: true });
      await page.goto('/admin/overview');
      await expect(page.getByRole('region', { name: 'Reading status' }).getByText('Reading the latest data.')).toBeVisible();
      await expect(page.getByText('No data received yet')).toBeVisible();
      await captureScreenshot(page, testInfo, { group: 'admin-desk', surfaceId: `loading-${scheme}`, label: `Loading · ${scheme}` });
    });

    test('empty server reads as not recorded, never as zero', async ({ page }, testInfo) => {
      test.skip(!REPRESENTATIVE.includes(testInfo.project.name), 'representative profile only');
      await mockApis(page, { status: emptyStatus, balance: emptyBalance });
      await page.goto('/admin/overview');
      await expect(page.getByText('Nothing to measure yet')).toBeVisible();
      await expect(page.getByTestId('stat-tile')).toHaveCount(5);
      await expect(page.locator('[data-testid="stat-tile"][data-state="zero"]')).toHaveCount(0);
      await expect(page.locator('[data-testid="stat-tile"][data-state="unobserved"]')).toHaveCount(5);
      await expect(page.getByRole('region', { name: 'Since server start' }).getByText('Not recorded')).toHaveCount(4);
      await expect(page.getByText('Open connections')).toBeVisible();
      await captureScreenshot(page, testInfo, { group: 'admin-desk', surfaceId: `empty-${scheme}`, label: `Empty server · ${scheme}` });
    });
  });
}

test.describe('shell contracts', () => {
  test.use({ colorScheme: 'light' });

  test('desk reflows at the effective viewport of 200% zoom', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-1920x1080', 'desktop contract');
    await page.setViewportSize({ width: 640, height: 360 });
    await mockApis(page);
    await page.goto('/admin/rooms');
    await expect(page.getByRole('heading', { name: 'Live rooms', exact: true })).toBeVisible();
    await expect(page.locator('.sidebar')).toHaveCSS('flex-direction', 'row');
    await expectNoDocumentOverflow(page, true);
    const pane = page.locator('.content');
    await expect.poll(() => pane.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
    await page.getByRole('combobox', { name: 'Desk section' }).click();
    await page.getByRole('option', { name: 'Release', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Release controls' })).toBeVisible();
    await expectNoDocumentOverflow(page, true);
    await expect.poll(() => pane.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
    await captureScreenshot(page, testInfo, { group: 'admin-desk', surfaceId: 'release-reflow-640x360', label: 'Release · 200% equivalent reflow' });
  });

  test('match activity chart renders on a phone under the server CSP', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-1920x1080', 'one phone fixture');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(() => {
      window.adminDeskCspViolations = [];
      document.addEventListener('securitypolicyviolation', event => {
        window.adminDeskCspViolations.push(`${event.effectiveDirective}: ${event.blockedURI}`);
      });
    });
    await mockApis(page);
    const response = await page.goto('/admin/overview');
    expect(await response.headerValue('content-security-policy')).toContain('script-src');
    const chart = page.locator('.chart-canvas[role="img"]').first();
    await expect(chart).toBeVisible();
    await expect(chart).toHaveAttribute('aria-label', /matches started/);
    await chart.scrollIntoViewIfNeeded();
    await expectNoDocumentOverflow(page, true);
    const pane = page.locator('.content');
    expect(await pane.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
    await captureScreenshot(page, testInfo, { group: 'admin-desk', surfaceId: 'activity-phone-390x844', label: 'Match activity · phone' });
    expect(await page.evaluate(() => window.adminDeskCspViolations)).toEqual([]);
  });

  test('every desk page opens directly and displays its data', async ({ page }, testInfo) => {
    await mockApis(page);
    const pages = [
      ['rooms', 'Rooms', 'Live rooms'], ['analytics/match-health', 'Match health', 'Match length'],
      ['analytics/economy', 'Economy', 'Feature adoption'], ['release', 'Release', 'Release controls'], ['audit', 'Audit log', 'Recent actions'],
      ['bots', 'Bots & AI', 'Bot activity'], ['providers', 'Provider settings', 'Profiles'], ['diagnostics', 'Diagnostics', 'Readiness timeline'],
    ];
    for (const [path, title, section] of pages) {
      await page.goto(`/admin/${path}`);
      await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
      await expect(page.getByRole('heading', { name: section, exact: true })).toBeVisible();
      await expectNoDocumentOverflow(page);
      if (REPRESENTATIVE.includes(testInfo.project.name)) await captureScreenshot(page, testInfo, { group: 'admin-desk', surfaceId: path.replaceAll('/', '-'), label: title });
    }
  });

  test('provider edits keep the existing key when the password field is blank', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-1920x1080', 'desktop contract');
    await mockApis(page);
    await page.route('**/admin/ai/providers/fixture', route => route.fulfill({ json: { success: true } }));
    await page.goto('/admin/providers');
    await page.getByRole('button', { name: 'View / edit' }).click();
    await expect(page.getByLabel('API key')).toHaveValue('');
    await page.getByLabel('Base URL').fill('https://updated.example.invalid/v1');
    const write = page.waitForRequest(request => request.method() === 'PATCH' && request.url().endsWith('/providers/fixture'));
    await page.getByRole('button', { name: 'Save changes' }).click();
    const payload = (await write).postDataJSON();
    expect(payload.baseUrl).toBe('https://updated.example.invalid/v1');
    expect(payload).not.toHaveProperty('apiKey');
  });

  test('Release requires confirmation and reports three independent outcomes', async ({ page }, testInfo) => {
    test.skip(!REPRESENTATIVE.includes(testInfo.project.name), 'representative profile only');
    await mockApis(page);
    let writes = 0;
    await page.route('**/admin/ops/maintenance', route => {
      writes += 1;
      expect(route.request().postDataJSON()).toEqual({ mode: 'draining', releaseId: 'fixture-2.4' });
      return route.fulfill({ json: { success: true, outcomes: { effective: true, persisted: false, auditRecorded: false } } });
    });
    await page.route('**/admin/ops/lockout', route => route.fulfill({ status: 409, json: { success: false, error: 'State changed.', outcomes: { effective: false, persisted: null, auditRecorded: true } } }));
    await page.goto('/admin/release');
    await page.getByLabel('Release ID').fill('fixture-2.4');
    const start = page.getByRole('button', { name: 'Start drain' });
    const dialog = page.getByRole('dialog');
    await start.click();
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(start).toBeFocused();
    expect(writes).toBe(0);
    await start.click();
    await captureScreenshot(page, testInfo, { group: 'admin-desk', surfaceId: 'release-confirm', label: 'Release confirmation' });
    await dialog.getByRole('button', { name: 'Start drain' }).click();
    const result = page.getByTestId('action-result');
    await expect(result).toContainText('Effective now');
    await expect(result).toContainText('may be lost on restart');
    await expect(result).toContainText('Audit not recorded');
    expect(writes).toBe(1);
    await page.getByRole('button', { name: 'Enable public lockout' }).click();
    await dialog.getByRole('button', { name: 'Enable public lockout' }).click();
    await expect(result).toContainText('Not effective');
    await expect(result).toContainText('Persistence unconfirmed');
    await expect(result).toContainText('Audit recorded');
    await page.getByRole('link', { name: 'View release audit' }).click();
    await expect(page.getByRole('combobox', { name: 'Filter by area' })).toHaveText('Release');
    await expect(page.getByText('admin-1234abcd')).toBeVisible();
    await expect(page.getByText('admin-99aa55bb')).toHaveCount(0);
  });

  test('refresh denial discards prior private data', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-1920x1080', 'desktop contract');
    await mockApis(page);
    await page.goto('/admin/rooms');
    await expect(page.getByText('r-9f348a')).toBeVisible();
    await page.route('**/admin/ops/rooms', route => route.fulfill({ status: 403, json: { success: false, error: 'Forbidden.' } }));
    await page.getByRole('button', { name: 'Refresh', exact: true }).click();
    await expect(page.getByText('Admin access required').first()).toBeVisible();
    await expect(page.getByText('r-9f348a')).toHaveCount(0);
  });

  test('diagnostics distinguish process counts from pipeline health', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-1920x1080', 'desktop contract');
    await mockApis(page);
    await page.goto('/admin/overview');
    await page.getByRole('link', { name: 'Diagnostics →' }).click();
    await expect(page.getByRole('row', { name: /^public 6 11 11$/i })).toBeVisible();
    await expect(page.getByText('Last gameplay activity')).toBeVisible();
    await expect(page.getByText('fixture-2.4')).toBeVisible();
  });

  test('theme toggle, skip link and forced colors work with keyboard users', async ({ page }, testInfo) => {
    test.skip(!REPRESENTATIVE.includes(testInfo.project.name), 'representative profile only');
    await mockApis(page);
    await page.goto('/admin/overview');
    // Reset the sequential focus starting point: the shell focuses <main> on route entry.
    await page.evaluate(() => { document.body.tabIndex = -1; document.body.focus(); });
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
    await page.getByRole('button', { name: 'Dark' }).click();
    await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark');
    await page.getByRole('button', { name: 'System' }).click();
    await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe('light');
    await page.emulateMedia({ forcedColors: 'active' });
    await captureScreenshot(page, testInfo, { group: 'admin-desk', surfaceId: 'forced-colors', label: 'Forced colors' });
    await page.emulateMedia({ forcedColors: 'none' });
    const collapse = page.getByRole('button', { name: /Collapse sidebar/ });
    if (testInfo.project.name === 'ipad-944x656') {
      await expect(collapse).toHaveCount(0);
    } else {
      await collapse.click();
      await expect(page.locator('.app-shell')).toHaveClass(/app-shell--collapsed/);
    }
  });

  test('malformed JSON is classified, not rendered as data', async ({ page }, testInfo) => {
    test.skip(!REPRESENTATIVE.includes(testInfo.project.name), 'representative profile only');
    await mockApis(page);
    // Last registration wins in Playwright, so the malformed body overrides the healthy fixture.
    await page.route('**/admin/ops/status', route => route.fulfill({ status: 200, contentType: 'application/json', body: 'not json' }));
    await page.goto('/admin/overview');
    await expect(page.getByText('Unexpected response')).toBeVisible();
    await captureScreenshot(page, testInfo, { group: 'admin-desk', surfaceId: 'malformed', label: 'Malformed response' });
  });
});

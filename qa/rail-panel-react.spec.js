/* global document */
import { test, expect } from '@playwright/test';
import { openApp } from './support/open-app.mjs';

// The React Activity and spectator panels must publish the same DOM, focus and
// keyboard behaviour as the legacy HTML rail, from the same room state.
test.beforeEach(({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-1440x900', 'Renderer contract, not a layout check');
  return page.setViewportSize({ width: 1920, height: 1080 });
});

const market = {
  enabled: true, round: 7, complexity: 'derivatives', margin: { balance: 1500, maintenance: -31 },
  shorts: { reservedCash: 75, positions: { brazil: { quantity: 2 } } }, options: [{ status: 'open' }, { status: 'closed' }],
  quotes: { brazil: 92 }, positions: { brazil: { quantity: 3, realizedPnl: -12 } },
};
const tickets = [
  { title: '<b>RALLY</b> & "MORE"', status: 'open', lockRound: 8, stake: 4000 },
  { market: 'TOURISM', stake: 25 },
  {},
];

const FIXTURES = [
  { name: 'indexes basic', mode: 'indexes', status: 'fresh', economy: { market: { enabled: true } } },
  { name: 'indexes derivatives', mode: 'indexes', status: 'stale', economy: { market } },
  { name: 'indexes off', mode: 'indexes', status: 'unknown', economy: {} },
  { name: 'predictions quiet', mode: 'predictions', status: 'fresh', economy: { predictions: [] } },
  { name: 'predictions open', mode: 'predictions', status: 'fresh', economy: { predictions: tickets } },
  { name: 'casino off', mode: 'casino', status: 'fresh', economy: {} },
  { name: 'casino unplayed', mode: 'casino', status: 'fresh', economy: { casino: { enabled: true } } },
  { name: 'casino loss', mode: 'casino', status: 'stale', economy: { casino: { enabled: true, lastResult: { resultColor: 'red', pocket: 3, net: -1500 } } } },
  { name: 'spectator', mode: 'indexes', status: 'fresh', economy: {}, spectator: '<A & B>' },
];

async function renderFixture(page, fixture) {
  return page.evaluate(async (value) => {
    const [{ state }, { renderRightRail }] = await Promise.all([import('/clientState.js'), import('/clientRailRender.js')]);
    state.players[0].spectating = Boolean(value.spectator);
    if (value.spectator) state.players[0].name = value.spectator;
    state.tab = 'activity';
    state.activityMode = value.mode;
    state.economySnapshotStatus = value.status;
    state.economy = value.economy;
    renderRightRail();
    // The shared roving-tab-stop observer writes tabindex on the next frame.
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    // Compare the panel itself: React adds one display:contents mount around it.
    const describe = (node) => node.nodeType === 3 ? node.textContent : [
      node.tagName,
      Object.fromEntries([...node.attributes].map(a => [a.name, a.value]).sort()),
      ...[...node.childNodes].map(describe),
    ];
    const body = document.querySelector('#right-rail-body');
    const mount = body.querySelector(':scope > #react-rail-panel');
    return { react: Boolean(mount), dom: [...(mount || body).childNodes].map(describe) };
  }, fixture);
}

test('Activity and spectator panels match the legacy markup', async ({ page, context }) => {
  const legacy = await context.newPage();
  await openApp(page, '/?client=react');
  await openApp(legacy, '/?client=legacy');
  for (const fixture of FIXTURES) {
    const react = await renderFixture(page, fixture);
    const html = await renderFixture(legacy, fixture);
    expect(react.react, fixture.name).toBe(true);
    expect(html.react, fixture.name).toBe(false);
    expect(react.dom, fixture.name).toEqual(html.dom);
  }
});

test('switching rail surfaces leaves a single owner of the rail body', async ({ page }) => {
  await openApp(page, '/?client=react');
  const owners = await page.evaluate(async () => {
    const [{ state }, { renderRightRail }] = await Promise.all([import('/clientState.js'), import('/clientRailRender.js')]);
    const body = document.querySelector('#right-rail-body');
    const steps = [['holdings'], ['activity'], ['deals'], ['activity'], ['holdings', true], ['activity'], ['holdings']];
    return steps.map(([tab, spectating]) => {
      state.tab = tab;
      state.players[0].spectating = Boolean(spectating);
      renderRightRail();
      return [...body.children].map(node => node.id || node.className);
    });
  });
  expect(owners).toEqual([
    ['react-holdings'], ['react-rail-panel'], ['deals-panel'], ['react-rail-panel'],
    ['react-rail-panel'], ['react-rail-panel'], ['react-holdings'],
  ]);
});

for (const renderer of ['react', 'legacy']) {
  test(`${renderer}: Activity mode tabs keep click and arrow-key focus`, async ({ page }) => {
    await openApp(page, `/?client=${renderer}`);
    // No table is needed for input behaviour: show the in-game view and its rail.
    await page.evaluate(() => {
      for (const view of document.querySelectorAll('.view')) view.classList.toggle('is-hidden', view.id !== 'view-game');
      document.querySelector('#right-rail-game').classList.remove('is-hidden');
    });
    await page.locator('#tab-activity').click();
    await page.locator('#activity-mode-casino').click();
    await expect(page.locator('#activity-mode-casino')).toBeFocused();
    await expect(page.locator('#activity-mode-casino')).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('#activity-mode-predictions')).toBeFocused();
    await expect(page.locator('#activity-mode-panel-predictions')).toBeVisible();
    await page.keyboard.press('Home');
    await expect(page.locator('#activity-mode-indexes')).toBeFocused();
    await expect(page.locator('#activity-mode-indexes')).toHaveAttribute('tabindex', '0');
    await expect(page.locator('.activity-mode-tab[tabindex="-1"]')).toHaveCount(2);
    await expect(page.locator('#right-rail-body .activity-surface')).toBeVisible();
  });
}

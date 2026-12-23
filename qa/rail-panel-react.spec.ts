import type { Page } from '@playwright/test';
import type { FixturePlayer } from './types/clientState.js';

interface DealsFixture {
  name?: string;
  filter: string;
  table?: boolean;
  trading?: boolean;
  offer?: string;
  trade?: string;
  debts?: boolean;
  loan?: string;
  phase?: string;
  finance?: boolean;
  open?: boolean;
  pending?: boolean;
}

import { test, expect } from '@playwright/test';
import { openApp } from './support/open-app.ts';

// The React Deals, Activity and spectator panels must publish the same DOM, focus and
// keyboard behaviour as the legacy HTML rail, from the same room state.
test.beforeEach(({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-1920x1080', 'Renderer contract, not a layout check');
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

async function renderFixture(page: Page, fixture: (typeof FIXTURES)[number]) {
  return page.evaluate(async (value) => {
    const [{ state }, { renderRightRail }] = await Promise.all([import('/clientState.js'), import('/clientRailRender.js')]);
    state.players[0]!.spectating = Boolean(value.spectator);
    if (value.spectator) state.players[0]!.name = value.spectator;
    state.tab = 'activity';
    state.activityMode = value.mode;
    state.economySnapshotStatus = value.status;
    state.economy = value.economy;
    renderRightRail();
    // The shared roving-tab-stop observer writes tabindex on the next frame.
    await new Promise<number>(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    // Compare the panel itself: React adds one display:contents mount around it.
    const describe = (node: Node): unknown => node.nodeType === 3 ? node.textContent : [
      (node as Element).tagName,
      Object.fromEntries([...(node as Element).attributes].map(a => [a.name, a.value]).sort()),
      ...[...node.childNodes].map(describe),
    ];
    const body = document.querySelector('#right-rail-body')!;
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

const DEALS_FIXTURES: DealsFixture[] = [
  { name: 'needs you, empty table', filter: 'needs-you' },
  { name: 'needs you, trading off', filter: 'needs-you', table: true, trading: false },
  { name: 'needs you, full', filter: 'needs-you', table: true, offer: 'hybrid', trade: 'incoming', debts: true, loan: 'offer' },
  { name: 'needs you, not playing, finance off', filter: 'needs-you', table: true, phase: 'lobby', finance: false, loan: 'refused' },
  { name: 'active, every position', filter: 'active', table: true, debts: true, loan: 'active' },
  { name: 'active, empty, defaulted', filter: 'active', table: true, loan: 'defaulted', open: true },
  { name: 'outgoing, both', filter: 'outgoing', table: true, pending: true, trade: 'outgoing' },
  { name: 'outgoing, empty', filter: 'outgoing', table: true },
];

type SeedPlayer = FixturePlayer & { serverId: string };

const ME: SeedPlayer = { id: 'p1', serverId: 's1', name: 'LOCAL', textColor: '#e8d3ab', color: '#cfa75f', cash: 1234 };
const THEM: SeedPlayer = { id: 'p2', serverId: 's2', name: '<b>"THEM" & CO</b>', textColor: '#7bd88f', color: '#35a653', cash: 90 };
const pair = (from: SeedPlayer, to: SeedPlayer) => ({ fromPlayerId: from.serverId, fromPlayerName: from.name, toPlayerId: to.serverId, toPlayerName: to.name });

function contractState(value: DealsFixture) {
  const contract = { id: 'c-offer', kind: value.offer || 'loan', amount: 380, premiumRate: 10, durationRounds: 4, conversionShare: 15, propertyIndex: 5 };
  return {
    playerContractOffer: value.offer ? { ...contract, ...pair(THEM, ME) } : null,
    playerContracts: {
      pending: value.pending ? { ...contract, ...pair(ME, THEM) } : null,
      active: value.debts ? [
        { id: 'c-due', kind: 'loan', status: 'due', remaining: 275, dueRound: 7, cureRound: 8, ...pair(THEM, ME) },
        { id: 'c-lent', kind: 'hybrid', status: 'active', remaining: 90, dueRound: 9, conversionShare: 20, ...pair(ME, THEM) },
        { id: 'c-rent', kind: 'equity', status: 'active', equityShare: 15, expiresRound: 12, rentShareVersion: 1, ...pair(ME, THEM) },
        { id: 'c-private', kind: 'loan', status: 'active', fromPlayerName: 'A', toPlayerName: 'B' },
      ] : [],
    },
    serverTiles: value.debts ? [{ index: 3, equityShares: [{ holderId: 's1', share: 15, contractId: 'c-rent', rentShareVersion: 1 }, { holderId: 'p1', share: 5 }] }] : [],
  };
}

function tradeState(value: DealsFixture) {
  return {
    offers: value.trade === 'incoming' ? [{ id: 't-in', from: 's2', to: 's1', fromPlayerName: THEM.name, wantDeeds: [1], wantCash: 125 }] : [],
    pendingTrade: value.trade === 'outgoing' ? { id: 't-out', fromPlayerId: 's1', toPlayerId: 's2', toPlayerName: THEM.name, giveCash: 55, givePropertyIndexes: [1] } : null,
  };
}

function bankLoan(value: DealsFixture) {
  if (value.loan !== 'active' && value.loan !== 'defaulted') return null;
  return { status: value.loan, remaining: 240, dueRound: 8, cureRound: 9, collateralName: 'ACC AIRPORT' };
}

function bankLoanOffer(value: DealsFixture) {
  if (value.loan === 'offer') return { available: true, principal: 300, premium: 150, totalDue: 450, dueRound: 10, severity: 'predatory' };
  return value.loan === 'refused' ? { available: false, reason: 'Cash is too high.' } : null;
}

// One Deals situation as plain data: the room state fields and the table settings.
function dealsSituation(value: DealsFixture) {
  const me = { ...ME, bankLoan: bankLoan(value), bankLoanOffer: bankLoanOffer(value) };
  return {
    room: {
      phase: value.phase || 'playing', turnIndex: 0, tab: 'deals', dealsFilter: value.filter, financeBankOpen: Boolean(value.open),
      players: value.table ? [me, THEM] : [me],
      owners: { 1: 'p1', 3: 'p2', 5: 'p2' },
      ...contractState(value),
      ...tradeState(value),
    },
    settings: { trading: value.trading !== false, playerFinance: value.finance !== false, bankLoans: Boolean(value.loan) },
  };
}

// Runs in the page: put the situation into the room state and paint it.
async function paintDeals({ room, settings }: ReturnType<typeof dealsSituation>) {
  const [{ state }, { renderRightRail }] = await Promise.all([import('/clientState.js'), import('/clientRailRender.js')]);
  Object.assign(state, room);
  Object.assign(state.settings, settings);
  renderRightRail();
  await new Promise<number>(done => requestAnimationFrame(() => requestAnimationFrame(done)));
  // Whitespace between the legacy template's flex children is not rendered.
  const describe = (node: Node): unknown => node.nodeType === 3 ? node.textContent : [
    (node as HTMLElement).tagName,
    Object.fromEntries([...(node as HTMLElement).attributes].map(a => [a.name, a.name === 'style' ? (node as HTMLElement).style.cssText : a.value]).sort()),
    ...[...node.childNodes].filter(child => child.nodeType !== 3 || child.textContent!.trim()).map(describe),
  ];
  const body = document.querySelector('#right-rail-body')!;
  const mount = body.querySelector(':scope > #react-rail-panel');
  return { react: Boolean(mount), dom: [...(mount || body).childNodes].map(describe) };
}

test('Deals panel matches the legacy markup', async ({ page, context }) => {
  const legacy = await context.newPage();
  await openApp(page, '/?client=react');
  await openApp(legacy, '/?client=legacy');
  for (const fixture of DEALS_FIXTURES) {
    const react = await page.evaluate(paintDeals, dealsSituation(fixture));
    const html = await legacy.evaluate(paintDeals, dealsSituation(fixture));
    expect(react.react, fixture.name).toBe(true);
    expect(html.react, fixture.name).toBe(false);
    expect(react.dom, fixture.name).toEqual(html.dom);
  }
});

for (const renderer of ['react', 'legacy']) {
  test(`${renderer}: Deals keeps typed amounts until the panel changes or an action was pending`, async ({ page }) => {
    await openApp(page, `/?client=${renderer}`);
    await page.evaluate(paintDeals, dealsSituation({ filter: 'active', table: true, debts: true, loan: 'active', open: true }));
    const values = await page.evaluate(async () => {
      const [{ state }, { renderRightRail }] = await Promise.all([import('/clientState.js'), import('/clientRailRender.js')]);
      const amount = () => document.querySelector<HTMLInputElement>('[data-bank-repay-amount]')!;
      const seen: (string | null)[] = [];
      const paint = () => { renderRightRail(); seen.push(amount().value); };
      amount().value = '12';
      paint();
      state.players[0]!.bankLoan = { ...state.players[0]!.bankLoan, remaining: 200 };
      paint();
      amount().value = '13';
      const button = document.querySelector<HTMLButtonElement>('[data-bank-action]')!;
      button.disabled = true;
      button.dataset.pending = 'true';
      button.querySelector('.cta-text')!.textContent = 'PROCESSING…';
      paint();
      seen.push(document.querySelector('[data-bank-action]')!.textContent);
      return seen;
    });
    expect(values).toEqual(['12', '200', '200', 'REPAY']);
  });
}

test('switching rail surfaces leaves a single owner of the rail body', async ({ page }) => {
  await openApp(page, '/?client=react');
  const owners = await page.evaluate(async () => {
    const [{ state }, { renderRightRail }] = await Promise.all([import('/clientState.js'), import('/clientRailRender.js')]);
    const body = document.querySelector('#right-rail-body')!;
    const steps: [string, boolean?][] = [['holdings'], ['activity'], ['deals'], ['activity'], ['holdings', true], ['activity'], ['holdings']];
    return steps.map(([tab, spectating]) => {
      state.tab = tab;
      state.players[0]!.spectating = Boolean(spectating);
      renderRightRail();
      return [...body.children].map(node => node.id || node.className);
    });
  });
  expect(owners).toEqual([
    ['react-holdings'], ['react-rail-panel'], ['react-rail-panel'], ['react-rail-panel'],
    ['react-rail-panel'], ['react-rail-panel'], ['react-holdings'],
  ]);
});

for (const renderer of ['react', 'legacy']) {
  test(`${renderer}: Activity mode tabs keep click and arrow-key focus`, async ({ page }) => {
    await openApp(page, `/?client=${renderer}`);
    // No table is needed for input behaviour: show the in-game view and its rail.
    await page.evaluate(() => {
      for (const view of document.querySelectorAll('.view')) view.classList.toggle('is-hidden', view.id !== 'view-game');
      document.querySelector('#right-rail-game')!.classList.remove('is-hidden');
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

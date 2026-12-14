#!/usr/bin/env node
// Plain and React desktop Parlor input through the real loopback entry.
// This journey never sends an invite, block, report, or vote.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { expect as baseExpect } from '@playwright/test';
import { chromium } from 'playwright';
import { serverFixture } from './fixture.mjs';

const expect = baseExpect.configure({ timeout: 14_000 });
const { values } = parseArgs({ options: {
  checkout: { type: 'string', default: '.' }, output: { type: 'string' },
  width: { type: 'string' }, height: { type: 'string' },
} });
assert(values.output);
const viewport = { width: Number(values.width), height: Number(values.height) };
assert([[1920, 1080], [2560, 1440]].some(([w, h]) => w === viewport.width && h === viewport.height));
const output = resolve(values.output);
await mkdir(output, { recursive: true });
const server = await serverFixture({ checkout: resolve(values.checkout), dice: [2, 3], neutralMarket: true });
const captures = [], errors = [], warnings = [];
const room = 'LATCH4', hostName = 'ALDER GATE', guestName = 'INK FLOE', extraName = 'COAL DRIFT', search = 'no_local_match';
let browser, missingBundle = 0;

try {
  browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
  async function configureRoutes(context, fallback) {
    await context.route('**/*', route => {
      const target = new URL(route.request().url());
      if (target.origin !== server.url) return target.protocol === 'data:' || target.protocol === 'blob:' ? route.continue() : route.abort();
      if (fallback && target.pathname === '/client-v2-dist/entry.js') {
        missingBundle++;
        return route.abort();
      }
      return route.continue();
    });
  }

  async function seat(label, { react = false, fallback = false } = {}) {
    const context = await browser.newContext({ viewport, locale: 'en-US', timezoneId: 'UTC', deviceScaleFactor: 1, reducedMotion: 'reduce', serviceWorkers: 'block' });
    await configureRoutes(context, fallback);
    const page = await context.newPage();
    page.setDefaultTimeout(14_000);
    page.on('pageerror', err => errors.push([label, err.message]));
    page.on('console', message => {
      if (message.type() === 'warning' && message.text().includes('React client could not start')) warnings.push(label);
    });
    const sources = [];
    page.on('response', response => {
      const path = new URL(response.url()).pathname;
      if (['/main.js', '/clientParlorBindings.js'].includes(path)) sources.push([path, response.status()]);
    });
    await page.goto(`${server.url}/${react ? '?client=react' : ''}`);
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', react && !fallback ? 'react' : 'legacy');
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    await page.evaluate(async () => document.fonts.ready);
    assert.deepEqual(sources.sort(), [['/clientParlorBindings.js', 200], ['/main.js', 200]]);
    await page.evaluate(async () => {
      const { socket } = await import('/clientSocketAdapter.js');
      const outgoing = [];
      window.__parlorWire = outgoing;
      socket.onAnyOutgoing((event, packet) => {
        if (['report-player', 'block-player', 'send-room-invite', 'send-friend-request', 'room-votekick-start', 'room-votekick-cast', 'account-register'].includes(event)) {
          outgoing.push({ event });
        } else if (event === 'search-players') {
          outgoing.push({ event, query: packet.query, exact: packet.exact });
        } else if (event === 'set-setting' && ['bots', 'botBrain'].includes(packet.key)) {
          outgoing.push({ event, key: packet.key, value: packet.value });
        }
      });
    });
    return page;
  }
  async function shot(page, name, selector) {
    await page.bringToFront();
    await page.mouse.move(8, 8);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await page.locator(selector).screenshot({ path: resolve(output, `${name}.png`), animations: 'disabled', caret: 'hide' });
    captures.push(name);
  }
  const model = page => page.evaluate(async () => {
    const { state } = await import('/clientState.js');
    return {
      room: state.roomCode, connected: state.connectionStatus === 'online', guest: !state.account, phase: state.phase,
      players: state.players.filter(player => !player.bot).map(player => player.name).sort(),
      bots: state.players.filter(player => player.bot).length,
      botBrain: state.settings.botBrain, pendingBallot: Boolean(state.voteKick), metric: state.leaderboard.metric,
      scope: state.leaderboard.scope, ranked: Array.isArray(state.leaderboard.rows) && !state.leaderboard.loading,
      position: state.players[0]?.pos, busy: state.presentationBusy,
      owner: state.players.find(player => player.id === state.owners[5])?.name,
      cash: Object.fromEntries(state.players.map(player => [player.name, player.cash])),
    };
  });
  const stateIs = (page, fields) => expect.poll(() => model(page)).toMatchObject(fields);
  const wire = page => page.evaluate(() => window.__parlorWire);
  const primary = (page, name) => page.getByRole('button', { name, exact: true }).and(page.locator('#roll-btn'));
  const roster = page => page.locator('#player-list');
  const player = (page, name) => roster(page).locator('[data-player-id]').filter({ has: page.getByText(name, { exact: true }) });
  const bot = page => roster(page).locator('[data-player-id]').filter({ has: page.locator('.player-row-tag-computer') });
  async function appearance(page, index) {
    await page.locator(`#setup-grid [data-app="${index}"]`).click();
    await page.locator('#setup-start-btn').click();
    await expect(page.locator('#setup-wrap')).toHaveAttribute('aria-hidden', 'true');
  }
  async function join(page, name, index) {
    await page.locator('#home-alias').fill(name);
    await page.locator('#open-join-btn').click();
    await page.locator('#room-join').fill(room);
    await page.locator('#join-nickname').fill(name);
    await page.locator('#join-room-submit').click();
    await appearance(page, index);
  }

  const host = await seat('host', { react: true });
  const guest = await seat('guest fallback', { react: true, fallback: true });
  await host.locator('#home-rankings-tab').click();
  await expect(host.locator('#view-rankings')).toBeVisible();
  const ranks = host.locator('#rankings-page-content');
  await ranks.locator('[data-ranking-metric]').selectOption('games');
  await stateIs(host, { metric: 'games', ranked: true });
  await ranks.locator('[data-ranking-scope="month"]').first().click();
  await stateIs(host, { scope: 'month', ranked: true });
  const input = ranks.locator('[data-ranking-search-input]');
  await expect(input).toBeVisible();
  await input.fill(search);
  await input.press('Enter');
  await expect(ranks.locator('.rankings-search-results')).toHaveText('NO EXACT USERNAME MATCH.');
  assert.deepEqual(await wire(host), [{ event: 'search-players', query: search, exact: true }]);
  await shot(host, '01-react-rankings-exact-empty-search', '#rankings-page-search-form');
  await host.locator('#view-rankings [data-page-back]').click();
  await expect(host.locator('#view-home')).toBeVisible();

  await host.locator('#home-alias').fill(hostName);
  await host.locator('#open-create-btn').click();
  await host.locator('#room-create-name').fill('Harbor Latch');
  await host.locator('[data-vis="private"]').click();
  await host.locator('#room-create-code').fill(room);
  await host.locator('#room-create-btn').click();
  await appearance(host, 0);
  await join(guest, guestName, 1);
  await stateIs(host, { room, bots: 0, players: [hostName, guestName], guest: true });
  if ((await model(host)).botBrain !== 'no-ai') {
    await host.locator('select[data-setting="botBrain"]').selectOption('no-ai');
    await stateIs(host, { botBrain: 'no-ai' });
  }
  await roster(host).locator('[data-add-computer]').click();
  for (const page of [host, guest]) await stateIs(page, { room, bots: 1, players: [hostName, guestName] });

  await bot(guest).click();
  await expect(guest.locator('#player-modal')).toBeVisible();
  await expect(guest.locator('[data-player-action="remove-computer"]')).toHaveCount(0);
  await guest.locator('#player-scrim').click({ position: { x: 8, y: 8 } });
  await expect(guest.locator('#player-modal')).toBeHidden();
  const botPackets = async () => (await wire(host)).filter(packet => packet.key === 'bots').map(packet => packet.value);
  assert.deepEqual(await botPackets(), [1]);
  async function openRemoval() {
    await bot(host).click();
    await host.locator('[data-player-action="remove-computer"]').click();
    await expect(host.locator('#player-modal')).toBeHidden();
    await expect(host.locator('#confirm-title')).toHaveText('Remove computer player?');
    await expect(host.locator('#confirm-cancel')).toBeFocused();
  }
  await openRemoval();
  await shot(host, '02-react-computer-removal-needs-confirmation', '#confirm-card');
  await host.keyboard.press('Escape');
  await expect(host.locator('#confirm-modal')).toBeHidden();
  assert.deepEqual(await botPackets(), [1]);
  await stateIs(guest, { bots: 1 });
  await openRemoval();
  await host.locator('#confirm-accept').click();
  await expect(host.locator('#confirm-modal')).toBeHidden();
  for (const page of [host, guest]) await stateIs(page, { room, bots: 0, players: [hostName, guestName] });
  assert.deepEqual(await botPackets(), [1, 0]);

  await player(guest, hostName).click();
  const initiate = guest.locator('[data-player-action="vote-kick"]');
  await expect(guest.locator('#player-modal-title')).toHaveText(hostName);
  await expect(initiate).toBeDisabled();
  await expect(guest.locator('#player-votekick-help')).toHaveText('A vote needs at least three human seats.');
  await shot(guest, '03-original-player-card-explains-two-seat-vote-guard', '.player-profile-votekick');
  await guest.locator('#player-modal-close').click();

  const extra = await seat('third original guest');
  await join(extra, extraName, 2);
  await stateIs(guest, { room, bots: 0, players: [hostName, extraName, guestName], pendingBallot: false });
  await player(guest, extraName).click();
  await expect(initiate).toBeEnabled();
  await initiate.click();
  await guest.locator('#player-modal-close').click();
  const panel = guest.locator('#room-votekick-host');
  await expect(panel).toContainText(`Remove ${extraName}?`);
  await panel.locator('[data-votekick-action="cancel"]').click();
  await expect(panel).toBeHidden();
  await stateIs(guest, { pendingBallot: false, players: [hostName, extraName, guestName] });

  await host.locator('#lobby-start-btn').click();
  await primary(host, 'Roll Dice').click();
  await stateIs(host, { room, position: 5, busy: false });
  await host.locator('#hud-choice-buy:visible,#choice-buy:visible').first().click();
  for (const page of [host, guest, extra]) await stateIs(page, {
    phase: 'playing', room, owner: hostName, guest: true,
    cash: { [hostName]: 1300, [guestName]: 1500, [extraName]: 1500 },
  });
  const allowed = await wire(host);
  assert(allowed.every(packet => ['search-players', 'set-setting'].includes(packet.event)));
  assert.deepEqual(await wire(guest), []);
  assert.deepEqual(await wire(extra), []);
  assert.deepEqual(errors, []);
  assert.deepEqual(warnings, ['guest fallback']);
  assert.equal(missingBundle, 1);

  const summary = {
    viewport, captures, errors, servedSameEntry: true, missingBundle,
    exactRankingLookup: true, metricAndScopeSelected: true, fallbackPlayerScrimClosed: true,
    botRemovalHiddenFromGuest: true, escapeDidNotRemoveSeat: true, confirmedRemovalOnce: true,
    twoHumanVoteBlocked: true, threeHumanConfirmationCancelledWithoutVote: true,
    actualRoundPurchaseSettled: true, noSocialWritesOrAccountCreation: true,
    wire: allowed, settledCash: { [hostName]: 1300, [guestName]: 1500, [extraName]: 1500 },
  };
  await writeFile(resolve(output, 'trace.json'), JSON.stringify(summary, null, 2) + '\n');
  console.log(`PASS ${viewport.width}x${viewport.height}: real exact ranking lookup, guarded computer seat removal, optional vote prompt cancelled locally, and ordinary live purchase.`);
} finally {
  await browser?.close();
  await server.close();
}

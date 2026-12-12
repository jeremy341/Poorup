// Normal desktop table: the server owns all virtual loan terms and outcomes.
import assert from 'node:assert/strict';
import { chromium, expect as baseExpect } from '@playwright/test';
import { serverFixture } from './fixture.mjs';

const expect = baseExpect.configure({ timeout: 15_000 });
const width = Number(process.env.POORUP_LOAN_WIDTH || 1920);
assert([1920, 2560].includes(width), 'Use a supported desktop width.');
const height = width === 1920 ? 1080 : 1440;
const server = await serverFixture({ dice: [2, 2, 2, 3] });
let browser;
const commands = [], errors = [];

async function seat(mode, nickname) {
  const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
  page.on('pageerror', error => errors.push(error.message));
  page.on('websocket', socket => socket.on('framesent', ({ payload }) => {
    if (typeof payload !== 'string' || !/^42\d*\["(?:take|repay)-bank-loan"/.test(payload)) return;
    const [event, data] = JSON.parse(payload.slice(payload.indexOf('[')));
    commands.push({ event, amount: data.amount ?? null });
  }));
  await page.goto(server.url + '/?client=' + mode);
  await expect(page.locator('html')).toHaveAttribute('data-poorup-client', mode);
  await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
  await page.locator('#home-alias').fill(nickname);
  return page;
}

const playerView = page => page.evaluate(async () => {
  const { state } = await import('/clientState.js');
  const player = state.players.find(seat => seat.name === 'ALEX');
  return { cash: player?.cash, remaining: player?.bankLoan?.remaining };
});
async function awaitCash(host, guest, cash) {
  await Promise.all([host, guest].map(page => expect.poll(async () => (await playerView(page)).cash).toBe(cash)));
}

try {
  browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
  const host = await seat(width === 1920 ? 'react' : 'legacy', 'ALEX');
  await host.locator('#open-create-btn').click();
  await host.locator('[data-vis="private"]').click();
  await host.locator('#room-create-code').fill('LOAN01');
  await expect(host.locator('#room-create-code-status')).toHaveText('READY');
  await host.locator('#room-create-btn').click();
  await host.locator('#setup-start-btn').click();
  await host.locator('select[data-setting="startingCash"]').selectOption('500');
  const bankLoans = host.locator('[data-setting="bankLoans"]');
  if (await bankLoans.getAttribute('aria-pressed') !== 'true') await bankLoans.click();
  await expect(bankLoans).toHaveAttribute('aria-pressed', 'true');

  const guest = await seat(width === 1920 ? 'legacy' : 'react', 'MORGAN');
  await guest.locator('#open-join-btn').click();
  await guest.locator('#room-join').fill('LOAN01');
  await guest.locator('#join-nickname').fill('MORGAN');
  await guest.locator('#join-room-submit').click();
  await guest.locator('#setup-grid [data-app="1"]').click();
  await guest.locator('#setup-start-btn').click();
  await expect(host.locator('#player-list')).toContainText('MORGAN');
  await host.locator('#lobby-start-btn').click();

  const roll = host.locator('#roll-btn');
  await roll.filter({ hasText: /roll dice/i }).click();
  await awaitCash(host, guest, 300);
  await roll.filter({ hasText: /roll dice/i }).click();
  const buy = host.locator('#choice-buy:visible,#hud-choice-buy:visible').first();
  await expect(buy).toBeVisible();
  await expect.poll(() => host.evaluate(async () => (await import('/clientState.js')).state.presentationBusy)).toBe(false);
  await buy.click();
  await awaitCash(host, guest, 180);

  await host.locator('#tab-deals').click();
  const bank = host.locator('details.finance-bank');
  if (await bank.getAttribute('open') === null) await bank.locator('summary').click();
  await host.locator('[data-bank-offer-open]').click();
  const loan = host.locator('#bank-loan-modal');
  await expect(loan).toBeVisible();
  await expect(loan).toContainText('$300');
  await expect(loan).toContainText('$450');
  await expect(loan).toContainText(/KUMASI/i);
  await loan.locator('[data-bank-offer-confirm]').click();
  await awaitCash(host, guest, 480);
  await expect.poll(async () => (await playerView(host)).remaining).toBe(450);
  await host.locator('[data-bank-repay-amount]').fill('75');
  await host.locator('[data-bank-action="repay"]').click();
  await awaitCash(host, guest, 405);
  await expect.poll(async () => (await playerView(host)).remaining).toBe(375);
  assert.deepEqual(commands, [{ event: 'take-bank-loan', amount: null }, { event: 'repay-bank-loan', amount: 75 }]);
  assert.deepEqual(errors, []);
  console.log(`Bank loan at ${width}×${height}: earned emergency eligibility, borrowed $300, repaid $75 once, $375 remaining.`);
} finally {
  await browser?.close();
  await server.close();
}

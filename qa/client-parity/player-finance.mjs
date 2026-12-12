// Real loopback match: no game state is seeded and no action is sent outside the UI.
import assert from 'node:assert/strict';
import { chromium, expect } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { serverFixture } from './fixture.mjs';

const width = Number(process.env.POORUP_FINANCE_WIDTH || 1920),
  height = width === 2560 ? 1440 : 1080;
assert([1920, 2560].includes(width), 'Supported desktop widths only');
const output = process.env.POORUP_FINANCE_EVIDENCE;
const baseline = process.env.POORUP_PARITY_BASELINE;
const renderer = process.env.POORUP_FINANCE_CLIENT || 'react';
assert(['react', 'legacy'].includes(renderer), 'Use the same renderer for both revisions');
const board = process.env.POORUP_FINANCE_BOARD || 'standard-40';
const fundingMode = process.env.POORUP_FINANCE_SPONSORSHIP || 'gift';
assert(['standard-40', 'metro-52'].includes(board));
assert(['gift', 'equity'].includes(fundingMode));
const artifactSuffix = board === 'standard-40' && fundingMode === 'gift' ? '' : '-' + board + '-' + fundingMode;
const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
const logs = [],
  captures = {};
const rendered = { after: new Map(), before: new Map() };
const state = (page) =>
  page.evaluate(async () => {
    const { state: s } = await import('/clientState.js');
    const p = s.playerContracts,
      active = p?.active || [];
    return {
      board: s.boardVariant,
      cash: Object.fromEntries(s.players.map((x) => [x.name, x.cash])),
      pending: s.playerContractOffer?.id || p?.pending?.id || null,
      active: active.map((c) => ({ id: c.id, remaining: c.remaining, amount: c.amount, kind: c.kind, equityShare: c.equityShare, durationRounds: c.durationRounds })),
      sponsor: s.sponsorship
        ? {
            mode: s.sponsorship.mode,
            reserved: s.sponsorship.totalContributed,
            needed: s.sponsorship.amountNeeded,
            entries: s.sponsorship.contributions?.length,
          }
        : null,
      owner: s.players.find((p) => p.id === s.owners[5])?.name,
      eligible: s.pendingBuyTile,
      busy: s.presentationBusy,
    };
  });
async function run(mode, checkout) {
  const match = await serverFixture({ checkout, dice: [2, 3] });
  const a = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' }),
    b = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
  const wire = [],
    errors = [];
  let step = 'begin';
  const page = async (c) => {
    const p = await c.newPage();
    p.setDefaultTimeout(8500);
    p.on('pageerror', (err) => errors.push(err.message));
    p.on('websocket', (ws) =>
      ws.on('framesent', ({ payload }) => {
        if (
          typeof payload === 'string' &&
          /^42\d*\["(?:propose|counter|respond|repay|request|accept|contribute|withdraw)-(?:player-contract|sponsored-purchase)"/.test(
            payload,
          )
        )
          wire.push(JSON.parse(payload.slice(payload.indexOf('['))));
      }),
    );
    await p.goto(match.url + '/?client=' + renderer);
    await expect(p.locator('html')).toHaveAttribute('data-poorup-client', renderer);
    await expect(p.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    await p.evaluate(() => document.fonts.ready);
    return p;
  };
  let host, guest;
  async function capture(label, loc) {
    await loc.page().mouse.move(2, 2);
    await loc.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const buf = await loc.screenshot({ caret: 'hide', animations: 'disabled' }),
      sha = createHash('sha256').update(buf).digest('hex');
    (captures[mode] ||= {})[label] = sha;
    rendered[mode].set(label, buf);
    if (output) {
      await mkdir(output, { recursive: true });
      await writeFile(resolve(output, mode + '-' + renderer + '-' + width + artifactSuffix + '-' + label + '.png'), buf);
    }
  }
  // The receiving seat opens the offer automatically; clicking the rail would target an inert background.
  const deal = (p) => expect(p.locator('#deal-detail-modal')).toBeVisible();
  const trace = (s) => {
    step = s;
    console.log(width, mode, s);
  };
  try {
    host = await page(a);
    guest = await page(b);
    trace('create-room');
    await host.locator('#home-alias').fill('ALEX');
    await host.locator('#open-create-btn').click();
    await host.locator('[data-vis=private]').click();
    await host.locator('#room-create-code').fill('CRED01');
    await expect(host.locator('#room-create-code-status')).toHaveText('READY');
    await host.locator('#room-create-btn').click();
    await host.locator('#setup-start-btn').click();
    await host.locator('select[data-setting=startingCash]').selectOption('500');
    await host.locator('select[data-setting=boardVariant]').selectOption(board);
    const toggle = async (key, v) => {
      const x = host.locator('[data-setting="' + key + '"]');
      if (((await x.getAttribute('aria-pressed')) === 'true') !== v) await x.click();
      await expect(x).toHaveAttribute('aria-pressed', String(v));
    };
    await toggle('playerFinance', true);
    await toggle('auction', false);
    await guest.locator('#home-alias').fill('MORGAN');
    await guest.locator('#open-join-btn').click();
    await guest.locator('#room-join').fill('CRED01');
    await guest.locator('#join-nickname').fill('MORGAN');
    await guest.locator('#join-room-submit').click();
    await guest.locator('#setup-grid [data-app="1"]').click();
    await guest.locator('#setup-start-btn').click();
    await host
      .locator('#player-list')
      .getByRole('button', { name: /MORGAN/i })
      .waitFor();
    await host.locator('#lobby-start-btn').click();
    await expect.poll(() => state(host)).toMatchObject({ board, cash: { ALEX: 500, MORGAN: 500 } });
    trace('builder');
    await host.locator('#tab-deals').click();
    await host.locator('[data-finance-open=loan]').click();
    const card = host.locator('#financing-card'),
      remote = guest.locator('#financing-card');
    if (renderer === 'react') await expect(card).toHaveAttribute('data-client-renderer', 'react');
    await expect.poll(() => card.evaluate((el) => el.contains(document.activeElement))).toBe(true);
    await card.locator('#financing-tab-equity').click();
    await expect(card.locator('#financing-send')).toBeDisabled();
    await card.locator('#financing-tab-equity').press('Home');
    await expect(card.locator('#financing-tab-loan')).toBeFocused();
    await card.locator('#finance-amount').fill('450');
    await card.locator('#finance-loan-rate').fill('10');
    await card.locator('#finance-loan-duration').fill('3');
    await expect(card.locator('#financing-preview')).toContainText('$495');
    await capture('builder', card);
    await card.locator('#financing-send').click();
    await expect.poll(async () => !!(await state(guest)).pending).toBe(true);
    trace('counter');
    await deal(guest);
    const offer = guest.locator('#deal-detail-card');
    if (renderer === 'react') await expect(offer).toHaveAttribute('data-client-renderer', 'react');
    await expect(offer).toContainText('NEEDS YOU');
    await capture('incoming-offer', offer);
    await offer.locator('[data-deal-action=negotiate]').click();
    await remote.locator('#negotiation-amount').fill('430');
    await expect(remote.locator('#negotiation-preview')).toContainText('$473');
    await capture('counter', remote);
    await remote.locator('#financing-negotiate-send').click();
    await deal(host);
    await host.locator('#deal-detail-card [data-deal-action=accept]').click();
    await expect
      .poll(() => state(guest))
      .toMatchObject({ cash: { ALEX: 70, MORGAN: 930 }, active: [{ remaining: 473, amount: 430 }] });
    trace('repay');
    await guest.locator('#tab-deals').click();
    await guest.locator('#deals-filter-active').click();
    await guest.locator('[data-finance-view]').first().click();
    await expect(remote.locator('[data-financing-repay]')).toBeVisible();
    await capture('borrower-ledger', remote);
    await remote.locator('[data-contract-repay-amount]').fill('30');
    await remote.locator('[data-financing-repay]').click();
    await expect
      .poll(() => state(guest))
      .toMatchObject({ cash: { ALEX: 100, MORGAN: 900 }, active: [{ remaining: 443 }] });
    await remote.locator('#financing-close').click();
    trace('sponsor-request');
    await host
      .locator('#roll-btn')
      .filter({ hasText: /roll dice/i })
      .click();
    await expect.poll(() => state(host), { timeout: 15000 }).toMatchObject({ eligible: 5, busy: false });
    await host.locator('#hud-choice-sponsor').click();
    const buyer = host.locator('#sponsorship-card'),
      backer = guest.locator('#sponsorship-card');
    const form = buyer.locator('[data-sponsorship-request-form]');
    await form.locator('[name=mode][value=equity]').check();
    await form.locator('[name=durationRounds]').fill('4');
    if (fundingMode === 'equity') {
      const share = form.locator('[name=sharePct]');
      await share.press('Home');
      for (let i = 0; i < 4; i += 1) await share.press('ArrowRight');
      await expect(share).toHaveValue('25');
    }
    await expect(form.locator('[data-sponsorship-mode-summary]')).toContainText('4 ROUNDS');
    await capture('funding-composer', buyer);
    await form.locator(`[name=mode][value=${fundingMode}]`).check();
    await form.locator('[type=submit]').click();
    await expect.poll(() => state(guest)).toMatchObject({ sponsor: { mode: fundingMode, needed: 100, reserved: 0 } });
    trace('escrow');
    await expect(buyer.locator('[data-sponsorship-action=accept]')).toBeDisabled();
    await capture('funding-buyer', buyer);
    const reserve = async (amount) => {
      await backer.locator('[data-sponsorship-form] [name=amount]').fill(String(amount));
      await backer.locator('[data-sponsorship-form] [type=submit]').click();
      await expect.poll(() => state(host)).toMatchObject({ sponsor: { reserved: amount, needed: 100 - amount, entries: 1 } });
    };
    await reserve(fundingMode === 'equity' ? 40 : 100);
    if (fundingMode === 'equity') {
      await expect(buyer.locator('[data-sponsorship-action=accept]')).toBeDisabled();
    } else await expect(buyer.locator('[data-sponsorship-action=accept]')).toBeEnabled();
    await capture('funding-reserved', buyer);
    await backer.locator('[data-sponsorship-action=withdraw]').click();
    await expect.poll(() => state(host)).toMatchObject({ sponsor: { reserved: 0 } });
    await reserve(100);
    await expect(buyer.locator('[data-sponsorship-action=accept]')).toBeEnabled();
    // The original request ACK can land after the escrow update. Its ordinary guarded
    // Close opens a confirmation; declining that Close keeps the live funding request.
    const guard = host.locator('#confirm-modal');
    if (await guard.isVisible()) {
      const title = await guard.locator('#confirm-title').innerText();
      const description = await guard.locator('#confirm-description').innerText();
      console.log(mode, 'escrow guard:', title, description);
      assert.match(title, /Leave this decision open/i);
      assert.match(description, /still waiting for a decision/i);
      await guard.locator('#confirm-cancel').click();
      await expect(guard).toBeHidden();
    }
    await buyer.locator('[data-sponsorship-action=accept]').click();
    await expect
      .poll(() => state(guest))
      .toMatchObject({ sponsor: null, owner: 'ALEX', cash: { ALEX: 0, MORGAN: 800 } });
    const { active } = await state(guest);
    if (fundingMode === 'equity') {
      assert.equal(active.length, 2, 'one new rent share on top of the original loan');
      const share = active.find((contract) => contract.kind === 'equity');
      assert.ok(share?.id);
      assert.deepEqual([share.amount, share.equityShare, share.durationRounds], [100, 25, 4]);
    } else assert.equal(active.length, 1, 'a gift creates no contract');
    for (const [event, count] of Object.entries({
      'propose-player-contract': 1,
      'counter-player-contract': 1,
      'respond-player-contract': 1,
      'repay-player-contract': 1,
      'request-sponsored-purchase': 1,
      'contribute-sponsored-purchase': 2,
      'withdraw-sponsored-purchase': 1,
      'accept-sponsored-purchase': 1,
    }))
      assert.equal(wire.filter(([e]) => event === e).length, count, event);
    assert.deepEqual(errors, []);
    logs.push({ mode, renderer, width, height, board, fundingMode, actions: wire.map(([e]) => e), errors });
    trace('PASS');
  } catch (e) {
    console.error(
      'Failed at ' + step,
      errors,
      host ? await state(host).catch(() => null) : null,
      guest ? await state(guest).catch(() => null) : null,
    );
    throw e;
  } finally {
    await Promise.all([a.close(), b.close()]);
    await match.close();
  }
}
// These panels paint translucent gradients over the live board. Chromium can round a few
// near-black pixels differently even across two unchanged reference runs. Do not ignore
// shape/text shifts: dimensions must match, <=32 pixels can differ, by <=2/255 each.
async function compareScreenshots() {
  const comparison = {};
  assert.deepEqual(Object.keys(captures.after).sort(), Object.keys(captures.before).sort());
  const page = await browser.newPage();
  try {
    for (const [label, sha] of Object.entries(captures.after)) {
      if (sha === captures.before[label]) {
        comparison[label] = { pixels: 0, maxChannel: 0 };
        continue;
      }
      const buffers = [rendered.after.get(label), rendered.before.get(label)].map((x) => x.toString('base64'));
      const result = await page.evaluate(async (images) => {
        const decoded = await Promise.all(
          images.map(async (data) => {
            const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
            const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
            const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
            const ctx = canvas.getContext('2d');
            ctx.drawImage(bitmap, 0, 0);
            bitmap.close();
            return {
              width: canvas.width,
              height: canvas.height,
              data: ctx.getImageData(0, 0, canvas.width, canvas.height).data,
            };
          }),
        );
        const [a, b] = decoded;
        if (a.width !== b.width || a.height !== b.height) throw new Error('Surface dimensions differ');
        let pixels = 0,
          maxChannel = 0;
        for (let i = 0; i < a.data.length; i += 4) {
          const delta = Math.max(...[0, 1, 2, 3].map((c) => Math.abs(a.data[i + c] - b.data[i + c])));
          if (delta) {
            pixels++;
            maxChannel = Math.max(maxChannel, delta);
          }
        }
        return { pixels, maxChannel };
      }, buffers);
      comparison[label] = result;
      assert(
        result.pixels <= 32 && result.maxChannel <= 2,
        `${label} changed ${result.pixels} pixels by up to ${result.maxChannel}/255`,
      );
    }
    return comparison;
  } finally {
    await page.close();
  }
}
try {
  await run('after', undefined);
  let comparison;
  if (baseline) {
    await run('before', resolve(baseline));
    comparison = await compareScreenshots();
    console.log(width, 'pixel comparison', JSON.stringify(comparison));
  }
  if (output)
    await writeFile(
      resolve(output, 'finance-' + renderer + '-' + width + artifactSuffix + '.json'),
      JSON.stringify({ runs: logs, digests: captures, comparison }, null, 2),
    );
} finally {
  await browser.close();
}

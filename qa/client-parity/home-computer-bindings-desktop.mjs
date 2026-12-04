#!/usr/bin/env node
// Normal browser controls and two disposable guest/signed-in contexts on a
// loopback server. A built-in computer is read through the real Social page.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { serverFixture } from './fixture.mjs';

const baseline = process.env.POORUP_HOME_COMPUTER_BASELINE;
const target = process.env.POORUP_HOME_COMPUTER_EVIDENCE;
const output = target ? resolve(target) : null;
const screenshots = [];
const room = 'ENTR98';
const accountName = 'Copper Finch';
const username = 'copperfinch';
const roomCode = page => page.locator('#room-join');
const nickname = page => page.locator('#join-nickname');
const join = page => page.locator('#join-room-submit');

async function capture(page, focus, label) {
  if (!output) return;
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.move(2, 2);
  await page.keyboard.press('Tab');
  await focus.focus();
  await expect(focus).toBeFocused();
  await page.evaluate(() => new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok))));
  const bytes = await page.screenshot({ animations:'disabled', caret:'hide' });
  await writeFile(resolve(output, label + '.png'), bytes);
  screenshots.push({ file:label + '.png', sha256:createHash('sha256').update(bytes).digest('hex') });
}

async function live(browser, checkout, stage, viewport, guestMode, botMode) {
  const match = await serverFixture({ checkout });
  const contexts=[], errors=[], sent=[];
  const pageFor = async (label, mode) => {
    const context = await browser.newContext({ viewport, deviceScaleFactor:1, reducedMotion:'reduce' });
    contexts.push(context);
    const page = await context.newPage();
    page.setDefaultTimeout(20_000);
    page.on('pageerror', err => errors.push(err.message));
    page.on('websocket', socket => {
      if (new URL(socket.url()).pathname !== '/socket.io/') return;
      socket.on('framesent', ({ payload }) => {
        if (typeof payload !== 'string' || !/^42\d*\["(?:join-room|get-computer-profile)"/.test(payload)) return;
        const [event, value] = JSON.parse(payload.slice(payload.indexOf('[')));
        sent.push({ seat:label, event, roomCode:value.roomCode || null, personaId:value.personaId || null });
      });
    });
    await page.goto(match.url + '/?client=' + mode);
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', mode);
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    return page;
  };

  try {
    const host = await pageFor('host', botMode);
    await host.locator('#home-alias').fill('LINEN');
    await host.locator('#open-create-btn').click();
    await host.locator('[data-vis="private"]').click();
    await host.locator('#room-create-name').fill('Evening Table');
    await host.locator('#room-create-code').fill(room);
    await host.locator('#room-create-btn').click();
    await host.locator('#setup-start-btn').click();

    const guest = await pageFor('guest', guestMode);
    const alias = guest.locator('#home-alias');
    const openJoin = guest.locator('#open-join-btn');
    const error = guest.locator('#join-form-error');
    await expect(alias).toHaveValue('');
    await alias.fill('garnet');
    await expect(alias).toHaveValue('GARNET');
    await alias.press('Enter');
    await expect(openJoin).toBeFocused();
    assert.equal(await guest.evaluate(() => localStorage.getItem('poorup.guest.alias.v1')), 'GARNET');
    await openJoin.press('Enter');
    await expect(roomCode(guest)).toBeVisible();

    await roomCode(guest).fill('bad!');
    await expect(roomCode(guest)).toHaveValue('BAD');
    await join(guest).click();
    await expect(error).toHaveText('ENTER A 6-CHARACTER ROOM CODE.');
    await expect(roomCode(guest)).toBeFocused();
    assert.deepEqual(sent, []);
    await capture(guest, roomCode(guest), `${stage}-${viewport.width}-${guestMode}-code-error`);

    await roomCode(guest).fill(room.toLowerCase());
    await expect(roomCode(guest)).toHaveValue(room);
    await nickname(guest).fill('');
    await join(guest).click();
    await expect(error).toHaveText('ENTER THE PLAYER NAME FOR THIS ROOM.');
    await expect(nickname(guest)).toBeFocused();
    assert.deepEqual(sent, []);
    await nickname(guest).fill('garnet');
    await join(guest).click();
    await expect(guest.locator('#setup-wrap')).toBeVisible();
    await guest.locator('#setup-grid [data-app="1"]').click();
    await guest.locator('#setup-start-btn').click();
    await expect(host.locator('#player-list')).toContainText('GARNET');
    await expect(guest.locator('#topnav-room')).toHaveText(room);
    assert.deepEqual(sent, [{ seat:'guest', event:'join-room', roomCode:room, personaId:null }]);

    const viewer = await pageFor('viewer', botMode);
    await viewer.locator('#home-profile-tab').click();
    await viewer.locator('#profile-hero-account-btn').click();
    const modal = viewer.locator('#account-modal');
    await expect(modal).toBeVisible();
    await viewer.locator('#account-username-input').fill(username);
    await expect(viewer.locator('#account-username-status')).toContainText('Username is available');
    await viewer.locator('#account-display-input').fill(accountName);
    await viewer.locator('#account-password-input').fill('Local-room-fixture-872!');
    await viewer.locator('#account-form button[type=submit]').click();
    await expect(modal).toBeHidden();
    const welcome = viewer.locator('#toast-stack .parlor-toast', { hasText:'Account created.' });
    await welcome.getByRole('button', { name:'Dismiss notification' }).click();
    await expect(viewer.locator('#profile-hero-handle')).toHaveText('@' + username + ' · PLAYER');

    await viewer.locator('#view-profile [data-top-surface="social"]').click();
    const social = viewer.locator('#social-page-content');
    await expect(viewer.locator('#view-social')).toBeVisible();
    await social.locator('[data-social-search-input]').fill('brass');
    await social.locator('[data-social-search-form] button[type=submit]').click();
    const bot = social.locator('[data-social-player="computer:brass-ledger"]');
    await expect(bot).toBeVisible();
    await bot.click();
    const profile = viewer.locator('#view-profile');
    await expect(profile).toHaveAttribute('data-subject', 'computer');
    await expect(viewer.locator('#profile-hero-name')).toHaveText('BRASS LEDGER');
    await expect(viewer.locator('#profile-hero-handle')).toHaveText('COMPUTER · TABLE');
    await expect(viewer.locator('#profile-hero-state')).toHaveText('COMPUTER PLAYER · RECORD KEPT APART FROM ACCOUNTS');
    await expect(viewer.locator('#profile-tab-account')).toBeHidden();
    await expect(viewer.locator('.computer-profile-note')).toBeVisible();
    const back = viewer.locator('#profile-back-btn');
    await capture(viewer, back, `${stage}-${viewport.width}-${botMode}-computer-record`);
    await back.click();
    await expect(viewer.locator('#view-home')).toBeVisible();
    await expect(viewer.locator('#home-you-name')).toHaveText(accountName);
    assert.deepEqual(sent, [
      { seat:'guest', event:'join-room', roomCode:room, personaId:null },
      { seat:'viewer', event:'get-computer-profile', roomCode:null, personaId:'brass-ledger' },
    ]);
    assert.deepEqual(errors, []);
    return { viewport, guestMode, botMode, alias:'GARNET', room,
      focus:['Join Room', 'Room Code', 'Player Name'],
      labels:['ENTER A 6-CHARACTER ROOM CODE.', 'ENTER THE PLAYER NAME FOR THIS ROOM.'],
      profile:{ name:'BRASS LEDGER', difficulty:'TABLE', separatedFromAccount:true, returned:true }, sent };
  } catch (error) {
    console.error(`${stage} ${viewport.width} ${JSON.stringify({ sent, errors })}`);
    throw error;
  } finally {
    await Promise.all(contexts.map(context => context.close()));
    await match.close();
  }
}

if (output) await mkdir(output, { recursive:true });
const browser = await chromium.launch({ executablePath:process.env.POORUP_QA_BROWSER || undefined });
const runs = [];
try {
  const layouts = [
    [{ width:1920,height:1080 }, 'react', 'legacy'],
    [{ width:2560,height:1440 }, 'legacy', 'react'],
  ];
  for (const layout of layouts) {
    const before = baseline ? await live(browser, resolve(baseline), 'before', ...layout) : null;
    const after = await live(browser, undefined, 'after', ...layout);
    if (before) assert.deepEqual(after, before);
    runs.push({ before, after });
    console.log(JSON.stringify({ before, after }));
  }
  if (output) await writeFile(resolve(output,'receipt.json'), JSON.stringify({ runs,screenshots }, null, 2) + '\n');
} finally { await browser.close(); }

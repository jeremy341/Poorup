#!/usr/bin/env node
// Actual desktop entry: two local seats buy a deed, then watch live mortgage
// receipts. Only the prior long history is a disposable presentation fixture.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium, expect as baseExpect } from '@playwright/test';
import { serverFixture } from './fixture.mjs';

const expect = baseExpect.configure({ timeout: 15_000 });
const baseline = process.env.POORUP_EVENT_LOG_BASELINE;
const output = process.env.POORUP_EVENT_LOG_EVIDENCE;
const widths = process.env.POORUP_EVENT_LOG_WIDTH ? [Number(process.env.POORUP_EVENT_LOG_WIDTH)] : [1920,2560];
const modes = (process.env.POORUP_EVENT_LOG_MODES || 'react,legacy').split(',');
assert(widths.every(width => width === 1920 || width === 2560));
assert(modes.every(mode => ['react','legacy'].includes(mode)));

function createSeat({ browser, width, height, contexts, errors, actions, match, mode }) {
  return async function seat(alias) {
    const context = await browser.newContext({ viewport:{ width,height }, locale:'en-US', reducedMotion:'reduce', timezoneId:'UTC', serviceWorkers:'block' });
    contexts.push(context);
    await context.route('**/*',route => new URL(route.request().url()).origin === match.url ? route.continue() : route.abort());
    const page = await context.newPage();
    await page.clock.setFixedTime(new Date('2026-12-03T02:25:00Z'));
    page.on('pageerror',err => errors.push({ alias,message:err.message }));
    page.on('websocket',ws => ws.on('framesent',({ payload }) => {
      if (typeof payload !== 'string' || !/^42\d*\["(?:start-game|roll-dice|purchase-property|manage-property|send-chat|leave-room)"/.test(payload)) return;
      const [event,data] = JSON.parse(payload.slice(payload.indexOf('[')));
      actions.push({ alias,event,tile:data?.tileIndex ?? null,action:data?.action ?? null });
    }));
    await page.goto(`${match.url}/?client=${mode}`);
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client',mode);
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    await page.locator('#home-alias').fill(alias);
    return page;
  };
}

function createCapture({ width, height, directory, captures }) {
  return async function capture(page,label,selector) {
    if (!output) return;
    await page.bringToFront();
    await page.mouse.move(0,0);
    const target = page.locator(selector);
    await expect(target).toBeVisible();
    const semantic = await target.evaluate(async el => {
      await document.fonts.ready;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const r = el.getBoundingClientRect();
      const log = document.querySelector('#log-drawer');
      const body = document.querySelector('#drawer-body');
      return { bounds:[r.x,r.y,r.width,r.height], content:el.innerText, focus:document.activeElement?.id,
        logOpen:log.classList.contains('is-open'), status:log.querySelector('[data-log-new-status]')?.textContent ?? null,
        scrollTop:body.scrollTop, hiddenPreference:document.querySelector('#right-rail-game').classList.contains('is-panel-hidden') };
    });
    const bytes = await page.screenshot({ animations:'disabled',caret:'hide' });
    const file = `${directory}/${label}.png`;
    await writeFile(resolve(output,file),bytes);
    captures.push({ label,viewport:`${width}x${height}`,width,height,file,semantic,sha256:createHash('sha256').update(bytes).digest('hex') });
  };
}

async function playRoundAndInspectLog({ host, guest, toggle, boardRows, capture, log, dismiss, rows, count, mode, drawerBody, readState, board, setPhase }) {
  setPhase('actual private two-seat round and accepted property purchase');
  await host.locator('#open-create-btn').click();
  await host.locator('[data-vis=private]').click();
  await host.locator('#room-create-code').fill('LOGQA1');
  await expect(host.locator('#room-create-code-status')).toHaveText('READY');
  await host.locator('#room-create-btn').click();
  await host.locator('#setup-start-btn').click();
  await guest.locator('#open-join-btn').click();
  await guest.locator('#room-join').fill('LOGQA1');
  await guest.locator('#join-nickname').fill('MORGAN');
  await guest.locator('#join-room-submit').click();
  await guest.locator('#setup-grid [data-app="1"]').click();
  await guest.locator('#setup-start-btn').click();
  await expect(host.locator('#player-list')).toContainText('MORGAN');
  await host.locator('#lobby-start-btn').click();
  await expect(toggle).toHaveAttribute('aria-expanded','false');
  await host.locator('#roll-btn').filter({ hasText:/roll dice/i }).click();
  const buy = host.locator('#choice-buy:visible,#hud-choice-buy:visible').first();
  await expect(buy).toBeVisible();
  await expect.poll(() => host.evaluate(async () => (await import('/clientState.js')).state.presentationBusy)).toBe(false);
  await buy.click();
  await expect.poll(() => readState(guest)).toEqual({ mortgaged:false,cash:1440 });
  await expect(boardRows.first()).toContainText(/purchased rio for \$60/i);
  await expect(boardRows.first()).toHaveAttribute('data-age','0');
  await expect(boardRows.first().locator('.log-num')).toHaveText('$60');
  await expect(guest.locator('#board-feed')).toBeVisible();
  await capture(guest,'live-board-feed-after-purchase','#board-feed-lines');

  setPhase('opens as a nonmodal region from header and restores focus on Escape');
  await toggle.click();
  await expect(log).toBeVisible();
  await expect(log).toHaveAttribute('role','region');
  assert.equal(await log.getAttribute('aria-modal'),null);
  await expect(log).toHaveAttribute('aria-hidden','false');
  await expect(log).toHaveJSProperty('inert',false);
  await expect(guest.locator('#board-frame')).toHaveJSProperty('inert',false);
  await expect(toggle).toHaveAttribute('aria-expanded','true');
  await expect(dismiss).toBeFocused();
  await expect(rows.first()).toContainText(/purchased rio for \$60/i);
  await expect(rows.first().locator('.log-num')).toHaveText('$60');
  const originalCount = await rows.count();
  await expect(count).toHaveText(`${originalCount} ENTRIES`);
  await expect(rows.first().locator('.log-n')).toHaveText(String(originalCount).padStart(2,'0'));
  await expect(rows.last().locator('.log-n')).toHaveText('01');
  if (mode === 'react') {
    await expect(board).toHaveAttribute('data-client-renderer','react');
    await expect(drawerBody).toHaveAttribute('data-client-renderer','react');
  } else assert.equal(await drawerBody.getAttribute('data-client-renderer'),null);
  await capture(guest,'live-drawer-numbered-purchase','#log-drawer');
  await guest.keyboard.press('Escape');
  await expect(log).toBeHidden();
  await expect(log).toHaveAttribute('aria-hidden','true');
  await expect(log).toHaveJSProperty('inert',true);
  await expect(toggle).toBeFocused();
  return { originalCount };
}

async function verifyHiddenRailAndIncomingNotice({ guest, rail, panelPrefs, log, dismiss, toggle, rows, count, scrollState, height, drawerBody, status, host, mortgages, boardRows, capture, readState, setPhase }) {
  setPhase('drawer remains accessible with the saved right rail hidden');
  await guest.locator('#panels-btn').click();
  await guest.locator('[data-panel-toggle="rightRail"]').uncheck();
  await guest.locator('#panel-menu-close').click();
  await expect(rail).toBeHidden();
  assert.equal(await panelPrefs(),false);
  // Existing shortcuts ignore focused buttons. Use the real table skip
  // link to focus the waiting player's game surface before pressing L.
  await guest.keyboard.press('l');
  await expect(log).toBeHidden();
  await guest.locator('#skip-to-action').press('Enter');
  await expect(guest.locator('#game-main')).toBeFocused();
  await guest.keyboard.press('l');
  await expect(log).toBeVisible();
  await expect(dismiss).toBeFocused();
  await expect(guest.locator('#board-frame')).toHaveJSProperty('inert',false);
  assert.equal(await panelPrefs(),false);
  await guest.keyboard.press('Escape');
  await expect(rail).toBeHidden();
  await expect(toggle).toBeFocused();

  setPhase('seed normally formatted past notices and watch a real incoming mortgage while scrolled');
  // Fill only the reader's past display notices. New receipts, cash, room,
  // and turn remain authoritative and use the real browser/server paths.
  await guest.evaluate(async () => {
    const { state } = await import('/clientState.js');
    const { syncLog } = await import('/clientStateSync.js');
    state.activityRoomCode = state.roomCode;
    state.activityNotices = Array.from({ length:40 },(_,i) => ({ id:`qa-history-${i}`, timestamp:i+1,
      text:`Table Journal ${String(i+1).padStart(2,'0')} · Bank cleared ${1_000+i} in settled property receipts. Copies stay in the local ledger until the closing balance is verified.` }));
    syncLog({ feed:state.lastGameFeed });
  });
  await guest.locator('#skip-to-action').press('Enter');
  await expect(guest.locator('#game-main')).toBeFocused();
  await guest.keyboard.press('l');
  await expect(log).toBeVisible();
  await expect(dismiss).toBeFocused();
  await expect(rows).toHaveCount(40);
  await expect(count).toHaveText('40 ENTRIES');
  const overflow = await scrollState();
  assert.ok(overflow.max > 200,`fixture history should overflow the actual ${height}px drawer; received ${overflow.max}`);
  await drawerBody.evaluate(el => { el.scrollTop = 137; });
  assert.equal((await scrollState()).top,137);
  await status.evaluate(el => {
    const text = [];
    globalThis.qaLogAnnouncements = text;
    new MutationObserver(list => {
      for (const change of list) {
        for (const n of change.addedNodes) if (n.textContent) text.push(n.textContent);
      }
    }).observe(el,{ childList:true });
  });
  await host.getByRole('button',{ name:'Manage RIO' }).click();
  await expect(mortgages).toContainText('MORTGAGE +$30');
  await mortgages.press('Enter');
  await expect.poll(() => readState(guest)).toEqual({ mortgaged:true,cash:1470 });
  await expect(rows.first()).toContainText(/mortgaged rio for \$30/i);
  await expect(boardRows.first()).toContainText(/mortgaged rio for \$30/i);
  await expect(boardRows).toHaveCount(40);
  assert.equal((await scrollState()).top,137);
  await expect.poll(() => guest.evaluate(() => globalThis.qaLogAnnouncements.includes('NEW ENTRIES AVAILABLE'))).toBe(true);
  await expect(status).toHaveAttribute('aria-live','polite');
  await expect(status).toHaveAttribute('aria-atomic','true');
  await capture(guest,'drawer-reading-after-live-mortgage','#log-drawer');
}

async function verifyPinnedLogTail({ drawerBody, scrollState, mortgages, rows, boardRows, status, capture, guest, dismiss, log, rail, toggle, panelPrefs, readState, setPhase }) {
  setPhase('scroll tail remains pinned after the next real receipt');
  await drawerBody.evaluate(el => { el.scrollTop = el.scrollHeight; });
  let location = await scrollState();
  assert.ok(location.max-location.top<=1);
  await expect(mortgages).toHaveText('UNMORTGAGE $33');
  await mortgages.press('Enter');
  await expect.poll(() => readState(guest)).toEqual({ mortgaged:false,cash:1437 });
  await expect(rows.first()).toContainText(/unmortgaged rio/i);
  await expect(boardRows.first()).toContainText(/unmortgaged rio/i);
  location = await scrollState();
  assert.ok(location.max-location.top<=1);
  await expect(status).toBeEmpty();
  await expect(rows.last().locator('.log-n')).toHaveText('01');
  await capture(guest,'drawer-pinned-tail-after-live-unmortgage','#log-drawer');
  await dismiss.click();
  await expect(log).toBeHidden();
  await expect(rail).toBeHidden();
  await expect(toggle).toHaveAttribute('aria-expanded','false');
  await expect(toggle).toBeFocused();
  assert.equal(await panelPrefs(),false);
  await capture(guest,'drawer-close-keeps-saved-hidden-rail','#center-field');
}

async function run(browser,{ checkout, revision, width, mode }) {
  const height = width === 1920 ? 1080 : 1440;
  const match = await serverFixture({ checkout, neutralMarket:true, dice:[1,2] });
  const contexts = [];
  const actions = [];
  const errors = [];
  const captures = [];
  const directory = `${revision}/${mode}/${width}x${height}`;
  if (output) await mkdir(resolve(output,directory),{ recursive:true });
  let phase = 'entry';

  const seat = createSeat({ browser, width, height, contexts, errors, actions, match, mode });
  const capture = createCapture({ width, height, directory, captures });

  try {
    const host = await seat('ALEX');
    const guest = await seat('MORGAN');
    const board = guest.locator('#board-feed-lines');
    const boardRows = board.locator('.board-feed-line');
    const log = guest.locator('#log-drawer');
    const drawerBody = guest.locator('#drawer-body');
    const rows = drawerBody.locator('.log-line');
    const toggle = guest.locator('#log-toggle-btn');
    const dismiss = guest.locator('#drawer-close');
    const rail = guest.locator('#right-rail-game');
    const status = log.locator('[data-log-new-status]');
    const count = log.locator('#drawer-count');
    const panelPrefs = () => guest.evaluate(() => JSON.parse(localStorage.getItem('poorup-panel-visibility-v1')).rightRail);
    const scrollState = () => drawerBody.evaluate(el => ({ top:el.scrollTop,max:el.scrollHeight-el.clientHeight }));
    const mortgages = host.locator('#deed-detail-mortgage');
    const readState = page => page.evaluate(async () => {
      const { state } = await import('/clientState.js');
      return { mortgaged:Boolean(state.mortgaged[3]), cash:state.players.find(p => p.name === 'ALEX')?.cash };
    });

    const { originalCount } = await playRoundAndInspectLog({ host, guest, toggle, boardRows, capture, log, dismiss, rows, count, mode, drawerBody, readState, board, setPhase: value => { phase = value; } });
    await verifyHiddenRailAndIncomingNotice({ guest, rail, panelPrefs, log, dismiss, toggle, rows, count, scrollState, height, drawerBody, status, host, mortgages, boardRows, capture, readState, setPhase: value => { phase = value; } });
    await verifyPinnedLogTail({ drawerBody, scrollState, mortgages, rows, boardRows, status, capture, guest, dismiss, log, rail, toggle, panelPrefs, readState, setPhase: value => { phase = value; } });
    const expected = [
      { alias:'ALEX',event:'start-game',tile:null,action:null },
      { alias:'ALEX',event:'roll-dice',tile:null,action:null },
      { alias:'ALEX',event:'purchase-property',tile:3,action:null },
      { alias:'ALEX',event:'manage-property',tile:3,action:'mortgage' },
      { alias:'ALEX',event:'manage-property',tile:3,action:'unmortgage' },
    ];
    assert.deepEqual(actions,expected);
    assert.deepEqual(errors,[]);
    return { captures, proof:{ actions, originalCount, historyRows:40, offsetPreserved:137, newEntriesAnnounced:true, followedTail:true,
      nonmodal:true, savedHiddenRail:true, focusReturned:true, receiptCash:[1440,1470,1437] } };
  } catch (error) {
    console.error(width,mode,revision,phase,'actions:',actions,'page errors:',errors);
    throw error;
  } finally {
    await Promise.all(contexts.map(ctx => ctx.close()));
    await match.close();
  }
}

const browser = await chromium.launch({ executablePath:process.env.POORUP_QA_BROWSER || undefined, headless:true,
  args:['--no-sandbox','--disable-dev-shm-usage'] });
try {
  for (const width of widths) {
    const runs = [];
    for (const mode of modes) {
      const after = await run(browser,{ revision:'after',width,mode });
      const before = baseline ? await run(browser,{ checkout:baseline,revision:'before',width,mode }) : null;
      const variants = [];
      if (before) {
        assert.deepEqual(after.proof,before.proof);
        assert.equal(after.captures.length,before.captures.length);
        for (const [i,a] of after.captures.entries()) {
          const b = before.captures[i];
          assert.equal(a.label,b.label);
          assert.deepEqual(a.semantic,b.semantic);
          if (a.sha256 !== b.sha256) variants.push(a.label);
        }
      }
      runs.push({ width,mode,before,after,variants });
      console.log(width,mode,'live table feed and event drawer passed;',after.captures.length,'pairs; PNG differences:',variants.join(',') || 'none');
    }
    if (output) await writeFile(resolve(output,`event-log-${width}.json`),JSON.stringify(runs,null,2)+'\n');
  }
} finally { await browser.close(); }

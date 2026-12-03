#!/usr/bin/env node
// Run against the baseline and candidate checkouts with identical arguments
// except --checkout/--output. Only real loopback gameplay emits actions.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { expect } from '@playwright/test';
import { chromium } from 'playwright';
import { serverFixture } from './fixture.mjs';

const { values } = parseArgs({options:{
  checkout:{type:'string', default:'.'}, output:{type:'string'},
  width:{type:'string',default:'1920'}, height:{type:'string',default:'1080'},
  parlor:{type:'boolean',default:false}, keyboard:{type:'boolean',default:false},
  'reduced-motion':{type:'boolean',default:false}, metro:{type:'boolean',default:false},
  inspect:{type:'boolean',default:false}, 'hud-flight':{type:'boolean',default:false},
  'snapshot-surfaces':{type:'boolean',default:false}, 'socket-effects':{type:'boolean',default:false},
}});
assert(values.output, 'pass --output for evidence outside the checkout');
const viewport = { width:Number(values.width), height:Number(values.height) };
assert([[1920,1080],[2560,1440]].some(([w,h]) => w === viewport.width && h === viewport.height));
const output = resolve(values.output);
const checkout = resolve(values.checkout);
await mkdir(output, { recursive:true });
assert(!values['snapshot-surfaces'] || !values.metro, 'the jail journey uses the Standard Passing By tile');
assert(!values['socket-effects'] || (!values.metro && !values['snapshot-surfaces']), 'the notice journey uses the Standard deck');
const server = await serverFixture({
  checkout, neutralMarket:true,
  dice:values['snapshot-surfaces'] ? [2,3,2,3,2,2,2,2,3,3,2,3] : values['socket-effects'] ? [2,3,2,3,1,1] : [2,3],
  cardIndex:values['socket-effects'] ? 7 : null,
});
const errors = [], captures = [];
const tileCount = values.metro ? 52 : 40;
let browser;
try {
  browser = await chromium.launch({ executablePath:process.env.POORUP_QA_BROWSER || undefined });
  async function seat(mode) {
    // Optional reduced motion leaves both HUD dice stable in the mid-roll
    // capture; the ordinary motion journey still exercises interpolation.
    const context = await browser.newContext({ viewport, locale:'en-US', timezoneId:'UTC', deviceScaleFactor:1,
      reducedMotion:values['reduced-motion'] ? 'reduce' : 'no-preference', });
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      return url.origin === server.url || url.protocol === 'data:' || url.protocol === 'blob:'
        ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(30_000);
    page.on('pageerror', e => errors.push(e.message));
    const parlor = values.parlor && mode === 'react';
    await page.goto(`${server.url}/?client=${mode}${parlor ? '&design=parlor&dice=legacy' : ''}`);
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client', mode);
    if (parlor) await expect(page.locator('html')).toHaveAttribute('data-poorup-preview', 'parlor');
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    return page;
  }
  async function capture(page, name) {
    await page.mouse.move(8, 8);
    await page.evaluate(async () => { await document.fonts.ready; });
    if (name !== '04-roll-locked' && name !== '19-react-dice-total') {
      // Capture the settled desktop surface, not a transient ring, pawn
      // hop, purchase stamp or cash flash from the preceding input.
      await expect(page.locator('.tile.is-arrival-cue,.tile.is-stamping,.tile-build.is-popping,.piece.is-hopping,.piece.is-landing,.is-cash-up,.is-cash-down')).toHaveCount(0);
    }
    await page.screenshot({path:resolve(output, `${name}.png`), animations:'disabled'});
    captures.push(name);
  }
  const host = await seat('react');
  const guest = await seat('legacy');
  const roll = (page, label) => page.locator('#roll-btn').filter({ hasText:label });
  const control = (page, selector) => page.locator(selector);
  const localToken = page => control(page, '#token-layer .piece[data-player="p1"]');
  const tokenTarget = el => el.evaluate(node => ['--piece-x','--piece-y'].map(prop => node.style.getPropertyValue(prop)));
  const currentSeat = page => page.evaluate(async () => {
    const { state } = await import('/clientState.js');
    const me = state.players[0];
    return { seat:me.serverId, cash:me.cash, position:me.pos, match:state.serverGameStartedAt };
  });
  const presentationBusy = page => page.evaluate(async () => {
    const {state} = await import('/clientState.js');
    return state.presentationBusy;
  });
  await control(host,'#home-alias').fill('ALEX');
  await control(host,'#open-create-btn').click();
  await control(host,'#room-create-name').fill('QA contract');
  await control(host,'[data-vis="private"]').click();
  await control(host,'#room-create-code').fill('QA2WEB');
  await control(host,'#room-create-btn').click();
  await control(host,'#setup-start-btn').click();
  if (values.metro) {
    await host.locator('[data-setting="boardVariant"]').selectOption('metro-52');
    await expect(host.locator('#board-grid')).toHaveAttribute('data-board-variant','metro-52');
  }
  if (values['hud-flight']) {
    const flights = host.locator('[data-setting="flights"]');
    await flights.click();
    await expect(flights).toHaveAttribute('aria-pressed','true');
  }
  await control(guest,'#home-alias').fill('MORGAN');
  await control(guest,'#open-join-btn').click();
  await control(guest,'#room-join').fill('QA2WEB');
  await control(guest,'#join-nickname').fill('MORGAN');
  await control(guest,'#join-room-submit').click();
  await control(guest,'#setup-grid [data-app="1"]').click();
  await control(guest,'#setup-start-btn').click();
  await host.getByText('MORGAN',{exact:true}).first().waitFor();
  await expect(roll(host,/press start round/i)).toBeDisabled();
  await capture(host,'01-lobby-hud-and-board');
  await control(host,'#lobby-start-btn').click();

  await expect(control(host,'#react-board-tiles [data-tile]')).toHaveCount(tileCount);
  await expect(control(guest,'#board-grid .tile[data-tile]')).toHaveCount(tileCount);
  await expect(roll(host,/roll dice/i)).toBeEnabled();
  await expect(roll(guest,/waiting/i)).toBeDisabled();
  await expect(localToken(host)).toBeVisible();
  await expect(control(host,'#turn-coach')).toBeVisible();
  if (values.parlor) {
    await expect(host.locator('#token-layer .piece[data-parlor-piece="classic-avatar"]')).toHaveCount(2);
    await expect(host.locator('.tile[data-tile="0"][data-parlor-go-occupied]')).toBeVisible();
    await expect(host.locator('#hud-dice')).toBeVisible();
  }
  const origin = await tokenTarget(localToken(host));
  assert(origin.every(value => value.endsWith('px')));
  await capture(host,'02-react-roll-ready');
  await capture(guest,'03-legacy-waiting');
  if (values.keyboard) {
    for (const [page,name] of [[host,'react'],[guest,'legacy']]) {
      const tiles = page.locator('#board-grid .tile');
      const space = index => tiles.and(page.locator(`[data-tile="${index}"]`));
      await space(1).focus();
      await page.keyboard.press('ArrowLeft');
      await expect(space(0)).toBeFocused();
      await expect(space(0)).toHaveAttribute('aria-disabled','true');
      await page.keyboard.press('Enter');
      await expect(page.locator('#popup')).toHaveClass(/is-hidden/);
      await page.keyboard.press('End');
      await expect(space(tileCount - 1)).toBeFocused();
      await page.keyboard.press('Home');
      await expect(space(0)).toBeFocused();
      await page.keyboard.press('ArrowRight');
      await expect(space(1)).toBeFocused();
      await expect(page.locator('#board-grid .tile[tabindex="0"]')).toHaveCount(1);
      await capture(page,`09-${name}-keyboard-tile-focus`);
      if (values.inspect) {
        await page.keyboard.press('Enter');
        await expect(page.locator('#popup')).toBeVisible();
        await expect(page.locator('#popup-card-title')).toContainText('SALVADOR');
        await capture(page,`10-${name}-tile-inspection`);
        await page.keyboard.press('Escape');
        await expect(page.locator('#popup')).toBeHidden();
        await expect(space(1)).toBeFocused();
      }
    }
  }
  const coachClose = control(host,'#turn-coach-close');
  await coachClose.focus();
  await host.keyboard.press('Enter');
  await expect(control(host,'#turn-coach')).toBeHidden();
  await expect(roll(host,/roll dice/i)).toBeFocused();
  await roll(host,/roll dice/i).click();
  await expect(roll(host,/rolling/i)).toBeDisabled();
  await capture(host,'04-roll-locked');
  if (values['socket-effects']) {
    const total = control(host, '.dice-roll-total.is-visible');
    await expect(total).toHaveAttribute('aria-label','Dice total: 5');
    await capture(host,'19-react-dice-total');
  }

  // Evidence the piece moved using the real walk and not merely an
  // authoritative post-roll snap: intermediate target differs from origin
  // and final tile even before the .is-moving state has been cleared.
  const intermediate = values['reduced-motion'] ? null : await host.waitForFunction(([x,y]) => {
    const el = document.querySelector('#token-layer .piece[data-player="p1"].is-moving');
    if (!el) return false;
    const px = el.style.getPropertyValue('--piece-x');
    const py = el.style.getPropertyValue('--piece-y');
    return px && py && (px !== x || py !== y) && [px,py];
  }, origin, {timeout:8_000}).then(result => result.jsonValue());
  const buy = control(host,'#choice-buy:visible,#hud-choice-buy:visible').first();
  await expect(buy).toBeVisible();
  await expect.poll(() => presentationBusy(host), {timeout:15_000}).toBe(false);
  await expect(localToken(host)).not.toHaveClass(/is-moving|is-hopping|is-landing/);
  const destination = await tokenTarget(localToken(host));
  if (intermediate) assert.notDeepEqual(intermediate, destination, 'the real walk should visit an intermediate tile');
  else assert.notDeepEqual(origin, destination, 'reduced-motion still settles at the authoritative destination');
  assert.equal((await currentSeat(host)).position, 5);
  await capture(host,'05-settled-board-and-purchase');
  // Inline acquisition deliberately replaces (does not overlay) the primary control.
  await expect(roll(host,/resolve purchase/i)).toBeHidden();
  await expect(buy).toBeEnabled();
  await buy.click();
  await expect.poll(async () => (await currentSeat(host)).cash).toBe(1300);
  await expect(control(host,'#hud-cash')).toHaveText('$1,300');
  await expect(control(host,'#hud-cash-action .cash-chip')).toHaveCount(0, {timeout:5_000});
  await expect(control(host,'#react-board-tiles [data-tile="5"]')).toHaveAccessibleName(/alex/i);
  await expect(control(guest,'#board-grid [data-tile="5"]')).toHaveAccessibleName(/alex/i);
  await expect(roll(host,/end turn/i)).toBeEnabled();
  await capture(host,'06-owned-property-and-end-turn');
  await roll(host,/end turn/i).click();

  await expect(roll(guest,/roll dice/i)).toBeEnabled();
  const previous = await currentSeat(guest);
  await guest.reload();
  await expect(control(guest,'html')).toHaveAttribute('data-poorup-client','legacy');
  await expect(roll(guest,/roll dice/i)).toBeEnabled();
  await expect.poll(() => currentSeat(guest)).toEqual(previous);
  await capture(guest,'07-legacy-reconnected-roll-ready');
  await roll(guest,/roll dice/i).click();
  await expect(roll(guest,/end turn/i)).toBeEnabled();
  await expect.poll(async () => (await currentSeat(guest)).cash).toBe(1475);
  await expect(control(guest,'#hud-cash')).toHaveText('$1,475');
  await expect(control(guest,'#hud-cash-action .cash-chip')).toHaveCount(0, {timeout:5_000});
  await capture(guest,'08-legacy-rent-and-end-turn');
  await roll(guest,/end turn/i).click();

  await expect(roll(host,/roll dice/i)).toBeEnabled();
  await expect.poll(async () => (await currentSeat(host)).cash).toBe(1325);
  await expect(control(host,'#turn-coach')).toBeHidden();
  if (values['hud-flight']) {
    const flight = control(host,'#open-flight-desk');
    await expect(flight).toBeEnabled();
    await expect(flight).toBeVisible();
    await capture(host,'11-authoritative-flight-action');
    await flight.click();
    await expect(control(host,'#flight-modal')).toBeVisible();
    await expect(control(host,'#flight-go')).toBeEnabled();
    await capture(host,'12-flight-desk');
    await host.keyboard.press('Escape');
    await expect(control(host,'#flight-modal')).toBeHidden();
    await expect(flight).toBeFocused();
  }
  if (values['snapshot-surfaces']) {
    for (const [page,mode] of [[host,'react'],[guest,'legacy']]) {
      await control(page,'#log-toggle-btn').click();
      await expect(control(page,'#log-drawer')).toHaveClass(/is-open/);
      await expect(control(page,'#drawer-body')).toContainText(/MORGAN paid .25 rent to ALEX/i);
      await capture(page,`13-${mode}-event-log`);
      await control(page,'#drawer-close').click();
      await expect(control(page,'#log-drawer')).not.toHaveClass(/is-open/);
    }

    // Three doubles put the host in jail through the normal server rule.
    // The first two landings are ordinary properties with an explicit purchase.
    for (const [index,destination] of [9,13].entries()) {
      await expect(roll(host,/roll dice/i)).toBeEnabled();
      await roll(host,/roll dice/i).click();
      await expect(buy).toBeVisible({timeout:15_000});
      await expect.poll(() => presentationBusy(host), {timeout:15_000}).toBe(false);
      await expect.poll(async () => (await currentSeat(host)).position).toBe(destination);
      await expect(buy).toBeEnabled();
      await buy.click();
      await expect.poll(async () => (await currentSeat(host)).cash).toBe(index === 0 ? 1205 : 1065);
    }
    await expect(roll(host,/roll dice/i)).toBeEnabled();
    await roll(host,/roll dice/i).click();
    await expect(roll(guest,/roll dice/i)).toBeEnabled({timeout:15_000});
    await expect.poll(async () => (await currentSeat(host)).position).toBe(10);
    await roll(guest,/roll dice/i).click();
    await expect(roll(guest,/end turn/i)).toBeEnabled({timeout:15_000});
    await roll(guest,/end turn/i).click();
    const fine = control(host,'#pay-jail-fine');
    await expect(fine).toBeVisible();
    await expect(fine).toBeEnabled();
    await expect(control(host,'#use-jail-free')).toBeHidden();
    await capture(host,'14-react-jail-fine');
    await fine.click();
    await expect(fine).toBeHidden();
    await expect(control(host,'#hud-cash')).toHaveText('$1,015');
    await expect(roll(host,/roll dice/i)).toBeEnabled();
    await capture(host,'15-react-jail-settled');

    const retire = control(host,'#game-retire-btn');
    const confirm = control(host,'#bank-retire-confirm');
    await retire.click();
    await expect(control(host,'#bankruptcy-card-title')).toContainText('Leave the table');
    await expect(control(host,'#bank-retire-cancel')).toBeFocused();
    await capture(host,'16-react-retire-confirmation');
    await confirm.click();
    await expect(confirm).toHaveText('Confirm Retire');
    await expect(control(host,'#bank-retire-cancel')).toBeFocused();
    await capture(host,'17-react-retire-armed');
    await confirm.click();
    for (const [page,mode] of [[host,'react'],[guest,'legacy']]) {
      await expect(control(page,'#gameover-modal')).toBeVisible({timeout:15_000});
      await expect(control(page,'#gameover-card-title')).not.toBeEmpty();
      await expect(control(page,'#gameover-card')).toContainText('MORGAN');
      await capture(page,`18-${mode}-round-result`);
    }
  }
  if (values['socket-effects']) {
    const chat = 'Ready for the next turn.';
    for (const page of [host,guest]) {
      const toggle = control(page,'#chat-toggle');
      if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();
      await expect(control(page,'#chat-input')).toBeEnabled();
    }
    await control(guest,'#chat-input').fill(chat);
    await control(guest,'#chat-send').click();
    for (const [page,name] of [[host,'20-react-chat-received'],[guest,'20-legacy-chat-sent']]) {
      await expect(control(page,'#chat-body').getByText(chat,{exact:true})).toHaveCount(1);
      await expect(control(page,'#chat-body')).toContainText('MORGAN');
      await capture(page,name);
    }
    await roll(host,/roll dice/i).click();
    const card = control(host,'#card-modal');
    await expect(card).toBeVisible({timeout:15_000});
    await expect(card).toContainText(/bank dividend/i);
    await expect(control(host,'#hud-cash')).toHaveText('$1,375');
    await capture(host,'21-react-card-reveal');
    await control(host,'#card-reveal-ok').click();
    await expect(card).toBeHidden();
    await expect(roll(host,/roll dice/i)).toBeEnabled();
    await capture(host,'22-react-card-dismissed');
  }
  assert.deepEqual(errors,[]);
  const report = { viewport, checkout, parlor:values.parlor, tileCount, captures, rolls:[[2,3],[2,3]], finalCash:{ host:1325, guest:1475 },
    snapshotSurfaces:values['snapshot-surfaces'], socketEffects:values['socket-effects'], reducedMotion:values['reduced-motion'], animatedIntermediatePositionObserved:Boolean(intermediate), windowErrors:errors };
  await writeFile(resolve(output,'coverage.json'), JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report));
} finally {
  await browser?.close();
  await server.close();
}

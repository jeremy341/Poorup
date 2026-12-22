#!/usr/bin/env node
// Open inspectors through the real board, then buy a landed airport and view
// its actual fee as the other seat. Only the dice sequence is fixed locally.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium, expect as baseExpect } from '@playwright/test';
import { serverFixture } from './fixture.mjs';

const expect=baseExpect.configure({ timeout:15_000 });
const baseline=process.env.POORUP_TILE_POPUP_BASELINE;
const output=process.env.POORUP_TILE_POPUP_EVIDENCE;
const widths=process.env.POORUP_TILE_POPUP_WIDTH ? [Number(process.env.POORUP_TILE_POPUP_WIDTH)] : [1920,2560];
const modes=(process.env.POORUP_TILE_POPUP_MODES || 'react,legacy').split(',');
assert(widths.every(width => width===1920 || width===2560));
assert(modes.every(mode => ['react','legacy'].includes(mode)));

async function run(browser,{ checkout,revision,width,mode }) {
  const height=width===1920 ? 1080 : 1440;
  const match=await serverFixture({ checkout,dice:[2,3],neutralMarket:true });
  const contexts=[];
  const actions=[];
  const errors=[];
  const captures=[];
  const directory=`${revision}/${mode}/${width}x${height}`;
  if (output) await mkdir(resolve(output,directory),{ recursive:true });
  let phase='entry';

  async function seat(alias) {
    const ctx=await browser.newContext({ viewport:{ width,height },locale:'en-US',timezoneId:'UTC',reducedMotion:'reduce',serviceWorkers:'block' });
    contexts.push(ctx);
    await ctx.route('**/*',route => new URL(route.request().url()).origin===match.url ? route.continue() : route.abort());
    const page=await ctx.newPage();
    await page.clock.setFixedTime(new Date('2026-12-03T02:25:00Z'));
    page.on('pageerror',err=>errors.push({ alias,message:err.message }));
    page.on('websocket',ws=>ws.on('framesent',({payload})=>{
      if (typeof payload!=='string' || !/^42\d*\["(?:start-game|roll-dice|purchase-property|decline-property|manage-property|set-airport-fees|send-chat|auction-bid)"/.test(payload)) return;
      const [event,data]=JSON.parse(payload.slice(payload.indexOf('[')));
      actions.push({ alias,event,tileIndex:data?.tileIndex ?? null,departureFee:data?.departure ?? null });
    }));
    await page.goto(`${match.url}/?client=${mode}`);
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client',mode);
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    await page.locator('#home-alias').fill(alias);
    return {ctx,page};
  }
  async function createRoom(hostAlias,guestAlias,code,options) {
    const host=await seat(hostAlias);
    await host.page.locator('#open-create-btn').click();
    await host.page.locator('[data-vis=private]').click();
    await host.page.locator('#room-create-code').fill(code);
    await expect(host.page.locator('#room-create-code-status')).toHaveText('READY');
    await host.page.locator('#room-create-btn').click();
    await host.page.locator('#setup-start-btn').click();
    for (const [name,value] of [['auction',options.auction],['flights',options.flights]]) {
      const field=host.page.locator(`[data-setting="${name}"]`);
      if ((await field.getAttribute('aria-pressed'))!==String(value)) await field.click();
      await expect(field).toHaveAttribute('aria-pressed',String(value));
    }
    if (options.metro) {
      const variant=host.page.locator('select[data-setting="boardVariant"]');
      await variant.selectOption('metro-52');
      await expect(variant).toHaveValue('metro-52');
    }
    const guest=await seat(guestAlias);
    await guest.page.locator('#join-code-btn').click();
    await guest.page.locator('#room-join').fill(code);
    await guest.page.locator('#join-nickname').fill(guestAlias);
    await guest.page.locator('#join-room-submit').click();
    await guest.page.locator('#setup-grid [data-app="1"]').click();
    await guest.page.locator('#setup-start-btn').click();
    await expect(host.page.locator('#player-list')).toContainText(guestAlias);
    await guest.page.locator('#lobby-ready-btn').click();
    await host.page.locator('#lobby-start-btn').click();
    const tileCount=options.metro ? 52 : 40;
    await Promise.all([host,guest].map(({page})=>expect(page.locator('#board-grid [data-tile]')).toHaveCount(tileCount)));
    await expect(host.page.locator('#roll-btn')).toBeEnabled();
    await expect(guest.page.locator('#roll-btn')).toBeDisabled();
    return { host:host.page,guest:guest.page,close:()=>Promise.all([host.ctx.close(),guest.ctx.close()]) };
  }
  const tile=(page,index)=>page.locator(`#board-grid .tile[data-tile="${index}"]`);
  const popup=page=>page.locator('#popup');
  const card=page=>page.locator('#popup-card');
  const closer=page=>page.locator('#pop-close');
  const buy=page=>page.locator('#pop-buy');
  const title=page=>page.locator('#popup-card-title');
  async function inspect(page,index,label,activation='click') {
    const trigger=tile(page,index);
    if (activation==='click') await trigger.click();
    else await trigger.press(activation);
    await expect(popup(page)).toBeVisible();
    await expect(popup(page)).toHaveAttribute('aria-hidden','false');
    await expect(title(page)).toHaveText(label);
    await expect(closer(page)).toBeFocused();
    await expect(trigger).toHaveClass(/is-highlight/);
    assert.equal(await page.locator('#deed-modal').isVisible(),false);
  }
  async function close(page,index,method='Escape') {
    if (method==='click') await closer(page).click();
    else if (method==='scrim') await page.locator('#popup-scrim').click({ position:{x:12,y:height/2} });
    else await page.keyboard.press('Escape');
    await expect(popup(page)).toBeHidden();
    await expect(tile(page,index)).not.toHaveClass(/is-highlight/);
    await expect(tile(page,index)).toBeFocused();
  }
  async function capture(page,label) {
    if (!output) return;
    await page.bringToFront();
    await page.mouse.move(0,0);
    const semantic=await card(page).evaluate(async el=>{
      await document.fonts.ready;
      await Promise.all([...el.querySelectorAll('img')].map(img=>img.decode()));
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      const r=el.getBoundingClientRect();
      return { bounds:[r.x,r.y,r.width,r.height],markup:el.innerHTML,text:el.innerText,focus:document.activeElement?.id,
        buyDisabled:el.querySelector('#pop-buy')?.disabled ?? null, highlight:document.querySelector('.tile.is-highlight')?.dataset.tile };
    });
    const bytes=await page.screenshot({ animations:'disabled',caret:'hide' });
    const file=`${directory}/${label}.png`;
    await writeFile(resolve(output,file),bytes);
    captures.push({label,viewport:`${width}x${height}`,width,height,file,semantic,sha256:createHash('sha256').update(bytes).digest('hex')});
  }
  const readTable=page=>page.evaluate(async()=>{
    const {state}=await import('/clientState.js');
    const airport=state.serverTiles.find(t=>t.index===5);
    const cash=Object.fromEntries(state.players.map(p=>[p.name,p.cash]));
    return {cash,position:state.players.find(p=>p.name==='ALEX')?.pos,
      owner:state.players.find(p=>p.id===state.owners[5])?.name,departure:airport?.departureFee,pending:state.pendingBuyTile};
  });

  try {
    phase='open the real Standard game and inspect special/read-only tiles normally';
    const normal=await createRoom('ALEX','MORGAN','POPQA1',{auction:false,flights:true,metro:false});
    const {host,guest}=normal;
    await expect(tile(host,0)).toHaveAttribute('aria-disabled','true');
    await tile(host,0).press('Enter');
    await expect(popup(host)).toBeHidden();
    assert.deepEqual((await readTable(host)).cash,{ ALEX:1500,MORGAN:1500 });
    await tile(host,0).press('ArrowRight');
    await expect(tile(host,1)).toBeFocused();
    await inspect(guest,6,'ACCRA','Enter');
    await expect(buy(guest)).toHaveText('NOT YOUR TURN');
    await expect(buy(guest)).toBeDisabled();
    await expect(card(guest)).toContainText('UNOWNED');
    await capture(guest,'inspection-vacant-property-off-turn');
    await close(guest,6);
    await inspect(host,4,'EARNINGS TAX');
    await expect(card(host)).toContainText('PAY $200');
    await expect(card(host)).toContainText('Pay $200 into the vacation pool.');
    await expect(card(host).locator('.pop-row')).toHaveCount(1);
    await capture(host,'inspection-earnings-tax');
    await close(host,4,'click');
    await inspect(host,7,'SURPRISE?','Enter');
    await expect(card(host).locator('.board-icon-surprise')).toHaveAttribute('src','/assets/board-icons/surprise.svg');
    await expect(card(host)).toContainText('Draw a Chance card and resolve it immediately.');
    await expect(buy(host)).toHaveCount(0);
    await capture(host,'inspection-surprise-tile');
    await close(host,7,'scrim');
    await inspect(host,2,'TREASURE','Space');
    await expect(card(host).locator('.board-icon-chest')).toHaveAttribute('src','/assets/board-icons/treasure-chest.svg');
    await expect(card(host)).toContainText('Draw a Chest card and resolve it immediately.');
    await capture(host,'inspection-treasure-tile');
    await close(host,2);
    await inspect(host,28,'WATER COMPANY');
    await expect(card(host)).toContainText('4×');
    await expect(card(host)).toContainText('10×');
    await expect(card(host)).toContainText('RENT RULE');
    await expect(buy(host)).toHaveText('WAIT FOR LANDING');
    await expect(buy(host)).toBeDisabled();
    await capture(host,'inspection-vacant-water-utility');
    await close(host,28);
    assert.deepEqual(actions,[{alias:'ALEX',event:'start-game',tileIndex:null,departureFee:null}]);
    assert.deepEqual((await readTable(guest)).cash,{ ALEX:1500,MORGAN:1500 });

    phase='land on and buy the airport through the actual inspector button';
    await host.locator('#roll-btn').filter({ hasText:/roll dice/i }).click();
    await expect(host.locator('#hud-choice-buy')).toBeVisible();
    await expect.poll(()=>host.evaluate(async()=>{
      const {state}=await import('/clientState.js');
      return { busy:state.busy,presentation:state.presentationBusy,pending:state.pendingBuyTile };
    })).toEqual({ busy:false,presentation:false,pending:5 });
    await inspect(host,5,'ACC AIRPORT');
    await expect(buy(host)).toHaveText('BUY DEED');
    await expect(buy(host)).toBeEnabled();
    await expect(card(host)).toContainText('FLIGHT FEES');
    await expect(card(host).locator('img.airport-mark-popup')).toHaveAttribute('src','/assets/airport-plane.svg');
    await capture(host,'inspection-buy-enabled-after-landing');
    await buy(host).click();
    await expect(popup(host)).toBeHidden();
    await expect.poll(()=>readTable(guest)).toMatchObject({ cash:{ALEX:1300,MORGAN:1500},position:5,owner:'ALEX' });
    await expect.poll(()=>readTable(host)).toMatchObject({ pending:null,owner:'ALEX' });
    assert.equal(actions.filter(item=>item.event==='purchase-property').length,1);

    phase='owned tile opens untouched management and rival sees only the real fee readout';
    await tile(host,5).press('Enter');
    const deed=host.locator('#deed-modal');
    await expect(deed).toBeVisible();
    await expect(popup(host)).toBeHidden();
    await expect(host.locator('#deed-detail-close')).toBeFocused();
    await host.locator('.deed-detail-airport-details summary').click();
    const departure=host.getByRole('group',{name:'DEPARTURE fee'});
    await expect(departure.locator('output')).toHaveText('$100');
    await departure.getByRole('button',{name:'Raise departure fee'}).click();
    await expect.poll(()=>readTable(guest)).toMatchObject({departure:110});
    await expect(departure.locator('output')).toBeVisible();
    await expect(departure.locator('output')).toHaveText('$110');
    await departure.getByRole('button',{name:'Raise departure fee'}).click();
    await expect.poll(()=>readTable(guest)).toMatchObject({departure:120});
    await expect(departure.locator('output')).toBeVisible();
    await expect(departure.locator('output')).toHaveText('$120');
    await host.keyboard.press('Escape');
    await expect(deed).toBeHidden();
    await expect(tile(host,5)).toBeFocused();
    await inspect(guest,5,'ACC AIRPORT','Enter');
    await expect(card(guest)).toContainText('ALEX');
    await expect(card(guest)).toContainText('DEPARTURE $120 · ARRIVAL $100');
    await expect(card(guest).locator('[data-airport-fee],#pop-manage,#pop-buy')).toHaveCount(0);
    await capture(guest,'inspection-rival-airport-read-only-fees');
    await close(guest,5);
    const board=await readTable(guest);
    assert.deepEqual(board.cash,{ ALEX:1300,MORGAN:1500 });
    await normal.close();

    phase='real Metro game with auctions on, untouched inspection hint';
    const metro=await createRoom('NOVA','JUNO','POPQA2',{auction:true,flights:false,metro:true});
    const lagos=await metro.guest.evaluate(async()=>{
      const {TILES}=await import('/clientBoardData.js');
      return TILES.find(t=>t.name==='LAGOS')?.i;
    });
    assert.ok(Number.isInteger(lagos));
    await inspect(metro.guest,lagos,'LAGOS','Enter');
    await expect(card(metro.guest)).toContainText('AUCTION RULES ON - BUY WHEN YOU LAND HERE');
    await expect(buy(metro.guest)).toHaveCount(0);
    await expect(card(metro.guest)).toContainText('RENT SCHEDULE');
    await capture(metro.guest,'inspection-metro-property-auction-hint');
    await close(metro.guest,lagos);
    assert.deepEqual(errors,[]);
    assert.deepEqual(actions,[
      { alias:'ALEX',event:'start-game',tileIndex:null,departureFee:null },
      { alias:'ALEX',event:'roll-dice',tileIndex:null,departureFee:null },
      { alias:'ALEX',event:'purchase-property',tileIndex:5,departureFee:null },
      { alias:'ALEX',event:'set-airport-fees',tileIndex:5,departureFee:110 },
      { alias:'ALEX',event:'set-airport-fees',tileIndex:5,departureFee:120 },
      { alias:'NOVA',event:'start-game',tileIndex:null,departureFee:null },
    ]);
    return { captures,proof:{actions,board,deedDirect:true,cornerInert:true,closedVia:['Escape','button','scrim'],normalTiles:40,metroTiles:52,
      noSpecialTileApplied:true,inspectorPurchaseCount:1,rivalFeeReadOnly:true,auctionHintNoBuy:true} };
  } catch (error) {
    console.error(width,mode,revision,phase,'actions:',actions,'page errors:',errors);
    throw error;
  } finally {
    await Promise.all(contexts.map(ctx=>ctx.close()));
    await match.close();
  }
}

const browser=await chromium.launch({ executablePath:process.env.POORUP_QA_BROWSER || undefined,headless:true,
  args:['--no-sandbox','--disable-dev-shm-usage'] });
try {
  for (const width of widths) {
    const runs=[];
    for (const mode of modes) {
      const after=await run(browser,{revision:'after',width,mode});
      const before=baseline ? await run(browser,{checkout:baseline,revision:'before',width,mode}) : null;
      const variants=[];
      if (before) {
        assert.deepEqual(after.proof,before.proof);
        assert.equal(after.captures.length,before.captures.length);
        for (const [i,a] of after.captures.entries()) {
          const b=before.captures[i];
          assert.equal(a.label,b.label);
          assert.deepEqual(a.semantic,b.semantic);
          if (a.sha256!==b.sha256) variants.push(a.label);
        }
      }
      runs.push({width,mode,before,after,variants});
      console.log(width,mode,'live board inspection, purchase, and rival fees passed;',after.captures.length,'pairs; PNG differences:',variants.join(',') || 'none');
    }
    if (output) await writeFile(resolve(output,`tile-popup-${width}.json`),JSON.stringify(runs,null,2)+'\n');
  }
} finally { await browser.close(); }

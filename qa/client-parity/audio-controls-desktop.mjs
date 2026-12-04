#!/usr/bin/env node
// Drive the existing public audio controls, actual local media and a real
// two-seat game. Observe the native oscillators without replacing their sound.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium, expect as baseExpect } from '@playwright/test';
import { serverFixture } from './fixture.mjs';

const expect=baseExpect.configure({timeout:18_000});
const baseline=process.env.POORUP_AUDIO_BASELINE;
const output=process.env.POORUP_AUDIO_EVIDENCE;
const widths=process.env.POORUP_AUDIO_WIDTH ? [Number(process.env.POORUP_AUDIO_WIDTH)] : [1920,2560];
const modes=(process.env.POORUP_AUDIO_MODES || 'react,legacy').split(',');
const views=['home','profile','rankings','social','rules','about','game'];
const optionTitles={sound:'Sound effects',music:'Parlor music'};
const buttonId=(view,kind)=>`${view==='home' ? '' : view+'-'}${kind}-toggle-btn`;
const button=(page,view,kind)=>page.locator(`#${buttonId(view,kind)}`);
assert(widths.every(width=>width===1920 || width===2560));
assert(modes.every(mode=>['react','legacy'].includes(mode)));

function observeNativeAudio() {
  const proof=window.__poorupQaAudioProof={contexts:[],tones:[],clicks:{sound:0,music:0}};
  document.addEventListener('click',event=>{
    const id=event.target.closest('button')?.id;
    if (id==='sound-toggle-btn') proof.clicks.sound++;
    if (id==='music-toggle-btn') proof.clicks.music++;
  },true);
  const Original=window.AudioContext;
  if (!Original) return;
  window.AudioContext=new Proxy(Original,{construct(target,args,newTarget) {
    const ctx=Reflect.construct(target,args,newTarget);
    const entry={ctx,resumes:0,id:proof.contexts.length+1};
    proof.contexts.push(entry);
    const resume=ctx.resume.bind(ctx);
    ctx.resume=(...args)=>{entry.resumes++;return resume(...args);};
    const createOscillator=ctx.createOscillator.bind(ctx);
    ctx.createOscillator=(...args)=>{
      const voice=createOscillator(...args);
      let from;
      const start=voice.start.bind(voice);
      const stop=voice.stop.bind(voice);
      voice.start=(when,...rest)=>{from=when;return start(when,...rest);};
      voice.stop=(when,...rest)=>{
        const result=stop(when,...rest);
        proof.tones.push({context:entry.id,freq:voice.frequency.value,type:voice.type,ms:Math.round((when-from)*1000)});
        return result;
      };
      return voice;
    };
    return ctx;
  }});
}
const trace=page=>page.evaluate(()=>{
  const data=window.__poorupQaAudioProof;
  return {clicks:data.clicks,tones:data.tones,contexts:data.contexts.map(({ctx,id,resumes})=>({id,state:ctx.state,resumes}))};
});
const saved=page=>page.evaluate(()=>Object.fromEntries(['sound','music'].map(kind=>[kind,localStorage.getItem(`poorup.${kind}.enabled.v1`)])));
const media=page=>page.evaluate(()=>{
  const s=window.__poorupThemeMusicController.snapshot();
  const elements=[...document.querySelectorAll('audio[data-music-audio]')];
  const active=elements.find(el=>!el.paused);
  return {playing:s.playing,track:s.currentTrackId,active:elements.filter(el=>!el.paused).length,
    actualSource:active ? new URL(active.currentSrc).pathname : null,
    elapsed:(active?.currentTime ?? 0)>.08, decoded:(active?.readyState ?? 0)>=2};
});
async function soundtrack(page,on) {
  if (on) await expect.poll(()=>media(page)).toEqual({playing:true,track:'pondering-the-cosmos',active:1,
    actualSource:'/assets/audio/pondering-the-cosmos.mp3',elapsed:true,decoded:true});
  else await expect.poll(()=>media(page)).toMatchObject({playing:false,active:0,actualSource:null});
}
async function allButtons(page,sound,music) {
  const expected={sound,music};
  const ids=views.flatMap(view=>Object.keys(expected).map(kind=>({id:buttonId(view,kind),kind})));
  const copy=await page.evaluate(ids=>ids.map(({id,kind})=>{
    const el=document.getElementById(id);
    return {id,kind,name:el?.getAttribute('aria-label'),pressed:el?.getAttribute('aria-pressed'),src:el?.querySelector('img')?.getAttribute('src')};
  }),ids);
  assert.deepEqual(copy,ids.map(({id,kind})=>({id,kind,name:optionTitles[kind],pressed:String(expected[kind]),
    src:`/assets/${kind}-${expected[kind] ? 'on' : 'off'}.svg`})));
}

async function run(browser,{checkout,revision,width,mode}) {
  const height=width===1920 ? 1080 : 1440;
  const live=await serverFixture({checkout,dice:[2,3],neutralMarket:true});
  const contexts=[];
  const errors=[];
  const actions=[];
  const captures=[];
  const directory=`${revision}/${mode}/${width}x${height}`;
  if (output) await mkdir(resolve(output,directory),{recursive:true});
  let phase='open the actual public audio controls';

  async function seat(alias) {
    const context=await browser.newContext({viewport:{width,height},locale:'en-US',timezoneId:'UTC',reducedMotion:'reduce',serviceWorkers:'block'});
    contexts.push(context);
    await context.route('**/*',route=>new URL(route.request().url()).origin===live.url ? route.continue() : route.abort());
    const page=await context.newPage();
    await page.addInitScript(observeNativeAudio);
    await page.clock.setFixedTime(new Date('2026-12-03T02:25:00Z'));
    page.on('pageerror',err=>errors.push({alias,message:err.message}));
    page.on('websocket',ws=>ws.on('framesent',({payload})=>{
      if (typeof payload!=='string' || !/^42\d*\["(?:start-game|roll-dice|purchase-property|end-turn|leave-room|send-chat)"/.test(payload)) return;
      const [event,data]=JSON.parse(payload.slice(payload.indexOf('[')));
      actions.push({alias,event,tile:data?.tileIndex ?? null});
    }));
    await page.goto(`${live.url}/?client=${mode}`);
    await expect(page.locator('html')).toHaveAttribute('data-poorup-client',mode);
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    await page.locator('#home-alias').fill(alias);
    return page;
  }
  async function flip(page,view,kind,on,method='click') {
    const before=await trace(page);
    const target=button(page,view,kind);
    await expect(target).toHaveAccessibleName(optionTitles[kind]);
    await expect(target).toHaveAttribute('aria-pressed',String(!on));
    if (method==='click') await target.click();
    else await target.press(method);
    await expect(target).toHaveAttribute('aria-pressed',String(on));
    await expect.poll(async()=> (await saved(page))[kind]).toBe(on ? '1' : '0');
    const after=await trace(page);
    assert.equal(after.clicks[kind],before.clicks[kind]+1,`${view} ${kind} delegates to exactly one primary click`);
    assert.equal(after.clicks[kind==='sound'?'music':'sound'],before.clicks[kind==='sound'?'music':'sound']);
    assert.deepEqual(after.tones.slice(before.tones.length),kind==='sound' && on ? [
      {context:1,freq:520,type:'square',ms:80},{context:1,freq:780,type:'square',ms:100},
    ] : [],`${view} ${kind} ${on ? 'on' : 'off'} makes only the expected cue`);
  }
  async function nav(page,from,to) {
    const attr=['home','profile'].includes(to) ? 'data-home-tab' : 'data-top-surface';
    const alias=to==='home' ? 'play' : to;
    await page.locator(`#view-${from} header [${attr}="${alias}"]`).click();
    await expect(page.locator(`#view-${to}`)).toBeVisible();
  }
  async function capture(page,view,label) {
    if (!output) return;
    await page.bringToFront();
    await page.mouse.move(0,0);
    const semantic=await page.evaluate(({sound,music})=>{
      const nodes=[document.getElementById(sound),document.getElementById(music)];
      const measure=async(el)=>{
        const icon=el.querySelector('img');
        await icon.decode();
        const r=el.getBoundingClientRect();
        return {id:el.id,rect:[r.x,r.y,r.width,r.height],src:icon.getAttribute('src'),
          pressed:el.getAttribute('aria-pressed'),label:el.getAttribute('aria-label')};
      };
      return document.fonts.ready.then(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
        .then(async()=>({ controls:await Promise.all(nodes.map(measure)),focus:document.activeElement?.id,
          theme:document.body.dataset.themeId }));
    },{sound:buttonId(view,'sound'),music:buttonId(view,'music')});
    const bytes=await page.screenshot({animations:'disabled',caret:'hide'});
    const file=`${directory}/${label}.png`;
    await writeFile(resolve(output,file),bytes);
    captures.push({label,viewport:`${width}x${height}`,width,height,file,semantic,sha256:createHash('sha256').update(bytes).digest('hex')});
  }

  try {
    const host=await seat('ALEX');
    const guest=await seat('MORGAN');
    await allButtons(host,false,false);
    assert.deepEqual(await saved(host),{sound:null,music:null});
    assert.deepEqual((await trace(host)).contexts,[]);
    await flip(host,'home','sound',true,'Enter');
    await expect.poll(async()=> (await trace(host)).contexts[0]?.state).toBe('running');
    const resumes=(await trace(host)).contexts[0].resumes;
    await host.evaluate(()=>window.__poorupQaAudioProof.contexts[0].ctx.suspend());
    await expect.poll(async()=> (await trace(host)).contexts[0]?.state).toBe('suspended');
    await host.keyboard.press('Tab');
    await expect.poll(async()=> (await trace(host)).contexts[0]?.state).toBe('running');
    const resumed=await trace(host);
    assert.equal(resumed.contexts.length,1);
    assert.equal(resumed.contexts[0].resumes,resumes+1);
    assert.equal(resumed.tones.length,2,'gesture resumes without replaying the toggle cue');
    await flip(host,'home','music',true);
    await soundtrack(host,true);

    phase='Profile keyboard proxies keep effects on while the native soundtrack stops';
    await nav(host,'home','profile');
    await flip(host,'profile','music',false,'Space');
    await soundtrack(host,false);
    await flip(host,'profile','sound',false);
    await flip(host,'profile','sound',true,'Space');
    await allButtons(host,true,false);
    await capture(host,'profile','01-profile-effects-on-music-muted');
    await flip(host,'profile','music',true);
    await soundtrack(host,true);

    phase='Rankings toggles music without changing effects';
    await nav(host,'profile','rankings');
    await flip(host,'rankings','sound',false,'Enter');
    await flip(host,'rankings','music',false);
    await soundtrack(host,false);
    await flip(host,'rankings','music',true,'Enter');
    await soundtrack(host,true);
    await allButtons(host,false,true);
    await capture(host,'rankings','02-rankings-music-playing-effects-muted');

    phase='Social and Rules toggle both kinds independently';
    await nav(host,'rankings','social');
    await flip(host,'social','sound',true);
    await flip(host,'social','music',false,'Space');
    await soundtrack(host,false);
    await allButtons(host,true,false);
    await capture(host,'social','03-social-effect-toggle-with-soundtrack-muted');
    await nav(host,'social','rules');
    await flip(host,'rules','sound',false,'Enter');
    await flip(host,'rules','sound',true,'Enter');
    await flip(host,'rules','music',true,'Enter');
    await soundtrack(host,true);
    await allButtons(host,true,true);
    await capture(host,'rules','04-rules-sound-and-music-both-on');

    phase='About uses the same primary handlers and same context';
    await host.locator('#rules-menu-btn').click();
    await host.locator('#rules-menu a[data-about-link]').click();
    await expect(host.locator('#view-about')).toBeVisible();
    await expect(host).toHaveURL(/\/about$/);
    await flip(host,'about','sound',false,'Enter');
    await flip(host,'about','music',false);
    await soundtrack(host,false);
    await allButtons(host,false,false);
    await host.goBack();
    await expect(host.locator('#view-rules')).toBeVisible();
    await nav(host,'rules','home');
    assert.equal((await trace(host)).contexts.length,1);

    phase='ordinary local match with independent sound preferences and a real roll';
    await host.locator('#open-create-btn').click();
    await host.locator('[data-vis=private]').click();
    await host.locator('#room-create-code').fill('AUDIO1');
    await expect(host.locator('#room-create-code-status')).toHaveText('READY');
    await host.locator('#room-create-btn').click();
    await host.locator('#setup-start-btn').click();
    const auction=host.locator('[data-setting=auction]');
    if ((await auction.getAttribute('aria-pressed'))!=='false') await auction.click();
    await guest.locator('#open-join-btn').click();
    await guest.locator('#room-join').fill('AUDIO1');
    await guest.locator('#join-nickname').fill('MORGAN');
    await guest.locator('#join-room-submit').click();
    await guest.locator('#setup-grid [data-app="1"]').click();
    await guest.locator('#setup-start-btn').click();
    await expect(host.locator('#player-list')).toContainText('MORGAN');
    await host.locator('#lobby-start-btn').click();
    const roll=host.locator('#roll-btn');
    await expect(roll).toHaveText(/roll dice/i);
    await expect(roll).toBeEnabled();
    await flip(host,'game','sound',true,'Enter');
    await allButtons(host,true,false);
    await allButtons(guest,false,false);
    const preRoll=await trace(host);
    await roll.click();
    await expect(host.locator('#hud-choice-buy')).toBeVisible();
    await expect.poll(()=>host.evaluate(async()=>{
      const {state}=await import('/clientState.js');
      return {pending:state.pendingBuyTile,busy:state.busy,presentation:state.presentationBusy};
    })).toEqual({pending:5,busy:false,presentation:false});
    const rolled=(await trace(host)).tones.slice(preRoll.tones.length);
    assert.deepEqual(rolled.slice(0,4).map(n=>n.freq),[300,240,330,260]);
    assert.equal(rolled.filter(n=>n.freq===110 && n.ms===90).length,1);
    assert.ok(rolled.every(n=>n.context===1 && n.type==='square'));
    await button(host,'game','sound').focus();
    await capture(host,'game','05-table-effects-on-after-a-real-roll');

    phase='mute while playing, then verify the preference in the same round after reload';
    await flip(host,'game','sound',false,'Space');
    await flip(host,'game','music',true);
    await soundtrack(host,true);
    await flip(host,'game','music',false,'Enter');
    await soundtrack(host,false);
    await allButtons(host,false,false);
    const beforeBuy=await trace(host);
    await host.locator('#hud-choice-buy').click();
    await expect.poll(()=>guest.evaluate(async()=>{
      const {state}=await import('/clientState.js');
      return state.players.find(seat=>seat.name==='ALEX')?.cash;
    })).toBe(1300);
    assert.deepEqual((await trace(host)).tones,beforeBuy.tones,'no spend cue with FX muted');
    assert.deepEqual((await trace(guest)).contexts,[],'other seat never starts audio');
    const beforeReload=await saved(host);
    assert.deepEqual(beforeReload,{sound:'0',music:'0'});
    await host.reload({waitUntil:'domcontentloaded'});
    await expect(host.locator('html')).toHaveAttribute('data-poorup-client',mode);
    await expect(host.locator('#view-game')).toBeVisible();
    await expect(roll).toHaveText(/end turn/i);
    assert.deepEqual(await saved(host),beforeReload);
    await allButtons(host,false,false);
    await soundtrack(host,false);
    assert.deepEqual((await trace(host)).contexts,[],'muted reload does not precreate a WebAudio context');
    assert.deepEqual(actions,[{alias:'ALEX',event:'start-game',tile:null},
      {alias:'ALEX',event:'roll-dice',tile:null},{alias:'ALEX',event:'purchase-property',tile:5}]);
    assert.deepEqual(errors,[]);
    return {captures,proof:{views,rolled,actions,saved:beforeReload,contextCount:beforeBuy.contexts.length,
      primaryClicks:beforeBuy.clicks,realMediaDecoded:true,guestSilent:true,muteSurvivedReload:true,nativeResumeReusedContext:true}};
  } catch (error) {
    console.error(width,mode,revision,phase,'actions:',actions,'page errors:',errors);
    throw error;
  } finally {
    await Promise.all(contexts.map(context=>context.close()));
    await live.close();
  }
}

const browser=await chromium.launch({executablePath:process.env.POORUP_QA_BROWSER || undefined,headless:true,
  args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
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
      console.log(width,mode,'seven real desktop audio entry points, native context and tones, actual media and saved mute passed;',
        after.captures.length,'pairs; PNG differences:',variants.join(',') || 'none');
    }
    if (output) await writeFile(resolve(output,`audio-controls-${width}.json`),JSON.stringify(runs,null,2)+'\n');
  }
} finally { await browser.close(); }

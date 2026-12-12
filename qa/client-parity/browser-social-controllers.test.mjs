import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';

let query = () => null;
let frames = [];
globalThis.window = {matchMedia:()=>({matches:false})};
globalThis.document = {querySelector:selector=>query(selector),querySelectorAll:()=>[],getElementById:()=>null};
globalThis.localStorage = {getItem:()=>null};
globalThis.sessionStorage = {getItem:()=>null};
globalThis.requestAnimationFrame = callback => frames.push(callback);
const paths = [fileURLToPath(new URL('../../public', import.meta.url))];
if (process.env.POORUP_SOCIAL_TOAST_BASELINE) paths.push(resolve(process.env.POORUP_SOCIAL_TOAST_BASELINE,'public'));

async function open(dir) {
  const load = file => import(pathToFileURL(resolve(dir,file)).href);
  const {state} = await load('clientState.js');
  const controllers = await load('clientSocialControllers.js');
  const {configureSocialSurfaces} = await load('clientSocialRuntime.js');
  const calls = [];
  configureSocialSurfaces({
    showView:view=>calls.push({view}),
    emitServer(event,payload,ack) {
      calls.push({event,payload});
      if (event==='get-leaderboard-snapshot') ack({success:false,error:'Offline fixture'});
    },
  });
  query=()=>null;
  frames=[];
  return {state,controllers,calls};
}

test('Social and Rankings retain the visible-route gates, normalization and scoped read targets',async()=>{
  for (const dir of paths) {
    const {state,controllers,calls}=await open(dir);
    state.phase='home';
    state.account=null;
    assert.equal(controllers.openInGameSocialSurface('social'),false);
    assert.equal(controllers.openInGameSocialSurface('rankings'),false);
    assert.deepEqual(calls,[]);
    controllers.openSocialSurface('notifications');
    assert.equal(state.socialTab,'notifications');
    assert.deepEqual(calls.splice(0),[{view:'social'}],'guest navigation makes no private social read');
    state.leaderboard.page=7;
    controllers.openRankingsSurface('unrecognized','obsolete');
    assert.equal(state.leaderboard.page,0);
    assert.deepEqual(calls.splice(0),[{view:'rankings'},{event:'get-leaderboard-snapshot',payload:{scope:'all',metric:'wins'}}]);
    for (const phase of ['setup','lobby','playing']) {
      state.phase=phase;
      assert.equal(controllers.openInGameSocialSurface('rules'),false);
      assert.equal(controllers.openInGameSocialSurface('social'),true);
      assert.equal(controllers.openInGameSocialSurface('rankings'),true);
      assert.deepEqual(calls.splice(0),[{event:'get-leaderboard-snapshot',payload:{scope:'all',metric:'wins'}}]);
    }
  }
});

test('Rules normalizes a missing chapter, then restores heading focus after the same scroll',async()=>{
  for (const dir of paths) {
    const {state,controllers,calls}=await open(dir);
    let motion=false;
    globalThis.window.matchMedia=()=>({matches:motion});
    query=selector=>selector==='#rules-book-page-scroll' ? {scrollTo:options=>calls.push({scroll:options})}
      : selector==='#rules-book-page-heading' ? {focus:options=>calls.push({focus:options})} : null;
    for (const reduced of [false,true]) {
      motion=reduced;
      controllers.openRulesSurface('chapter-missing');
      assert.equal(state.rulesSection,'start-here');
      assert.deepEqual(calls.splice(0),[{view:'rules'}]);
      frames.shift()();
      assert.deepEqual(calls.splice(0),[{scroll:{top:0,behavior:reduced?'auto':'smooth'}},{focus:{preventScroll:true}}]);
    }
  }
});

test('a linked live seat reads by room ID; a direct profile reads by account ID; a guest performs no read',async()=>{
  for (const dir of paths) {
    const {state,controllers,calls}=await open(dir);
    const row={id:'local-seat',serverId:'wire-seat',name:'EMBER',accountLinked:true,roomPlayerId:'room-seat',accountId:'masked-account'};
    state.players=[row,{id:'guest',name:'GUEST'}];
    state.selectedPlayerHistory=[{value:'old'}];
    state.selectedPlayerHistoryScope='with-me';
    state.selectedPlayerView='history';
    state.selectedPlayerRelationship='accepted';
    controllers.openPlayerSurface('wire-seat');
    assert.notEqual(state.selectedPlayer,row);
    assert.deepEqual(state.selectedPlayer,row);
    assert.equal(state.selectedPlayerRelationship,'none');
    assert.equal(state.selectedPlayerView,'profile');
    assert.equal(state.selectedPlayerHistory,null);
    assert.equal(state.selectedPlayerHistoryScope,'all');
    assert.deepEqual(calls.splice(0),[{event:'get-public-player-card',payload:{roomPlayerId:'room-seat'}}]);
    controllers.openPlayerSurface('account-target');
    assert.deepEqual(calls.splice(0),[{event:'get-public-player-card',payload:{accountId:'account-target'}}]);
    controllers.openPlayerSurface('guest');
    assert.equal(state.selectedPlayer.name,'GUEST');
    assert.deepEqual(calls,[]);
  }
});

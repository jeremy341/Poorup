import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createTableSocketEffects } from '../../public/typed-client/gameplay/socketEffects.js';

function setup() {
  const regions = new Set(['is-hidden']);
  const label = {textContent:'',classList:{
    add(...values){ values.forEach(value=>regions.add(value)); },
    remove(...values){ values.forEach(value=>regions.delete(value)); },
  }};
  const delayed = [];
  const told = [];
  const alice = {name:'ALEX',textColor:'#111111',serverId:'seat-a'};
  const alex = {name:'ALEX',textColor:'#222222',serverId:'seat-b'};
  const state = {roomCode:'ROOM',players:[alice,alex],pendingBuyTile:null,botStatus:null};
  const host = {
    say: (text,sender)=>told.push(['chat',text,sender]),
    renderChat:()=>told.push(['chat-redraw']),
    renderAll:()=>told.push(['table-redraw']),
    addActivityNotice:text=>told.push(['activity',text]),
    openChoiceModal:offer=>told.push(['purchase',offer]),
    openCardReveal:(tile,event)=>told.push(['card',tile,event]),
  };
  const tiles = [{i:0,name:'GO',kind:'corner-go'},{i:1,name:'RIO',kind:'property',price:60},{i:2,name:'TREASURE',kind:'chest'}];
  const effects = createTableSocketEffects({
    state, document:()=>({querySelector:()=>label}), host:()=>host, tiles:()=>tiles, tileCount:()=>tiles.length,
    serverTileFor:index=>index === 1 ? {name:'RIO (server)',price:75} : undefined,
    afterPieceMovement:cb=>{delayed.push(cb);return Promise.resolve();},
  });
  return {effects,delayed,told,state,alice,alex,label,regions};
}

test('live purchase and card notices wait for the landing and keep their original scope', () => {
  const {effects,delayed,told,state} = setup();
  effects.onPurchaseOffer({tileIndex:1,name:'Label from offer',price:90,canAfford:true,canSeekSponsorship:false});
  assert.equal(state.pendingBuyTile,1); assert.equal(told.length,0);
  delayed.shift()();
  assert.deepEqual(told.shift(),['purchase',{i:1,kind:'property',name:'RIO (server)',price:75,canAfford:true,canSeekSponsorship:false}]);
  effects.onPurchaseOffer({tileIndex:1});
  state.pendingBuyTile=null;
  delayed.shift()();
  assert.equal(told.length,0,'withdrawn offers never reopen the prompt');
  effects.onCardReveal({tileIndex:2,text:'Treasure found.',action:'collect',cash:20});
  assert.equal(told.length,0); delayed.shift()();
  assert.deepEqual(told.shift(),['card',{i:2,kind:'chest',name:'TREASURE'},{text:'Treasure found.',action:'collect',cash:20}]);
  effects.onCardReveal({tileIndex:2,text:'Old room'});
  state.roomCode='NEW';
  delayed.shift()();
  assert.equal(told.length,0,'old room effects must not appear on the new table');
});

test('server seat id wins over the nickname; activity and bot status do not enter chat',()=>{
  const {effects,told,alex,state,label,regions} = setup();
  effects.onChatMessage({nickname:'ALEX',senderId:'seat-b',text:'Good luck'});
  effects.onSystemMessage({text:'The room is ready'});
  assert.deepEqual(told,[
    ['chat','Good luck',alex],['chat-redraw'],['activity','The room is ready'],['table-redraw'],
  ]);
  effects.onBotStatus({nickname:'PIP',state:'thinking',brain:'no-ai'});
  assert.equal(label.textContent,'PIP · COMPUTER THINKING · NO-AI');
  assert.equal(regions.has('is-thinking'),true);
  effects.onBotStatus({nickname:'PIP',effectiveBrain:'no-ai',actionId:'roll'});
  assert.equal(label.textContent,'PIP · NO-AI FALLBACK · ROLL');
  effects.clearBotStatus();
  assert.equal(label.textContent,'');
  assert.equal(regions.has('is-hidden'),true);
  assert.equal(state.botStatus,null);
  assert.equal(told.length,4,'diagnostic status must not become chat or game activity');
});

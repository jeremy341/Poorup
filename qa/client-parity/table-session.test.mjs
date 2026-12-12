import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createTableSession } from '../../public/typed-client/gameplay/tableSession.js';
import { createTableFeaturePorts } from '../../public/typed-client/gameplay/tableFeaturePorts.js';

const key = 'poorup.save.v1';
function harness() {
  const events = [], storage = new Map(), packets = [];
  const state = {
    phase:'lobby', roomCode:'WEST22', roomPlayerId:'seat22', hostId:'host22', roomVisibility:'private',
    serverTiles:[{ i:20 }], suppressRoomUpdates:true, gameOver:{ old:true }, previousTurnKey:'turn22',
    players:[{ id:'p1', pos:20 }], owners:{ 5:'p1' }, houses:{ 5:1 }, mortgaged:{ 5:true },
    pool:100, turnIndex:0, dice:[2,3], settings:{ trading:true }, log:['previous turn'], messages:[{ text:'Hi' }],
  };
  const host = {
    emitServer: (event, payload, receive) => packets.push({ event,payload,receive,mute:state.suppressRoomUpdates }),
    setConnectionStatus: (...args) => events.push(['connection', ...args]),
    showView:view => events.push(['show',view]), renderAll:()=>events.push('render'),
  };
  let storageAvailable = true;
  const session = createTableSession(state, {
    host:()=>host,
    storage() {
      if (!storageAvailable) throw new Error('storage is disabled');
      return { getItem:k=>storage.get(k), setItem:(k,v)=>storage.set(k,v), removeItem:k=>{storage.delete(k);events.push('clear');} };
    },
    notice:(...args)=>events.push(['notice',...args]), renderHomeProfile:()=>events.push('home profile'),
  });
  return { session, state, host, packets, events, storage, disableStorage:()=>{storageAvailable=false;} };
}

test('the existing v2 round marker is only written while playing and is not authority', () => {
  const q = harness();
  q.session.saveGame();
  assert.equal(q.storage.size,0);
  q.state.phase='playing';
  q.session.saveGame();
  const expected = {
    v:2, roomCode:'WEST22', players:[{ id:'p1',pos:20 }], owners:{ 5:'p1' }, houses:{ 5:1 },
    mortgaged:{ 5:true }, pool:100, turnIndex:0, dice:[2,3], settings:{ trading:true },
    log:['previous turn'], messages:[{ text:'Hi' }],
  };
  assert.deepEqual(JSON.parse(q.storage.get(key)),expected);
  q.state.players=[];
  assert.deepEqual(q.session.loadSavedGame(),expected);
  assert.deepEqual(q.state.players,[],'reading a saved marker cannot restore a seat or board');
});

test('legacy v1 corners are remapped exactly without rewriting the marker or moving ordinary tiles', () => {
  const q = harness();
  const v1 = {
    v:1, players:[{ pos:0 },{ pos:10 },{ pos:20 },{ pos:30 },{ pos:11 }],
    owners:{ 0:'a',10:'b',20:'c',30:'d',11:'e' }, houses:{ 10:3,11:2 }, mortgaged:{ 30:true }, extra:'retained',
  };
  q.storage.set(key,JSON.stringify(v1));
  assert.deepEqual(q.session.loadSavedGame(),{
    v:2, players:[{ pos:20 },{ pos:30 },{ pos:0 },{ pos:10 },{ pos:11 }],
    owners:{ 20:'a',30:'b',0:'c',10:'d',11:'e' }, houses:{ 30:3,11:2 }, mortgaged:{ 10:true }, extra:'retained',
  });
  assert.equal(JSON.parse(q.storage.get(key)).v,1);
  for (const raw of ['<not a JSON marker>','null','{"v":99,"players":[{}]}','{"v":2,"players":[]}','{"v":1,"players":[null]}']) {
    q.storage.set(key,raw);
    assert.equal(q.session.loadSavedGame(),null,raw);
  }
  q.disableStorage();
  assert.equal(q.session.loadSavedGame(),null);
  q.state.phase='playing';
  assert.doesNotThrow(q.session.saveGame);
  assert.doesNotThrow(q.session.clearSave);
});

test('explicit resume removes the local mute before one existing wire request; a real ACK chooses the view', () => {
  const q = harness();
  q.state.phase='home';
  q.session.resumeGame();
  const [intent]=q.packets;
  assert.equal(q.packets.length,1);
  assert.deepEqual([intent.event,intent.payload,intent.mute],['restore-session',{},false]);
  assert.deepEqual(q.events,[]);
  intent.receive({ success:true,roomCode:'NEW111',visibility:'private' });
  assert.equal(q.state.roomCode,'NEW111');
  assert.equal(q.state.roomPlayerId,'seat22','only a snapshot may assign the room seat');
  assert.deepEqual(q.events,[['show','game'],'render']);
});

test('wallet refresh still shares the background restore, preserves a mute until the response, and never opens a fresh Home', () => {
  const q = harness();
  q.state.phase='home';
  q.session.refreshRoomSession();
  const [intent]=q.packets;
  assert.deepEqual([intent.event,intent.payload,intent.mute],['restore-session',{},true]);
  intent.receive({ success:true,roomCode:null,visibility:'public' });
  assert.equal(q.state.roomCode,'WEST22','a codeless receipt does not manufacture a new room code');
  assert.equal(q.state.roomVisibility,'public');
  assert.equal(q.state.suppressRoomUpdates,false);
  assert.deepEqual(q.events,['render']);
});

test('stale private room and explicit refusal follow different presentation paths; room-less initial misses stay silent', () => {
  for (const [phase,code,explicit] of [['playing','WEST22',false],['home','',true],['home','',false],['playing','',false]]) {
    const q=harness();
    Object.assign(q.state,{ phase,roomCode:code });
    q.storage.set(key,'marker');
    q.session.handleRestoreSessionResponse({ success:false,error:'No active session found.' },explicit);
    if (!explicit && !code) {
      assert.deepEqual(q.events,[]);
      assert.equal(q.storage.has(key),true);
      assert.equal(q.state.phase,phase);
      continue;
    }
    const notice=['notice','CONNECTION','No active session found.','error'];
    if (explicit) assert.deepEqual(q.events,[notice,['connection','offline',true],'clear','home profile']);
    else {
      assert.deepEqual(q.events,[notice,'clear',['show','home'],['connection','online',true],'render','home profile']);
      assert.deepEqual({
        phase:q.state.phase, code:q.state.roomCode, seat:q.state.roomPlayerId, host:q.state.hostId,
        mute:q.state.suppressRoomUpdates, lastTurn:q.state.previousTurnKey, tiles:q.state.serverTiles, result:q.state.gameOver,
      },{ phase:'home',code:'',seat:null,host:null,mute:false,lastTurn:'',tiles:[],result:null });
    }
    assert.equal(q.storage.has(key),false);
  }
});

test('live table feature ports preserve authorized economy ACK merging and choose only an eligible debt partner', () => {
  const calls=[], packets=[];
  const offer={ amount:500 };
  const state={
    players:[{ id:'p1',bankLoanOffer:offer },{ id:'dead',bankrupt:true },{ id:'watching',spectating:true },{ id:'offline',online:false }],
    economy:{ casino:{ prior:1, shared:'old' }, market:{ prior:2 }, balance:20 },
    economySnapshotStatus:'unknown',tab:'deals',
  };
  const feature=createTableFeaturePorts(state,{
    emit:(event,payload,ack)=>packets.push({event,payload,ack}),
    renderRightRail:()=>calls.push(['rail',state.tab,state.economySnapshotStatus]),
    openTradeModal:id=>calls.push(['trade',id]), openFinancingModal:kind=>calls.push(['finance',kind]),
    notice:(...args)=>calls.push(['notice',...args]),
  });
  assert.equal(feature.getBankLoanOffer(),offer);
  feature.openTradeForDebt();
  state.players.push({ id:'eligible',online:true });
  feature.openTradeForDebt();
  feature.openFinancingForDebt();
  feature.openHoldings();
  feature.refreshEconomySnapshot();
  assert.deepEqual([packets[0].event,packets[0].payload],['get-economy-snapshot',{}]);
  const old=state.economy;
  packets[0].ack({ success:false });
  assert.equal(state.economy,old);
  feature.refreshEconomySnapshot();
  packets[1].ack({ success:true,economy:{ casino:{ shared:'new' },market:{ live:true },balance:21 } });
  assert.deepEqual(state.economy,{ casino:{ prior:1,shared:'new' },market:{ prior:2,live:true },balance:21 });
  assert.deepEqual(calls,[
    ['notice','TRADE','No active trade partner is available.','warning'],['trade','eligible'],['finance','loan'],
    ['rail','holdings','unknown'],['rail','holdings','stale'],['rail','holdings','fresh'],
  ]);
});

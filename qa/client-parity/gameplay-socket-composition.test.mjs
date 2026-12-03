import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createGameplaySocketBinder, normalizeTradeOffer, projectBotProviderStatus } from '../../client-v2/src/gameplay/socketComposition.ts';

const orderedEvents = [
  'connect', 'connect_error', 'update-state', 'rooms-updated', 'maintenance-state',
  'social-update', 'social-notification', 'mythical-achievement', 'achievement-unlocked',
  'bot-status', 'bot-provider-status', 'account-sync', 'account-lifecycle',
  'player-contract-offer', 'player-contract-update', 'sponsorship-update',
  'system-message', 'chat-message', 'purchase-offer', 'card-reveal', 'trade-offer', 'disconnect',
];

function harness() {
  const state = { clientId:'local', roomCode:'TABLE7', suppressRoomUpdates:false,
    players:[], offers:[], playerContractOffer:null, playerContracts:null, botProviderStatus:null };
  const calls = [], events = new Map(), order = [];
  const socket = { on(event,receiver) { order.push(event); assert(!events.has(event),`double ${event}`); events.set(event,receiver); } };
  const call = name => (...args) => calls.push([name,...args]);
  const providerBanner = { textContent:'', hidden:true, setAttribute:call('provider aria') };
  const announcer = { set textContent(value) {calls.push(['polite provider message', value]);} };
  const host = { serverSyncHost:{ name:'adapter' }, setConnectionStatus:call('status'),
    emitServer:call('emit'), handleRestoreSessionResponse:call('restore ACK'), reconcileParlorEntrySnapshot:call('reconcile entry'),
    renderDealDetailsIfOpen:call('refresh open deal'), notice:call('warn'), applyMaintenanceState:call('maintenance'),
    renderAll:call('redraw table'), openOfferModal:call('trade modal'), openDealDetails:call('deal modal'),
  };
  let board, isDismissed = false;
  const bind = createGameplaySocketBinder(state,{
    host:()=>host,
    now:()=>500,
    effects:{onBotStatus:call('bot'),clearBotStatus:call('clear bot'),onChatMessage:call('chat'),
      onSystemMessage:call('system notice'),onPurchaseOffer:call('purchase'),onCardReveal:call('card')},
    bindBoard(socket,consumers) { board=consumers; socket.on('update-state',snapshot=>{
      consumers.apply(snapshot,'decoded'); consumers.reconcile(snapshot);
    });},
    applyServerState:call('apply board'), applyRoomsUpdated:call('directory'),
    onConnectedAccount:call('refresh cookie'), onSocialUpdate:call('social update'), onSocialNotification:call('notification'),
    onMythicalAchievement:call('mythical'), onAchievementUnlocked:call('achievement'),
    onAccountSync:call('account sync'), onAccountLifecycle:call('account lifecycle'), onSponsorshipUpdate:call('sponsorship'),
    isTradeOfferDismissed: (...args)=>{calls.push(['dismissed?',...args]); return isDismissed;},
    markContractOfferAnnounced:call('marked contract'), announceSocialNotification:call('notification'), renderRightRail:call('right rail'),
    document:()=>({querySelector:selector=>selector==='#bot-provider-banner'?providerBanner:selector==='#status-announcer'?announcer:null}),
    publishBotProviderStatus:call('provider event'),
  });
  bind(socket);
  return {state,host,calls,order,board,providerBanner,events,fire:(event,...args)=>events.get(event)(...args),dismiss:()=>{isDismissed=true;}};
}

test('active socket registration keeps ordering, restore ACK and checked board hooks', () => {
  const h = harness();
  assert.deepEqual(h.order,orderedEvents);
  h.fire('connect');
  assert.deepEqual(h.calls.slice(0,2),[['status','online',true],['refresh cookie']]);
  const [send,event,payload,ack] = h.calls[2];
  assert.equal(send,'emit');
  assert.equal(event,'restore-session');
  assert.deepEqual(payload,{});
  const reply={success:true,room:{roomCode:'ROOM01'}};
  ack(reply);
  assert.deepEqual(h.calls[3],['restore ACK',reply,false]);
  h.calls.length=0;
  const snapshot={room:{roomCode:'ROOM01'}};
  assert.equal(h.board.viewerClientId(),'local');
  h.fire('update-state',snapshot);
  assert.deepEqual(h.calls,[['apply board',snapshot,h.host.serverSyncHost,'decoded'],['refresh open deal'],['reconcile entry',snapshot]]);
  h.calls.length=0;
  h.board.warn({invalid:true});
  assert.equal(h.calls[0][0],'warn');
  assert.equal(h.calls[0][1],'TABLE SYNC');
  h.state.suppressRoomUpdates=true;
  h.board.warn({invalid:true});
  assert.equal(h.calls.length,1);
  h.calls.length=0;
  h.fire('connect_error');
  h.fire('disconnect');
  assert.deepEqual(h.calls,[['status','offline',true],['clear bot'],['status','reconnecting',true]]);
});

test('incoming trade aliases, receipt time and dismissal stay independent of modal rendering', () => {
  const h = harness();
  h.state.offers=[{id:'current',requestCash:10},{id:'other'}];
  const wire={id:'current',fromPlayerId:'a',toPlayerId:'b',givePropertyIndexes:[5],requestPropertyIndexes:[6],
    giveCash:'80',requestCash:'120',counterDepth:1};
  h.fire('trade-offer',{trade:wire});
  const projected=h.state.offers[0];
  assert.deepEqual(projected,{...normalizeTradeOffer(wire),receivedAt:500});
  assert.equal(projected.from,'a');
  assert.equal(projected.to,'b');
  assert.deepEqual(projected.giveDeeds,[5]);
  assert.deepEqual(projected.wantDeeds,[6]);
  assert.equal(projected.giveCash,80);
  assert.equal(projected.wantCash,120);
  assert.equal(projected.counterDepth,1);
  assert.deepEqual(h.state.offers.map(x=>x.id),['current','other']);
  assert.deepEqual(h.calls,[['redraw table'],['dismissed?','TABLE7','current'],['trade modal',projected]]);

  h.dismiss();
  h.calls.length=0;
  h.fire('trade-offer',{trade:{...wire,from:'authoritative-a',wantCash:0,giveDeeds:[]}});
  assert.equal(h.state.offers[0].fromPlayerId,'authoritative-a');
  assert.equal(h.state.offers[0].wantCash,0);
  assert.deepEqual(h.state.offers[0].giveDeeds,[]);
  assert.deepEqual(h.calls,[['redraw table'],['dismissed?','TABLE7','current']]);
});

test('contract receipt preserves the offer handoff and replaces the same live contract', () => {
  const h=harness();
  const contract={id:'same',remaining:25};
  h.fire('player-contract-offer',{contract});
  assert.equal(h.state.playerContractOffer,contract);
  assert.deepEqual(h.calls,[['marked contract',contract],['notification',{title:'CONTRACT OFFER',body:'A player contract is waiting in Finance.'}],
    ['right rail'],['deal modal','contract','same']]);
  h.calls.length=0;
  const other={id:'other',remaining:1};
  h.state.playerContracts={pending:{id:'draft'},active:[{id:'same',remaining:100},other]};
  h.fire('player-contract-update',{contract});
  assert.equal(h.state.playerContractOffer,null);
  assert.deepEqual(h.state.playerContracts,{pending:{id:'draft'},active:[other,contract]});
  assert.deepEqual(h.calls,[['right rail']]);
  const sponsorship={id:'sponsor'};
  h.fire('sponsorship-update',{sponsorship});
  assert.deepEqual(h.calls.at(-1),['sponsorship',sponsorship]);
});

test('older provider projections are ignored and quota exhaustion speaks only on change', () => {
  const h=harness();
  h.state.players=[{bot:true,botBrain:'ai'}];
  assert.deepEqual(projectBotProviderStatus({state:'new-kind',revision:'bad'}),{state:'unconfigured',revision:0,reason:'missing-credentials'});
  h.fire('bot-provider-status',{state:'quota-exhausted',revision:5});
  assert.equal(h.providerBanner.hidden,false);
  assert.match(h.providerBanner.textContent,/NO-AI MODE/);
  h.fire('bot-provider-status',{state:'quota-exhausted',revision:5});
  h.fire('bot-provider-status',{state:'unconfigured',revision:4});
  assert.equal(h.state.botProviderStatus.state,'quota-exhausted');
  assert.equal(h.calls.filter(call=>call[0]==='provider event').length,2);
  assert.equal(h.calls.filter(call=>call[0]==='polite provider message').length,1);
  h.fire('bot-provider-status',{state:'cooldown',revision:6});
  assert.equal(h.providerBanner.hidden,true);
  assert.equal(h.state.botProviderStatus.reason,'provider-cooldown');
  assert.equal(h.calls.filter(call=>call[0]==='polite provider message').length,1);
});

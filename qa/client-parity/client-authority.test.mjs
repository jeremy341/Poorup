import test from 'node:test';
import assert from 'node:assert/strict';
import { createRoomProjectionDispatch } from '../../client-v2/wire/dispatch.ts';
import { projectRoomAuthority } from '../../client-v2/wire/roomAuthority.ts';
import { sendCoreGameCommand } from '../../client-v2/wire/gameCommands.ts';
import { createRoomIngress } from '../../public/clientRoomProjection.js';

const own = 'client-a';
function snapshot() {
  const seat = (id, fields) => ({ id, nickname: id, cash: 100, position: 0, accountLinked: false, disconnected: false, ...fields });
  const seats = [seat('b', {}), seat('a', { cash: 0, clientId: own, inJail: true, jailTurns: 0 }), seat('c', {})];
  const tiles = [null, 'a', 'b', 'gone'].map((ownerId, index) => ({ index, name: String(index), type: 'property',
    ownerId, houseCount: index === 1 ? 2 : 0, mortgaged: index === 2 }));
  return {
    serverTime: 123,
    room: { roomCode: 'QA1234', roomName: 'Fixture', visibility: 'private', hostId: 'b', started: true, players: seats },
    game: { started: true, startedAt: 1, currentPlayerId: 'c', turnOrder: ['c','b','a'], roundNumber: 1,
      boardVariant: 'standard-40', hasRolled: true, diceRollSequence: 0, lastDice: [0,0], presentation: null,
      pendingPurchaseOffer: { playerId: 'a', tileIndex: 0 }, players: seats, tiles },
  };
}

test('seat identity, zero money/index, ownership, jail and turn all come from one detached snapshot', () => {
  const data = snapshot();
  const view = projectRoomAuthority(data, own);
  assert.deepEqual(view.seats.map(s => [s.serverId,s.clientViewId,s.cash,s.position]),
    [['a','p1',0,0],['c','c',100,0],['b','b',100,0]]);
  assert.equal(view.turnIndex,1); assert.equal(view.turnStage,'end');
  assert.equal(view.pendingBuyTile,0); assert.deepEqual(view.jail,{p1:1});
  assert.deepEqual(view.owners,{1:'p1',2:'b'}); assert.deepEqual(view.houses,{0:0,1:2,2:0,3:0});
  assert.deepEqual(view.mortgaged,{2:true});
  for (const field of [view,view.seats,...view.seats,view.jail,view.owners,view.houses,view.mortgaged]) assert.ok(Object.isFrozen(field));
  data.game.players[1].cash = 999;
  data.game.tiles[1].ownerId = 'c'; data.game.tiles[1].houseCount = 0;
  assert.equal(view.seats[0].cash,0); assert.equal(view.houses[1],2); assert.equal(view.owners[1],'p1');
});

test('observer does not borrow the first seat; extra rolls, a new turn and missing offers replace older decisions', () => {
  const data = snapshot(); delete data.game.players[1].clientId;
  const observer = projectRoomAuthority(data,null);
  assert.deepEqual(observer.seats.map(x => x.clientViewId),['c','b','a']);
  assert.equal(observer.pendingBuyTile,null); assert.equal(observer.owners[1],'a');
  data.game.players[1].clientId = own; data.game.turnOrder = [];
  data.game.hasRolled = true; data.game.extraRollPending = true; data.game.currentPlayerId = 'b';
  data.game.pendingPurchaseOffer = { playerId: 'c', tileIndex: 1 };
  const again = projectRoomAuthority(data,own);
  assert.deepEqual(again.seats.map(x => x.clientViewId),['p1','b','c']);
  assert.equal(again.turnIndex,1); assert.equal(again.turnStage,'roll'); assert.equal(again.pendingBuyTile,null);
  data.game.awaitingEndTurn = true;
  assert.equal(projectRoomAuthority(data,own).turnStage,'end');
});

test('same accepted packet reaches hydration then entry; malformed updates cannot leak a partial core', () => {
  const seen = []; const data = snapshot();
  const receive = createRoomProjectionDispatch({viewerClientId:()=>own,
    apply:(raw,core)=>seen.push(['apply',raw,core]),reconcile:raw=>seen.push(['entry',raw]),warn:reason=>seen.push(['warn',reason])});
  receive(data); receive({...data,game:{...data.game,tiles:[]}}); receive(data);
  assert.deepEqual(seen.map(item=>item[0]),['apply','entry','warn','apply','entry']);
  assert.equal(seen[0][1],data); assert.equal(seen[1][1],data);
  assert.equal(seen[0][2].pendingBuyTile,0); assert.notEqual(seen[0][2],seen[3][2]);
});

test('all ten core commands retain their envelope and original acknowledgement; unknown shapes stay on original path', () => {
  const ingress = createRoomIngress(); ingress.install(createRoomProjectionDispatch,sendCoreGameCommand);
  const calls = []; const socket = {emit:(...args)=>calls.push(args)};
  const ack = () => {}; const common = {clientId:own,actionId:'action-1',actionRoomCode:'QA1234',actionStartedAt:1,sessionToken:'synthetic'};
  const examples = {'start-game':{},'end-turn':{requestId:'end-1'},'roll-dice':{requestId:'roll-1'},
    'purchase-property':{tileIndex:0},'decline-property':{tileIndex:4},'manage-property':{tileIndex:3,action:'mortgage'},
    'auction-bid':{amount:50},'use-jail-free':{},'pay-jail-fine':{},'declare-bankruptcy':{}};
  const legacy = createRoomIngress();
  for (const [event,extra] of Object.entries(examples)) {
    const packet=Object.freeze({...common,...extra,futureField:'retained'});
    assert.equal(legacy.emitCore(socket,event,packet,ack),false);
    assert.equal(ingress.emitCore(socket,event,packet,ack),true);
    assert.deepEqual(calls.at(-1),[event,packet,ack]); assert.equal(calls.at(-1)[2],ack);
  }
  for(const [event,payload] of [['roll-dice',{}], ['manage-property',{tileIndex:1,action:'future-action'}],
    ['market-order',{quantity:10}],['get-social-data',{}],['future-command',{}]]) {
    assert.equal(ingress.emitCore(socket,event,{...common,...payload},ack),false);
  }
  assert.equal(calls.length,10,'legacy and future shapes must not be sent twice');
});

test('actual synchronizer hydrates matching fields via original and typed routes', async () => {
  globalThis.window={matchMedia:()=>({matches:false})};
  globalThis.document={querySelector:()=>null,querySelectorAll:()=>[]};
  globalThis.localStorage={getItem:()=>null,setItem(){},removeItem(){}};
  globalThis.sessionStorage={getItem:()=>null,setItem(){}};
  globalThis.requestAnimationFrame = callback => callback();
  const { state } = await import('../../public/clientState.js');
  const { applyServerState } = await import('../../public/clientStateSync.js');
  const read = () => structuredClone({seats:state.players.map(p=>[p.id,p.serverId,p.cash,p.pos]),
    turnIndex:state.turnIndex,turnStage:state.turnStage,owners:state.owners,houses:state.houses,
    mortgaged:state.mortgaged,jail:state.jail,pendingBuyTile:state.pendingBuyTile});
  const host={setConnectionStatus(){},gameViewVisible:()=>false,renderAll(){},startPieceWalk(){},
    closeAuctionSurface(){},retireButton:()=>null,hideBankruptcyModal(){},placePiecesSoon(){},startTurnCountdown(){}};
  state.clientId=own; state.suppressRoomUpdates=false; const data=snapshot();
  applyServerState(data,host); const legacy=read();
  state.players=[];state.turnIndex=-1;state.pendingBuyTile=5;state.owners={};state.jail={};
  createRoomProjectionDispatch({viewerClientId:()=>own,apply:(raw,core)=>applyServerState(raw,host,core),
    reconcile(){}, warn:assert.fail})(data);
  assert.deepEqual(read(),legacy);
  data.game.pendingPurchaseOffer=null; data.game.tiles[1].ownerId=null; data.game.players[1].inJail=false;
  applyServerState(data,host,projectRoomAuthority(data,own));
  assert.equal(state.pendingBuyTile,null);assert.equal(state.owners[1],undefined);assert.deepEqual(state.jail,{});
});

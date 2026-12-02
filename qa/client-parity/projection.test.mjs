import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { RoomManager } from '../../server/gameLogic.js';
import { createBroadcastDomain } from '../../server/socketRuntimeBroadcast.js';
import { decodeDirectoryEntry, decodeRoomProjection } from '../../client-v2/wire/roomProjection.ts';

// Synthetic players only. Use the actual registry, sender and projectors rather
// than building a mock of the real protocol. JSON roundtrip matches the socket.
function table(visibility='private', boardVariant='standard-40') {
  const manager = new RoomManager();
  const host={clientId:'qa-finch-client',socketId:'qa-finch-socket',accountId:'qa-finch-account',nickname:'FINCH'};
  const guest={clientId:'qa-lark-client',socketId:'qa-lark-socket',nickname:'LARK'};
  const room=manager.createRoom({...host,roomName:'Test bench',roomCode:'QA2WEB',boardVariant,visibility});
  assert.equal(room.addOrReconnectPlayer(guest).success,true);
  return {room,manager,host,guest};
}
function projections(room, socketId, joined = true, now=Date.now()) {
  const packets=[];
  const socket={id:socketId,rooms:new Set(joined?[room.roomCode]:[]),emit:(e,p)=>{
    assert.equal(e,'update-state');packets.push(JSON.parse(JSON.stringify(p)));}};
  const ns={sockets:new Map([[socketId,socket]]),adapter:{rooms:new Map([[room.roomCode,new Set([socketId])]])}};
  const ctx={io:{sockets:ns}};
  createBroadcastDomain(ctx);
  const originalNow=Date.now;
  try { Date.now=()=>now; ctx.broadcastRoomState(room); }
  finally { Date.now=originalNow; }
  return packets;
}
function decoded(room, viewer, now) {
  const packets=projections(room,viewer?.socketId || 'unknown-observer',true,now);
  assert.equal(packets.length,1);
  const result=decodeRoomProjection(packets[0],viewer?.clientId ?? null);
  assert.equal(result.ok,true, JSON.stringify(result.ok ? null : result));
  assert.equal(result.value,packets[0],'forward the same accepted object, including unmodeled extensions');
  return result.value;
}
for(const [visibility,variant,size] of [['private','standard-40',40],['public','metro-52',52]]){
  test(`${visibility} ${variant}: canonical directory, seat-scoped and anonymous projections`,()=>{
    const {room,host,guest}=table(visibility,variant);
    const row=JSON.parse(JSON.stringify(room.getDirectorySummary()));
    const directory=decodeDirectoryEntry(row);assert.ok(directory.ok);
    assert.equal(directory.value.roomId,room.publicId);
    assert.equal(directory.value.code,visibility==='public'?null:'QA2WEB');
    assert.equal(decodeDirectoryEntry({...row,roomId:'future opaque identity'}).ok,true,'never parse opaque roomId');
    const hostView=decoded(room,host),guestView=decoded(room,guest),spectator=decoded(room,null);
    assert.equal(hostView.game.tiles.length,size);assert.equal(hostView.game.boardVariant,variant);
    assert.equal(Object.hasOwn(hostView.game,'boardTiles'),false);assert.equal(Object.hasOwn(hostView.room,'persistentId'),false);
    assert.equal(hostView.room.roomCode,row.code);assert.equal(hostView.game.startedAt,null);
    assert.deepEqual(hostView.game.lastDice,[0,0]);
    for (const list of [guestView.room.players,guestView.game.players]) {
      const rival=list.find(p=>p.nickname==='FINCH'); const own=list.find(p=>p.nickname==='LARK');
      assert.equal(rival.accountLinked,true);assert.equal(rival.accountId,null);assert.ok(!Object.hasOwn(rival,'clientId'));
      assert.equal(own.clientId,guest.clientId);assert.equal(own.accountLinked,false);assert.equal(own.accountId,null);
    }
    assert.equal(hostView.game.players.find(p=>p.clientId===host.clientId).accountId,host.accountId);
    assert.ok(spectator.game.players.every(p=>!Object.hasOwn(p,'clientId')));
    assert.ok(spectator.game.players.every(p=>!Object.hasOwn(p,'marketPositions')));
    assert.deepEqual(projections(room,'socket-already-left',false),[], 'no delivery even with a stale room index');
  });
}

test('same roll sequence: purchase, turn handoff and results must remain readable updates',()=>{
  const {room,host,guest}=table();
  assert.equal(room.startGame().success,true);
  const active=decoded(room,host);
  assert.equal(active.game.currentPlayerId,room.game.getPlayerByClient(host.clientId).id);
  let now=active.game.startedAt;
  room.game.presentationClock=()=>now;
  const previous = crypto.randomInt;
  try {const dice=[2,3];crypto.randomInt=()=>dice.shift();assert.equal(room.rollDice(host.socketId).success,true);}
  finally {crypto.randomInt=previous;}
  const moved=decoded(room,guest,now), seq=moved.game.diceRollSequence;
  assert.equal(seq,1);assert.deepEqual(moved.game.lastDice,[2,3]);
  assert.ok(moved.game.presentation.readyAt>moved.serverTime);
  now=moved.game.presentation.readyAt;
  const tileIndex=moved.game.pendingPurchaseOffer.tileIndex;
  assert.equal(room.purchaseProperty(host.socketId,tileIndex).success,true);
  const bought=decoded(room,guest,now);
  assert.equal(bought.game.diceRollSequence,seq);assert.equal(bought.game.tiles[tileIndex].ownerId,moved.game.currentPlayerId);
  assert.equal(room.endTurn(host.socketId).success,true);
  const handedOff=decoded(room,host);
  assert.equal(handedOff.game.diceRollSequence,seq);assert.notEqual(handedOff.game.currentPlayerId,moved.game.currentPlayerId);
  room.game.endGame();const recap=decoded(room,null);
  assert.equal(recap.game.started,false);assert.equal(recap.game.startedAt,active.game.startedAt);
  assert.equal(recap.game.currentPlayerId,null);assert.equal(recap.game.lastWinner.id,moved.game.currentPlayerId);
});

test('persisted lobby with every seat offline and a linked rival does not invalidate the next snapshot',()=>{
  const {room,guest}=table('public');const registry=new RoomManager();const restored=registry.restoreLobby(room.toLobbySnapshot());
  assert.ok(restored);const before=decoded(restored,null);
  assert.ok(before.game.players.every(p=>p.disconnected));assert.equal(before.game.currentPlayerId,null);
  assert.ok(before.room.players.find(p=>p.accountLinked));
  const resumed={...guest,socketId:'replacement-guest-socket'};
  assert.equal(registry.restoreConnection(guest.clientId,resumed.socketId),restored);
  const after=decoded(restored,resumed);
  const own=after.game.players.find(p=>p.clientId===guest.clientId);
  assert.equal(own.id,before.game.players.find(p=>p.nickname==='LARK').id);assert.equal(own.disconnected,false);
});

test('reject broken core records as one packet; tolerate untouched future fields',()=>{
  const {room,host,guest}=table();const packet=decoded(room,host);
  const scenarios=[['envelope',p=>{delete p.serverTime;}],['room',p=>{p.room.visibility='invalid';}],
    ['game',p=>{p.game.started=!p.room.started;}],['seats',p=>{p.game.players.push(p.game.players[0]);}],
    ['board',p=>{delete p.game.tiles[5].index;}],['turn',p=>{p.game.lastDice=[7,0];}],
    ['presentation',p=>{p.game.presentation={readyAt:'later'};}],
    ['viewer',p=>{p.game.players[1].marketPositions={};}],['viewer',p=>{p.room.players[1].accountId='synthetic';}]];
  for(const [reason,change] of scenarios){const bad=structuredClone(packet);change(bad);
    assert.deepEqual(decodeRoomProjection(bad,host.clientId),{ok:false,reason});}
  assert.deepEqual(decodeRoomProjection(packet,guest.clientId),{ok:false,reason:'viewer'});
  assert.deepEqual(decodeRoomProjection(packet,null),{ok:false,reason:'viewer'});
  const withExtras={...packet,experimental:{opaque:[1]},game:{...packet.game,extraRule:true}};
  assert.equal(decodeRoomProjection(withExtras).value,withExtras);
  for(const notDelivered of [undefined,null,{}]) assert.equal(decodeRoomProjection(notDelivered).ok,false);
});

test('React preview has one atomic ingress; legacy retains two raw listeners and their ordering',async()=>{
  const {createRoomProjectionDispatch}=await import('../../client-v2/wire/dispatch.ts');
  const {createRoomIngress}=await import('../../public/clientRoomProjection.js');
  const {room,host}=table();const valid=decoded(room,host);const bad={...valid,game:{...valid.game,tiles:[]}};
  for(const mode of ['legacy','react']) {
    const ingress=createRoomIngress();const listeners=[];const applied=[],entries=[],observed=[],faults=[],order=[];
    const socket={on(event,fn){assert.equal(event,'update-state');listeners.push(fn);}};
    const consumers={viewerClientId:()=>host.clientId, apply:p=>{applied.push(p);order.push('state');},
      reconcile:p=>{entries.push(p);order.push('entry');}, warn:reason=>faults.push(reason)};
    if(mode==='react')ingress.install(createRoomProjectionDispatch);
    ingress.bindBoard(socket,consumers);ingress.bindLegacyEntry(socket,consumers.reconcile);
    const stop=ingress.observeApplied(p=>{observed.push(p);order.push('visual');});
    assert.equal(listeners.length,mode==='react'?1:2);
    const deliver=p=>listeners.forEach(listener=>listener(p));
    const added={...valid,extraFutureInfo:{label:'untouched'}};
    deliver(valid);deliver(bad);deliver(bad);deliver(added);deliver(bad);
    const expected=mode==='react'?[valid,added]:[valid,bad,bad,added,bad];
    assert.deepEqual(applied,expected);assert.deepEqual(entries,expected);
    assert.deepEqual(observed,expected);
    assert.deepEqual(order,expected.flatMap(()=>['state','entry','visual']));
    assert.deepEqual(faults,mode==='react'?['board','board']:[],'at most one warning per streak, no last-good replay');
    assert.equal(applied[0],entries[0]);assert.equal(applied.at(mode==='react'?-1:-2),added);
    stop();deliver(valid);assert.deepEqual(observed,expected,'teardown stops optional observers');
  }
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createGameplayStateSync } from '../../public/typed-client/gameplay/stateSync.js';

test('a late landing watcher cannot open an old debt card or steal the view after a rematch', async () => {
  const view = {
    clientId:'local', phase:'playing', boardVariant:'standard-40', roomCode:'ROOM', activityRoomCode:'ROOM',
    turnIndex:0, gameStarted:true, serverGameStartedAt:100, roundNumber:1, busy:false, rolling:false,
    presentationBusy:false, serverTimeOffset:0, pendingAction:null, offers:[], activityNotices:[], settings:{},
    playerContracts:{pending:null,active:[]}, players:[{id:'p1',serverId:'seat',clientId:'local',cash:1500,pos:0}],
  };
  const synchronizer = createGameplayStateSync({
    state:view, diceRollMs:0, landingDelayMs:0,
    diceRollSequenceTracker:{receive:()=>null}, tileCount:()=>40,
    reconcileTradeOfferDismissal:()=>{}, setBoardVariant:()=>{}, resetMarketHistory:()=>{}, syncEconomy:()=>{},
  });
  const calls = [];
  let releaseWalk;
  const host = {
    setConnectionStatus:() => calls.push('online'),
    gameViewVisible:() => false,
    showView:() => assert.fail('inactive game view must stay inactive'),
    renderAll:() => calls.push('render'),
    startPieceWalk(id, from, to) {
      calls.push(['walk',id,from,to]);
      return new Promise(resolve => { releaseWalk=resolve; });
    },
    cancelPieceMovement() {},
    closeAuctionSurface() {},
    retireButton() { return null; },
    bankruptcyHidden:() => true,
    openBankruptcyModal:() => assert.fail('old debt must never open in a new round'),
    hideBankruptcyModal() {},
    placePiecesSoon() {},
  };
  const entry = {
    room:{roomCode:'ROOM',visibility:'private'},
    game:{started:true,startedAt:100,roundNumber:1,currentPlayerId:'seat',lastDice:[2,3],players:[
      {id:'seat',clientId:'local',nickname:'ALEX',cash:1500,position:5},
    ],pendingPayment:{playerId:'seat',amountRemaining:25,creditorId:null,reason:'Rent'}},
  };
  synchronizer.applyServerState(entry,host);
  assert.deepEqual(calls,['online',['walk','p1',0,5],'render']);
  assert.equal(view.pendingDebt,entry.game.pendingPayment);
  const oldLanding=synchronizer.afterPieceMovement(()=>assert.fail('stale callback ran'));
  const rematch={...entry,game:{...entry.game,startedAt:200,pendingPayment:null}};
  synchronizer.applyServerState(rematch,host);
  assert.equal(view.serverGameStartedAt,200);
  assert.equal(view.pendingDebt,null);
  releaseWalk();
  await oldLanding;
  let newLanding=false;
  await synchronizer.afterPieceMovement(()=>{newLanding=true;});
  assert.equal(newLanding,true);
});

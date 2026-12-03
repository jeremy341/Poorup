import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DIE_PIPS, hudActionView, isDiePip, localHudPlayer, normalizeDieFace } from '../../public/typed-client/gameplay/hudView.js';

function table(overrides = {}) {
  const local = { id:'p1', clientId:'local', name:'ALICE', cash:50, jailFree:1, isHost:true };
  const away = { id:'p2', clientId:'away', name:'MORGAN', cash:900 };
  return {
    phase:'playing', turnIndex:0, turnStage:'roll', players:[local,away], clientId:'local',
    jail:{p1:2}, flights:{options:[{tileIndex:15}]}, settings:{startingCash:1500},
    pool:0, dice:[2,3], busy:false, presentationBusy:false, rolling:false,
    pendingAction:null, pendingBuyTile:null, sponsorship:null, auction:null, ...overrides,
  };
}

test('HUD derives jail and flight visibility from the local seat and server options', () => {
  const full = table();
  assert.deepEqual(hudActionView(full, full.players[0]), {
    primary:{label:'Roll Dice',disabled:false}, jailFine:true, jailCard:true, flight:true, otherDisabled:false,
  });
  const poor = { ...full.players[0], cash:49, jailFree:0 };
  const noFlight = table({players:[poor,full.players[1]], flights:{options:[]}});
  assert.deepEqual(hudActionView(noFlight, poor), {
    primary:{label:'Roll Dice',disabled:false}, jailFine:false, jailCard:false, flight:false, otherDisabled:false,
  });
  const away = table({turnIndex:1});
  assert.deepEqual(hudActionView(away, away.players[1]), {
    primary:{label:'Waiting…',disabled:true}, jailFine:false, jailCard:false, flight:false, otherDisabled:false,
  });
  const noCurrent = hudActionView(full, null);
  assert.equal(noCurrent.jailFine, false);
  assert.equal(noCurrent.jailCard, false);
});

test('busy, acquisition, and lobby disable the right controls without changing eligibility', () => {
  const busy = table({presentationBusy:true, rolling:true});
  assert.deepEqual(hudActionView(busy, busy.players[0]), {
    primary:{label:'Rolling…',disabled:true}, jailFine:true, jailCard:true, flight:true, otherDisabled:true,
  });
  const buy = table({pendingBuyTile:5});
  const purchase = hudActionView(buy, buy.players[0]);
  assert.equal(purchase.primary.label,'Resolve Purchase');
  assert.equal(purchase.flight,false);
  const hostLobby = table({phase:'lobby'});
  assert.deepEqual(hudActionView(hostLobby, hostLobby.players[0]), {
    primary:{label:'Press Start Round',disabled:true}, jailFine:false, jailCard:false, flight:false, otherDisabled:false,
  });
  const guestLobby = table({phase:'lobby', players:[{...hostLobby.players[0], isHost:false}]});
  assert.equal(hudActionView(guestLobby, guestLobby.players[0]).primary.label,'Host Starts Round');
  const inactive = table({players:[{...hostLobby.players[0], spectating:true}]});
  assert.deepEqual(hudActionView(inactive,inactive.players[0]), {
    primary:{label:'Waiting…',disabled:true}, jailFine:false, jailCard:false, flight:false, otherDisabled:false,
  });
});

test('wallet view selects the viewer before order/fallback, and both renderers share dice pips', () => {
  assert.equal(localHudPlayer(table({clientId:'away'})).id,'p2');
  assert.equal(localHudPlayer(table({clientId:''})).id,'p1');
  assert.equal(localHudPlayer(table({clientId:'none',players:[]})),null);
  const active = face => Array.from({length:9},(_,index) => index).filter(index => isDiePip(DIE_PIPS[normalizeDieFace(face)],index));
  assert.deepEqual(active(6),[0,2,3,5,6,8]);
  assert.deepEqual(active(2),[0,8]);
  assert.deepEqual(active(0),[4]);
  assert.deepEqual(active(undefined),[4]);
});

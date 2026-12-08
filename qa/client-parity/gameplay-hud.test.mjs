import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHudRenderer } from '../../public/typed-client/gameplay/hud.js';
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

test('jail visibility and flight visibility have separate guards from secondary input locks', () => {
  const lockedPurchase = table({busy:true, pendingBuyTile:0});
  assert.deepEqual(hudActionView(lockedPurchase,lockedPurchase.players[0]), {
    primary:{label:'Resolve Purchase',disabled:false}, jailFine:true, jailCard:true, flight:false, otherDisabled:true,
  });
  const awaitingSync = table({presentationBusy:true});
  assert.deepEqual(hudActionView(awaitingSync,null), {
    primary:{label:'Waiting…',disabled:true}, jailFine:false, jailCard:false, flight:true, otherDisabled:true,
  });
  const retired = table();
  retired.players[0].bankrupt = true;
  assert.deepEqual(hudActionView(retired,retired.players[0]), {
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

function hudFixture(state, { react = false, missing = [] } = {}) {
  const events = [];
  const nodes = new Map();
  const ids = ['hud-turn-label', 'hud-name', 'hud-cash', 'hud-cash-action', 'hud-pool', 'hud-dice', 'roll-btn', 'roll-label',
    'react-hud-actions', 'hud-primary-actions', 'pay-jail-fine', 'use-jail-free', 'open-flight-desk', 'turn-coach'];
  for (const id of ids.filter(id => !missing.includes(id))) {
    const attributes = {};
    nodes.set(id, {
      id, attributes, style:{}, hidden:id === 'turn-coach',
      setAttribute(name, value) { attributes[name] = value; events.push(['attribute', id, name, value]); },
      removeAttribute(name) { delete attributes[name]; events.push(['remove-attribute', id, name]); },
      classList:{toggle(name, enabled) { events.push(['class', id, name, enabled]); }},
      contains: active => active === 'coach-close',
      focus: options => events.push(['focus', id, options]),
    });
  }
  const document = { querySelector: selector => nodes.get(selector.slice(1)) ?? null, activeElement:'coach-close' };
  const storage = new Map();
  const hud = createHudRenderer({
    document, state,
    window:{ clearInterval(){}, matchMedia:()=>({matches:true}) },
    storage:()=>({
      getItem:key=>storage.get(key),
      setItem(key,value) { storage.set(key,value); events.push(['store', key, value]); },
    }),
    reducedMotion:()=>true, hasReactActions:()=>react,
    renderDice(target, model) { events.push(['dice', target?.id, model.faces, model.waiting, model.animateFaces]); return react; },
    renderActions(target, model) { events.push(['actions', target.id, model.primary, model.jailFine, model.jailCard, model.flight, model.otherDisabled]); return react; },
    hydrateSprites: target => events.push(['sprites', target.id]),
    setText(target,value) { if (target) target.textContent = value; events.push(['text', target?.id, value]); },
    setHtml(target,value) { if (target) target.innerHTML = value; events.push(['html', target?.id, value]); },
  });
  hud.configureHudControls({ onPrimary(){}, onPayFine(){}, onUseCard(){}, onFlight(){} });
  return { hud, nodes, events };
}

test('HUD keeps lobby and table heading, viewer wallet and dice-before-actions order in both renderers', () => {
  for (const react of [false,true]) {
    const state = table({phase:'lobby', clientId:'away', pool:40});
    state.players[0].textColor = '#123456';
    state.players[1].visualCash = 420;
    const { hud, nodes, events } = hudFixture(state, { react });
    const show = id => nodes.get(id);
    const text = id => show(id).textContent;

    hud.renderHud();
    assert.deepEqual(events.slice(0,7), [
      ['text','hud-turn-label','In Lobby'], ['remove-attribute','hud-turn-label','aria-label'],
      ['text','hud-name','Configure'], ['text','hud-cash',`$${state.settings.startingCash.toLocaleString()}`], ['text','hud-pool','$0'],
      ['dice','hud-dice',[2,3],true,false], react
        ? ['actions','react-hud-actions',{disabled:true,label:'Press Start Round'},false,false,false,false]
        : ['html','hud-dice',show('hud-dice').innerHTML],
    ]);
    assert.equal(show('hud-name').style.color,'#cfa75f');
    assert.equal(show('hud-cash-action').disabled,true);

    events.length = 0;
    state.phase = 'playing';
    hud.renderHud();
    assert.deepEqual([text('hud-turn-label'),text('hud-name'),text('hud-cash'),text('hud-pool')], ['Current Turn','ALICE','$420','$40']);
    assert.equal(show('hud-turn-label').attributes['aria-label'],'Current turn: ALICE');
    assert.equal(show('hud-name').style.color,'#123456');
    assert.equal(show('hud-cash-action').attributes['aria-label'],"Open MORGAN's wallet and items");
    assert.equal(show('hud-cash-action').disabled,false);
    assert.ok(events.findIndex(event=>event[0] === 'dice') < events.findIndex(event=>event[0] === 'actions' || event[1] === 'roll-label'));

    // A first-turn coach dismissal only restores focus to the active legacy or React roll control.
    events.length = 0;
    hud.dismissTurnCoach();
    assert.deepEqual(events, [['store','poorup-coach-seen-v1','1'], ['focus','roll-btn',{preventScroll:true}]]);
    assert.equal(show('turn-coach').hidden,true);

    state.phase = 'lobby';
    hud.renderHud();
    assert.equal(show('hud-turn-label').attributes['aria-label'],undefined);
    assert.equal(show('hud-cash-action').attributes['aria-label'],"Open MORGAN's wallet and items");
    assert.equal(show('hud-cash-action').disabled,true);

    Object.assign(state,{phase:'playing', players:[], turnIndex:1});
    hud.renderHud();
    assert.deepEqual([text('hud-turn-label'),text('hud-name'),text('hud-cash'),text('hud-pool')],['Current Turn','Syncing…','$0','$40']);
    assert.equal(show('hud-turn-label').attributes['aria-label'],'Current turn: Syncing');
    assert.equal(show('hud-cash-action').attributes['aria-label'],'Open wallet and items');
    assert.equal(show('hud-cash-action').disabled,true);

    state.phase = 'home';
    hud.renderHud();
    assert.deepEqual([text('hud-turn-label'),text('hud-name'),text('hud-cash'),text('hud-pool')],['Waiting For Game','Stand By','$0','$0']);
    assert.equal(show('hud-turn-label').attributes['aria-label'],'Waiting for game');
  }
});

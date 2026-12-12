import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startTableApplication } from '../../client-v2/src/gameplay/applicationEntry.ts';
import { createTableSettingsBridge } from '../../client-v2/src/gameplay/tableSettingsBridge.ts';

const coreSetup = ['gameActions','homeNavigation','railBindings','playerRail'];
const serviceSetup = [
  'boardSound','hudSound','hudControls','surfaces','beforeUnloadGuard','socialSurfaces','aboutUi','bindAbout','dealUi',
  'accountIdentity','accountRights','railEvents','bankLoanUi','bindBankLoan','walletUi','flightUi','marketUi','casinoUi',
  'tradeUi','auctionUi','popup','profileRender','gameModals','sponsorshipUi','deedDetail','profileBindings','gameSave',
  'roomsUi','lobbyUi','legacyRoomIngress','patrolSocket','nightShift','resumeConnectedPatrol','themeUi','maintenanceUi',
  'themeVisibility','themePreference','music',
];
const ctrl = [
  'bindHomeNavigation','bindRulesPage','bindParlorSurfaces','configureComputerProfile','bindHomeEntry','bindRoomsUi',
  'bindPanelMenu','bindGameModalSurfaces','bindDealUi','bindWalletUi','bindFlightUi','bindMarketUi','bindCasinoUi',
  'bindSponsorshipUi','bindDeedDetail','bindHomeMenu','bindProfileUi','bindAccountRights','bindAudioControls','retireShortcutPreference',
  'syncPatrolAvailability','bindLobbyUi','bindGameActions','bindBoardLayout','bindRail','bindKeyboard',
];

function startupFixture(parlorPatrolEnabled) {
  const notes = [], click = new Map(), triggers = new Map();
  let theme = 'unset';
  const step = name => () => notes.push(name);
  const prepare = Object.fromEntries([...coreSetup,...serviceSetup].reverse().map(name=>[name,step(name)]));
  prepare.themePreference = () => { theme = 'table-amber'; notes.push('themePreference'); };
  const document = {
    documentElement:{ style:{ setProperty(name,value) { notes.push([name,value]); } } },
    querySelector(selector) { return {
      addEventListener(event,action) {
        assert(!click.has(selector), `${selector} is only bound once`);
        click.set(selector,action);
        notes.push([selector,event]);
      },
    }; },
  };
  const window = { addEventListener(event,action,options) { notes.push([event,options]); triggers.set(event,action); } };
  const listener = () => notes.push('inspect tile');
  const app = {
    document,window,timing:{diceShakeMs:240,modalEnterMs:200,modalExitMs:110},prepare,
    binding:{
      ...Object.fromEntries(ctrl.map(name=>[name,step(name)])),
      resumeGame:step('resume game'),toggleLogDrawer:step('toggle log'),closeLogDrawer:step('close log'),
      parlorPatrolEnabled,hitHomeHelicopter:step('helicopter'),startNightShift:step('start patrol'),stopNightShift:step('stop patrol'),
      onChatFormSubmit:step('send chat'),retryAudioAfterGesture:step('retry audio'),
    },
    renderHome:step('render home'),
    buildBoard(onInspect) { assert.equal(onInspect,listener); notes.push('mount board'); },
    inspectTile:listener,getTheme:()=>theme,
    renderTheme(id,options) { notes.push(['paint theme',id,options]); },
    hydrateSprites:step('hydrate sprites'),startInitialPage:step('first route'),
  };
  return {app,notes,click,triggers};
}

test('the checked application preserves startup order, dimensions, and renderer wiring', () => {
  const {app,notes,click,triggers} = startupFixture(false);
  startTableApplication(app);
  const pointer = ['pointerdown',{passive:true}], key = ['keydown',undefined];
  assert.deepEqual(notes,[...coreSetup,
    ['--dice-shake-cycle','240ms'],['--modal-enter-duration','200ms'],['--modal-exit-duration','110ms'],
    ...serviceSetup,'render home','mount board',['paint theme','table-amber',{animate:false}],'hydrate sprites',
    ...ctrl.slice(0,6), ['#resume-btn','click'], ['#log-toggle-btn','click'], ['#drawer-close','click'],
    ...ctrl.slice(6,20),pointer,key,...ctrl.slice(20,23), ['#chat-form','submit'], ...ctrl.slice(23),'first route',
  ]);
  assert(!click.has('#home-helicopter') && !click.has('#home-night-shift-start') && !click.has('#night-exit'));
  notes.length=0;
  click.get('#resume-btn')();
  click.get('#log-toggle-btn')();
  click.get('#drawer-close')();
  click.get('#chat-form')();
  triggers.get('pointerdown')();
  assert.deepEqual(notes,['resume game','toggle log','close log','send chat','retry audio']);
});

test('Patrol is wired only when enabled and before lobby controls', () => {
  const {app,notes,click} = startupFixture(true);
  startTableApplication(app);
  const lobby=notes.indexOf('bindLobbyUi');
  assert.deepEqual(notes.slice(lobby-4,lobby),[
    'syncPatrolAvailability',['#home-helicopter','click'],['#home-night-shift-start','click'],['#night-exit','click'],
  ]);
  notes.length=0;
  click.get('#home-night-shift-start')();
  click.get('#night-exit')();
  assert.deepEqual(notes,['start patrol','stop patrol']);
});

test('server keys preserve vacation and jail aliases and late rejection cannot undo a new setting', () => {
  const requests=[], notices=[], replies=[];
  const state={settings:{startingCash:1500,vacationPool:true,noRentInJail:true},ruleset:null,boardVariant:'standard-40'};
  const send = createTableSettingsBridge(state,{
    emit:(event,payload,cb)=>requests.push([event,payload,cb]),
    notice:message=>notices.push(message),renderLobbyRail:()=>notices.push('redraw'),
  });
  send('vacationPool',false);
  send('noRentInJail',false);
  assert.deepEqual(requests.map(([event,payload])=>[event,payload]),[
    ['set-setting',{key:'vacationCash',value:false}],['set-setting',{key:'noRentWhileInPrison',value:false}],
  ]);
  send('startingCash',1000,response=>replies.push(response));
  send('startingCash',2500,response=>replies.push(response));
  requests[3][2]({success:true});
  requests[2][2]({success:false,error:'Outdated'});
  assert.equal(state.settings.startingCash,2500);
  assert.deepEqual(notices,[]);
  assert.deepEqual(replies,[{success:true},{success:false,error:'Outdated'}]);
  send('localPreview',true,response=>replies.push(response));
  assert.equal(state.settings.localPreview,true);
  assert.equal(requests.length,4);
  assert.deepEqual(replies.at(-1),{success:true});
});

test('rejected rules restore the original preset and detached override snapshot', () => {
  const original = {key:'startingCash',value:1500};
  const ruleset = {id:'standard'};
  const state={settings:{rulesetOverrides:[original]},ruleset,boardVariant:'standard-40'};
  const requests=[], notices=[];
  const send = createTableSettingsBridge(state,{
    emit:(_event,_value,receive)=>requests.push(receive),
    notice:message=>notices.push(message),renderLobbyRail:()=>notices.push('redraw'),
  });
  send('rulesetOverrides',[{key:'startingCash',value:500}]);
  state.ruleset={id:'optimistic'};
  original.value=1000;
  requests[0]({success:false});
  assert.equal(state.ruleset,ruleset);
  assert.deepEqual(state.settings.rulesetOverrides,[{key:'startingCash',value:1500}]);
  assert.deepEqual(notices,['That table setting was rejected.','redraw']);
});

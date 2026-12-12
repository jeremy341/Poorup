import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';

const pref='poorup-panel-visibility-v1';
const defaults={players:true,chat:true,rightRail:true,hud:'full'};
globalThis.window={ matchMedia:()=>({matches:false}) };
globalThis.document={ querySelector:()=>null };
globalThis.localStorage={ getItem:()=>null };
globalThis.sessionStorage={ getItem:()=>null };

async function open(publicDir) {
  const load=file=>import(pathToFileURL(resolve(publicDir,file)).href);
  return {state:(await load('clientState.js')).state,menu:await load('clientPanelMenu.js')};
}
const candidate=await open(fileURLToPath(new URL('../../public', import.meta.url)));
const baseline=process.env.POORUP_PANEL_MENU_BASELINE
  ? await open(resolve(process.env.POORUP_PANEL_MENU_BASELINE,'public')) : null;

function fixture(app,stored=null,{blockRead=false,blockWrite=false}={}) {
  const calls={read:0,write:0};
  const elements=Object.fromEntries(['.rail-left','#view-game','#right-rail-game','#log-drawer','#hud'].map(selector=>{
    const classes=new Set();
    const toggle=(name,on=!classes.has(name))=>on ? classes.add(name) : classes.delete(name);
    return [selector,{classList:{toggle,contains:name=>classes.has(name)}}];
  }));
  globalThis.document.querySelector=selector=>elements[selector]??null;
  globalThis.localStorage={
    getItem(key) {
      assert.equal(key,pref);
      calls.read++;
      if (blockRead) throw new Error('test storage read blocked');
      return stored;
    },
    setItem(key,value) {
      assert.equal(key,pref);
      calls.write++;
      if (blockWrite) throw new Error('test storage write blocked');
      stored=value;
    },
  };
  app.state.panelVisibility={...defaults};
  delete app.state.panelVisibilityLoaded;
  return {
    calls,elements,stored:()=>stored,replace:value=>{stored=value;},
    hiddenRight:()=>elements['#right-rail-game'].classList.contains('is-panel-hidden'),
    hiddenPlayers:()=>elements['.rail-left'].classList.contains('is-players-hidden'),
    compact:()=>elements['#hud'].classList.contains('is-compact'),
  };
}

test('panel preferences merge once, retain legacy fields and values, and normalize density and the minimal left rail',()=>{
  const cases=[
    [null,defaults],
    ['{broken',defaults],
    ['false',defaults],
    ['["preserve old list entries"]',{0:'preserve old list entries',...defaults}],
    ['{"players":false,"chat":false,"rightRail":false,"hud":"compact"}',
      {players:false,chat:true,rightRail:false,hud:'compact'}],
    ['{"players":"","chat":null,"rightRail":"legacy true","hud":1,"future":{"keep":true}}',
      {players:'',chat:true,rightRail:'legacy true',hud:'full',future:{keep:true}}],
  ];
  for (const [seed,expected] of cases) {
    let candidateBytes;
    for (const app of [candidate,baseline].filter(Boolean)) {
      const test=fixture(app,seed);
      app.menu.renderPanelMenu();
      assert.deepEqual(app.state.panelVisibility,expected);
      assert.deepEqual(JSON.parse(test.stored()),expected);
      assert.equal(test.hiddenRight(),!expected.rightRail);
      assert.equal(test.hiddenPlayers(),!expected.players);
      assert.equal(test.compact(),expected.hud==='compact');
      test.replace('{"rightRail":false}');
      app.menu.renderPanelMenu();
      assert.deepEqual(test.calls,{read:1,write:2});
      assert.equal(test.stored(),JSON.stringify(expected));
      if (app===candidate) candidateBytes=test.stored();
      else assert.equal(test.stored(),candidateBytes);
    }
  }
});

test('opening the log reveals the rail temporarily without adopting that visibility as a preference',()=>{
  for (const app of [candidate,baseline].filter(Boolean)) {
    const test=fixture(app,'{"rightRail":false}');
    app.menu.renderPanelMenu();
    assert.equal(test.hiddenRight(),true);
    assert.equal(test.elements['#view-game'].classList.contains('is-right-rail-hidden'),true);
    test.elements['#log-drawer'].classList.toggle('is-open',true);
    app.menu.applyPanelVisibility();
    assert.equal(test.hiddenRight(),false);
    assert.equal(test.elements['#view-game'].classList.contains('is-right-rail-hidden'),false);
    test.elements['#log-drawer'].classList.toggle('is-open',false);
    app.menu.applyPanelVisibility();
    assert.equal(test.hiddenRight(),true);
    assert.equal(JSON.parse(test.stored()).rightRail,false);
    assert.deepEqual(test.calls,{read:1,write:1});
  }
});

test('denied reads and writes leave a usable game layout and are not repeatedly read',()=>{
  for (const app of [candidate,baseline].filter(Boolean)) {
    const test=fixture(app,null,{blockRead:true,blockWrite:true});
    app.menu.renderPanelMenu();
    assert.deepEqual(app.state.panelVisibility,defaults);
    app.state.panelVisibility.rightRail=false;
    app.state.panelVisibility.hud='compact';
    app.menu.renderPanelMenu();
    assert.equal(test.hiddenRight(),true);
    assert.equal(test.compact(),true);
    assert.deepEqual(test.calls,{read:1,write:2});
  }
});

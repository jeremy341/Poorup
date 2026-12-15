import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';

globalThis.window = { matchMedia: () => ({ matches:false }) };
globalThis.document = { querySelector: () => null, querySelectorAll: () => [] };
globalThis.localStorage = { getItem: () => null };
globalThis.sessionStorage = { getItem: () => null };

async function open(publicDir) {
  const load = file => import(pathToFileURL(resolve(publicDir,file)).href);
  return { popup:await load('clientPopupUi.js'),board:await load('clientBoardData.js'),state:(await load('clientState.js')).state };
}
const candidate = await open(fileURLToPath(new URL('../../public', import.meta.url)));
const baseline = process.env.POORUP_TILE_POPUP_BASELINE ? await open(resolve(process.env.POORUP_TILE_POPUP_BASELINE,'public')) : null;
const local = { id:'p1',name:'ALEX',cash:1500,color:'#d74438' };
const peer = { id:'p2',name:"MORGAN'S SLOT",cash:1500,color:'#286ea1' };
const labels = ['house levels','local owner','other seat','auction rule','buy pending'];
const kinds = ['property','railroad','utility'];

function paint(app,tile,step) {
  const buyable = kinds.includes(tile.kind);
  const owner = buyable ? step === 1 ? local : step === 2 ? peer : null : null;
  const level = step === 0 && tile.kind === 'property' ? 5 : 0;
  Object.assign(app.state,{
    players:[local,peer],owners:owner ? {[tile.i]:owner.id} : {},houses:{[tile.i]:level},serverTiles:[],
    phase:'playing',turnIndex:0,busy:false,pendingBuyTile:step===4 ? tile.i : null,
    settings:{auction:step===3},flights:{enabled:true,defaultFare:85,maxFee:250,options:[]},
  });
  return app.popup.popupCardHTML({tile,owner,buyable,unowned:buyable && !owner,level});
}

function compareBaseline(variant, tile, step, label, markup) {
  const previous=baseline.board.TILES[tile.i];
  assert.equal(markup,paint(baseline,previous,step),`${variant} ${tile.i} · ${label}`);
  for (const helper of ['kindLabel','accentOf','effectText','popIconHTML'])
    assert.equal(candidate.popup[helper](tile),baseline.popup[helper](previous),`${helper} ${variant} ${tile.i}`);
}

function checkInspector(variant, tile, step, label) {
  const markup=paint(candidate,tile,step);
  assert.match(markup,/id="popup-card-title"/);
  assert.ok(markup.includes(tile.name));
  assert.match(markup,/aria-label="Close property details"/);
  if (kinds.includes(tile.kind)) {
    assert.match(markup,/RENT SCHEDULE/);
    if (step===3) {
      assert.match(markup,/AUCTION RULES ON - BUY WHEN YOU LAND HERE/);
      assert.doesNotMatch(markup,/id="pop-buy"/);
    }
    if (step===1) assert.match(markup,/id="pop-manage"/);
    if (step===2) assert.doesNotMatch(markup,/id="pop-manage"|id="pop-buy"/);
  } else assert.doesNotMatch(markup,/RENT SCHEDULE|id="pop-buy"|id="pop-manage"/);
  if (baseline) compareBaseline(variant, tile, step, label, markup);
}

test('all Standard and Metro tile inspectors keep their shared icon, palette, effect, rent and action markup',()=>{
  let count=0;
  for (const variant of ['standard-40','metro-52']) {
    candidate.board.setBoardVariant(variant);
    baseline?.board.setBoardVariant(variant);
    for (const tile of candidate.board.TILES) for (const [step,label] of labels.entries()) {
      checkInspector(variant, tile, step, label);
      count+=1;
    }
  }
  assert.equal(count,460);
});

test('inspector buy CTA distinguishes waiting, joining, another seat, insufficient funds, spectator, and ready',()=>{
  const app=candidate;
  const tile=app.board.STANDARD_TILES[3];
  const card={tile,owner:null,buyable:true,unowned:true,level:0};
  const render=patch=>{
    Object.assign(app.state,{phase:'playing',busy:false,players:[local,peer],settings:{auction:false},pendingBuyTile:tile.i,turnIndex:0,...patch});
    return app.popup.popupCardHTML(card);
  };
  for (const [patch,label] of [
    [{pendingBuyTile:null},'WAIT FOR LANDING'],[{phase:'lobby'},'JOIN TO BUY'],[{turnIndex:1},'NOT YOUR TURN'],
    [{players:[{...local,cash:0},peer]},'INSUFFICIENT FUNDS'],[{players:[{...local,spectating:true},peer]},'SPECTATING'],
    [{busy:true},'BUY DEED'],
  ]) assert.match(render(patch),new RegExp(`id="pop-buy" disabled[^>]*>\\s*<span[^>]*>${label}<`));
  assert.match(render({}),/id="pop-buy"\s*>\s*<span[^>]*>BUY DEED</);
});
